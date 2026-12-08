const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('../db');
const authenticate = require('../middleware/authenticate');
const requireRole = require('../middleware/requireRole');
const { hashEmail, hashEmailCandidates, emailLockName } = require('../permanent-block');

const router = express.Router();
router.use(authenticate, requireRole('SUPER_ADMIN', 'ADMIN'));

const query = (sql, params = []) => new Promise((resolve, reject) => {
    db.query(sql, params, (error, results) => error ? reject(error) : resolve(results));
});

const connectionQuery = (connection, sql, params = []) => new Promise((resolve, reject) => {
    connection.query(sql, params, (error, results) => error ? reject(error) : resolve(results));
});

const connectionAction = (connection, action) => new Promise((resolve, reject) => {
    connection[action]((error) => error ? reject(error) : resolve());
});

const getConnection = () => new Promise((resolve, reject) => {
    db.getConnection((error, connection) => error ? reject(error) : resolve(connection));
});

async function logAction(req, action, description, targetUserId = null, groupId = null) {
    await query(
        `INSERT INTO activity_logs
            (user_id, target_user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.userId, targetUserId, groupId || (req.userRole === 'SUPER_ADMIN' ? null : req.userGroupId),
            req.userRole, targetUserId === null ? null : 'USER', targetUserId, action, description]
    );
}

function scopedGroup(req, alias = '') {
    const column = alias ? `${alias}.group_id` : 'group_id';
    if (req.userRole !== 'SUPER_ADMIN') {
        return { clause: `${column} = ?`, params: [req.userGroupId] };
    }
    if (req.query.group_id === undefined || req.query.group_id === '') {
        return { clause: '', params: [] };
    }
    const groupId = Number(req.query.group_id);
    if (!Number.isInteger(groupId) || groupId < 1) return null;
    return { clause: `${column} = ?`, params: [groupId] };
}

router.get('/me', (req, res) => {
    res.json({
        id: req.userId,
        role: req.userRole,
        approvalStatus: req.approvalStatus,
        groupId: req.userGroupId
    });
});

router.get('/stats', async (req, res, next) => {
    try {
        const scope = scopedGroup(req);
        if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
        const userScope = scope.clause ? ` AND ${scope.clause}` : '';
        const stats = await query(`
            SELECT
                SUM(role = 'USER') AS total_users,
                SUM(role = 'ADMIN') AS total_admins,
                SUM(role = 'USER' AND approval_status = 'PENDING') AS pending_users,
                SUM(role = 'USER' AND approval_status = 'APPROVED') AS approved_users,
                SUM(role = 'USER' AND approval_status = 'REJECTED') AS rejected_users,
                SUM(role = 'USER' AND approval_status = 'SUSPENDED') AS suspended_users
            FROM users WHERE 1 = 1${userScope}
        `, scope.params);
        const trend = await query(`
            SELECT DATE(created_at) AS date, COUNT(*) AS registrations,
                   SUM(approval_status = 'APPROVED') AS approved
            FROM users
            WHERE created_at >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)${userScope}
            GROUP BY DATE(created_at)
            ORDER BY date ASC
        `, scope.params);
        res.json({ stats: stats[0], trend });
    } catch (error) {
        next(error);
    }
});

router.get('/groups', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    try {
        const groups = await query(`
            SELECT g.id, g.name,
                (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'USER') AS registered_users,
                (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'USER' AND u.approval_status = 'APPROVED') AS approved_users,
                (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'USER' AND u.approval_status = 'PENDING') AS pending_users,
                (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'USER' AND u.approval_status = 'REJECTED') AS rejected_users,
                (SELECT COUNT(*) FROM permanent_user_blocks b WHERE b.group_id = g.id) AS permanently_blocked_users,
                (SELECT COUNT(*) FROM question q WHERE q.group_id = g.id) AS questions,
                (SELECT COUNT(*) FROM answer a INNER JOIN question q ON q.id = a.question_id WHERE q.group_id = g.id) AS answers,
                (SELECT COUNT(*) FROM discussion_comments c INNER JOIN question q ON q.id = c.question_id WHERE q.group_id = g.id) AS comments,
                (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'ADMIN') AS assigned_admins
            FROM \`groups\` g
            WHERE g.is_available = 1
            ORDER BY g.id
        `);
        res.json({ groups });
    } catch (error) {
        next(error);
    }
});

router.patch('/users/:id/group', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    const userId = Number(req.params.id);
    const groupId = Number(req.body.group_id);
    if (!Number.isInteger(userId) || userId < 1
        || !Number.isInteger(groupId) || groupId < 1) {
        return res.status(400).json({ error: 'A valid user and group are required.' });
    }
    let connection;
    let transactionStarted = false;
    try {
        connection = await getConnection();
        await connectionAction(connection, 'beginTransaction');
        transactionStarted = true;
        const groups = await connectionQuery(connection, 'SELECT id FROM `groups` WHERE id = ? AND is_available = 1', [groupId]);
        const users = await connectionQuery(
            connection,
            'SELECT id, role, group_id, full_name, username FROM users WHERE id = ? FOR UPDATE',
            [userId]
        );
        if (!groups.length) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(400).json({ error: 'The selected group is not available.' });
        }
        if (!users.length || !['USER', 'ADMIN'].includes(users[0].role)) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(404).json({ error: 'Assignable account not found.' });
        }
        if (users[0].role === 'USER' && users[0].group_id !== null) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(409).json({ error: 'Existing user assignments cannot be changed through legacy review.' });
        }
        await connectionQuery(
            connection,
            "UPDATE users SET token_version = token_version + IF(role = 'ADMIN' AND group_id <> ?, 1, 0), group_id = ? WHERE id = ?",
            [groupId, groupId, userId]
        );
        if (users[0].role === 'USER') {
            await connectionQuery(
                connection,
                'UPDATE question SET group_id = ? WHERE user_id = ? AND group_id IS NULL',
                [groupId, userId]
            );
        }
        await connectionQuery(
            connection,
            `INSERT INTO activity_logs
                (user_id, target_user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
             VALUES (?, ?, ?, ?, 'USER', ?, ?, ?)`,
            [req.userId, userId, groupId, req.userRole, userId, 'GROUP_ASSIGNMENT',
                `Assigned ${users[0].full_name || users[0].username} to group ${groupId}.`]
        );
        await connectionAction(connection, 'commit');
        transactionStarted = false;
        if (users[0].role === 'ADMIN' && Number(users[0].group_id) !== groupId) {
            const io = req.app.get('io');
            if (io) io.in(`user_${userId}`).disconnectSockets(true);
        }
        return res.json({ message: 'Group assignment saved.', group_id: groupId });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connectionAction(connection, 'rollback');
            } catch (rollbackError) {
                console.error('Could not roll back group assignment:', rollbackError);
            }
        }
        return next(error);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/discussions', async (req, res, next) => {
    try {
        const scope = scopedGroup(req, 'q');
        if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const conditions = [];
        const params = [...scope.params];
        if (scope.clause) conditions.push(scope.clause);
        if (search) {
            conditions.push('(q.title LIKE ? OR q.description LIKE ?)');
            params.push(`%${search}%`, `%${search}%`);
        }
        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const discussions = await query(`
            SELECT q.id, q.title, q.group_id, q.created_at,
                   COALESCE(NULLIF(u.full_name, ''), u.username) AS author,
                   COUNT(DISTINCT a.id) AS answers,
                   COUNT(DISTINCT c.id) AS comments
            FROM question q
            LEFT JOIN users u ON u.id = q.user_id
            LEFT JOIN answer a ON a.question_id = q.id
            LEFT JOIN discussion_comments c ON c.question_id = q.id
            ${where}
            GROUP BY q.id, q.title, q.group_id, q.created_at, author
            ORDER BY q.created_at DESC
            LIMIT 200
        `, params);
        res.json({ discussions });
    } catch (error) {
        next(error);
    }
});

router.get('/reports', async (req, res, next) => {
    try {
        const scope = scopedGroup(req, 'u');
        if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
        const where = scope.clause ? `WHERE ${scope.clause}` : '';
        const users = await query(`
            SELECT COUNT(*) AS registered_users,
                   SUM(u.approval_status = 'APPROVED') AS approved_users,
                   SUM(u.approval_status = 'PENDING') AS pending_users,
                   SUM(u.approval_status = 'REJECTED') AS rejected_users
            FROM users u ${where} ${where ? 'AND' : 'WHERE'} u.role = 'USER'
        `, scope.params);
        const questions = await query(
            `SELECT COUNT(*) AS questions FROM question q ${scope.clause ? `WHERE q.group_id = ?` : ''}`,
            scope.params
        );
        const answers = await query(`
            SELECT COUNT(*) AS answers FROM answer a
            INNER JOIN question q ON q.id = a.question_id
            ${scope.clause ? 'WHERE q.group_id = ?' : ''}
        `, scope.params);
        const comments = await query(`
            SELECT COUNT(*) AS comments FROM discussion_comments c
            INNER JOIN question q ON q.id = c.question_id
            ${scope.clause ? 'WHERE q.group_id = ?' : ''}
        `, scope.params);
        const blockedScope = scopedGroup(req, 'b');
        const blocked = await query(
            `SELECT COUNT(*) AS permanently_blocked_users FROM permanent_user_blocks b
             ${blockedScope.clause ? `WHERE ${blockedScope.clause}` : ''}`,
            blockedScope.params
        );
        res.json({
            ...users[0],
            ...questions[0],
            ...answers[0],
            ...comments[0],
            ...blocked[0]
        });
    } catch (error) {
        next(error);
    }
});

router.get('/users', async (req, res, next) => {
    try {
        const scope = scopedGroup(req);
        if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const offset = (page - 1) * limit;
        const allowedStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
        let where = 'role = "USER"';
        const params = [];
        if (scope.clause) {
            where += ` AND ${scope.clause}`;
            params.push(...scope.params);
        }
        if (search) {
            where += ' AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR full_name LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (allowedStatuses.includes(status)) {
            where += ' AND approval_status = ?';
            params.push(status);
        }
        const count = await query(`SELECT COUNT(*) AS total FROM users WHERE ${where}`, params);
        const users = await query(
            `SELECT users.id, users.username, users.first_name, users.last_name, users.full_name,
                    users.email, users.group_id, \`groups\`.name AS group_name, users.role,
                    users.approval_status, users.created_at, users.updated_at, users.approved_by, users.approved_at
             FROM users LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
             WHERE ${where}
             ORDER BY users.created_at DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );
        res.json({ users, pagination: { total: count[0].total, page, limit } });
    } catch (error) {
        next(error);
    }
});

router.patch('/users/:id/status', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const status = typeof req.body.status === 'string' ? req.body.status.toUpperCase() : '';
        if (!['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
            return res.status(400).json({ error: 'Invalid approval status.' });
        }
        const users = await query('SELECT id, role, username, full_name, group_id FROM users WHERE id = ?', [id]);
        if (!users.length) return res.status(404).json({ error: 'User not found.' });
        if (users[0].role !== 'USER') return res.status(403).json({ error: 'Admin accounts cannot be changed here.' });
        if (req.userRole !== 'SUPER_ADMIN' && Number(users[0].group_id) !== req.userGroupId) {
            return res.status(404).json({ error: 'User not found.' });
        }
        await query(
            'UPDATE users SET approval_status = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [status, req.userId, id]
        );
        await logAction(req, `USER_${status}`, `${users[0].full_name || users[0].username} changed to ${status}`, id, users[0].group_id);
        res.json({ message: `User ${status.toLowerCase()} successfully.` });
    } catch (error) {
        next(error);
    }
});

router.post('/users/:id/block', async (req, res, next) => {
    const id = req.params.id;
    const maxUserId = '2147483647';
    if (!/^[1-9]\d*$/.test(id) || id.length > maxUserId.length
        || (id.length === maxUserId.length && id > maxUserId)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
    }

    let connection;
    let transactionStarted = false;
    let lockAcquired = false;
    let lockName;
    try {
        connection = await getConnection();
        const users = await connectionQuery(
            connection,
            'SELECT id, username, email, role, group_id FROM users WHERE id = ?',
            [id]
        );
        if (!users.length) {
            return res.status(404).json({ error: 'User not found.' });
        }
        if (users[0].role !== 'USER') {
            return res.status(403).json({ error: 'Only user accounts can be permanently blocked.' });
        }
        if (req.userRole !== 'SUPER_ADMIN' && Number(users[0].group_id) !== req.userGroupId) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const identityHash = hashEmail(users[0].email);
        lockName = emailLockName(identityHash);
        const lock = await connectionQuery(connection, 'SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
        lockAcquired = Number(lock[0]?.acquired) === 1;
        if (!lockAcquired) {
            return res.status(503).json({ error: 'Blocking is temporarily unavailable. Please try again.' });
        }

        await connectionAction(connection, 'beginTransaction');
        transactionStarted = true;
        const lockedUsers = await connectionQuery(
            connection,
            'SELECT id, username, email, role, group_id FROM users WHERE id = ? FOR UPDATE',
            [id]
        );
        if (!lockedUsers.length) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(404).json({ error: 'User not found.' });
        }
        if (lockedUsers[0].role !== 'USER') {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(403).json({ error: 'Only user accounts can be permanently blocked.' });
        }
        if (req.userRole !== 'SUPER_ADMIN' && Number(lockedUsers[0].group_id) !== req.userGroupId) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(404).json({ error: 'User not found.' });
        }
        if (hashEmail(lockedUsers[0].email) !== identityHash) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(409).json({ error: 'User identity changed. Refresh the list and try again.' });
        }

        const existingBlocks = await connectionQuery(
            connection,
            `SELECT id FROM permanent_user_blocks WHERE identity_hash IN (${hashEmailCandidates(lockedUsers[0].email).map(() => '?').join(', ')}) LIMIT 1`,
            hashEmailCandidates(lockedUsers[0].email)
        );
        if (existingBlocks.length) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(409).json({ error: 'This account has already been permanently blocked.' });
        }

        await connectionQuery(
            connection,
            `INSERT INTO permanent_user_blocks
                (blocked_user_id, identity_hash, blocked_by, blocked_by_role, group_id, status)
             VALUES (?, ?, ?, ?, ?, 'PERMANENTLY_BLOCKED')`,
            [id, identityHash, req.userId, req.userRole, lockedUsers[0].group_id]
        );
        const result = await connectionQuery(
            connection,
            "DELETE FROM users WHERE id = ? AND role = 'USER'",
            [id]
        );
        if (result.affectedRows !== 1) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(409).json({ error: 'User status changed. Refresh the list and try again.' });
        }
        await connectionQuery(
            connection,
            `INSERT INTO activity_logs
                (user_id, target_user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
             VALUES (?, ?, ?, ?, 'USER', ?, ?, ?)`,
            [
                req.userId,
                id,
                lockedUsers[0].group_id,
                req.userRole,
                id,
                'PERMANENT_USER_BLOCK',
                `Permanently blocked user ID ${id}; administrator role ${req.userRole}.`
            ]
        );
        await connectionAction(connection, 'commit');
        transactionStarted = false;

        const io = req.app.get('io');
        if (io) {
            const userRoom = `user_${id}`;
            io.to(userRoom).emit('account:blocked');
            setTimeout(() => io.in(userRoom).disconnectSockets(true), 100);
        }
        res.json({ message: 'User permanently blocked and removed successfully.' });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connectionAction(connection, 'rollback');
            } catch (rollbackError) {
                console.error('Failed to roll back permanent user blocking:', rollbackError);
            }
        }
        next(error);
    } finally {
        if (connection && lockAcquired) {
            try {
                await connectionQuery(connection, 'SELECT RELEASE_LOCK(?)', [lockName]);
            } catch (releaseError) {
                console.error('Failed to release permanent block identity lock:', releaseError);
            }
        }
        if (connection) connection.release();
    }
});

router.delete('/users/:id', async (req, res, next) => {
    const id = req.params.id;
    const maxUserId = '2147483647';
    if (!/^[1-9]\d*$/.test(id) || id.length > maxUserId.length
        || (id.length === maxUserId.length && id > maxUserId)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
    }

    let connection;
    try {
        connection = await new Promise((resolve, reject) => {
            db.getConnection((error, acquiredConnection) => error ? reject(error) : resolve(acquiredConnection));
        });
        await connectionAction(connection, 'beginTransaction');
        const users = await connectionQuery(
            connection,
            'SELECT id, username, role, approval_status, group_id FROM users WHERE id = ? FOR UPDATE',
            [id]
        );
        if (!users.length) {
            await connectionAction(connection, 'rollback');
            return res.status(404).json({ error: 'User not found.' });
        }
        if (users[0].role !== 'USER' || users[0].approval_status !== 'REJECTED') {
            await connectionAction(connection, 'rollback');
            return res.status(409).json({ error: 'Only rejected user accounts can be deleted here.' });
        }
        if (req.userRole !== 'SUPER_ADMIN' && Number(users[0].group_id) !== req.userGroupId) {
            await connectionAction(connection, 'rollback');
            return res.status(404).json({ error: 'User not found.' });
        }

        const result = await connectionQuery(
            connection,
            "DELETE FROM users WHERE id = ? AND role = 'USER' AND approval_status = 'REJECTED'",
            [id]
        );
        if (result.affectedRows !== 1) {
            await connectionAction(connection, 'rollback');
            return res.status(409).json({ error: 'User status changed. Refresh the list and try again.' });
        }
        await connectionQuery(
            connection,
            `INSERT INTO activity_logs
                (user_id, target_user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
             VALUES (?, ?, ?, ?, 'USER', ?, ?, ?)`,
            [req.userId, id, users[0].group_id, req.userRole, id, 'USER_DELETED',
                `Deleted rejected user account ${users[0].username}`]
        );
        await connectionAction(connection, 'commit');
        res.json({ message: 'Rejected user deleted successfully.' });
    } catch (error) {
        if (connection) {
            try {
                await connectionAction(connection, 'rollback');
            } catch (rollbackError) {
                console.error('Failed to roll back rejected user deletion:', rollbackError);
            }
        }
        next(error);
    } finally {
        if (connection) connection.release();
    }
});

router.get('/admins', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    try {
        const groupId = req.query.group_id === undefined || req.query.group_id === ''
            ? null : Number(req.query.group_id);
        if (groupId !== null && (!Number.isInteger(groupId) || groupId < 1)) {
            return res.status(400).json({ error: 'A valid group filter is required.' });
        }
        const admins = await query(`
            SELECT id, username, first_name, last_name, full_name, email, group_id, role, approval_status, created_at, updated_at,
                   approved_by, approved_at
            FROM users WHERE role IN ('ADMIN', 'SUPER_ADMIN')
              AND (? IS NULL OR role = 'SUPER_ADMIN' OR group_id = ?)
            ORDER BY role DESC, created_at DESC
        `, [groupId, groupId]);
        res.json({ admins });
    } catch (error) {
        next(error);
    }
});

router.post('/admins', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    try {
        const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
        const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';
        const groupId = Number(req.body.group_id);
        if (!firstName || firstName.length > 50) return res.status(400).json({ error: 'First name is required and must be 50 characters or fewer.' });
        if (!lastName || lastName.length > 50) return res.status(400).json({ error: 'Last name is required and must be 50 characters or fewer.' });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email.' });
        if (password.length < 12) return res.status(400).json({ error: 'Admin password must be at least 12 characters.' });
        if (!Number.isInteger(groupId) || groupId < 1) return res.status(400).json({ error: 'Choose one of the available groups.' });
        const groups = await query('SELECT id FROM `groups` WHERE id = ? AND is_available = 1', [groupId]);
        if (!groups.length) return res.status(400).json({ error: 'The selected group is not available.' });
        const identityHashes = hashEmailCandidates(email);
        const blocks = await query(
            `SELECT id FROM permanent_user_blocks WHERE identity_hash IN (${identityHashes.map(() => '?').join(', ')}) LIMIT 1`,
            identityHashes
        );
        if (blocks.length) return res.status(403).json({ error: 'This account has been permanently restricted from accessing the platform.' });
        const username = `admin-${crypto.randomBytes(12).toString('hex')}`;
        const fullName = `${firstName} ${lastName}`;
        const passwordHash = await bcrypt.hash(password, 12);
        const result = await query(
            `INSERT INTO users (username, first_name, last_name, full_name, email, password, group_id, role, approval_status, approved_by, approved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'ADMIN', 'APPROVED', ?, CURRENT_TIMESTAMP)`,
            [username, firstName, lastName, fullName, email, passwordHash, groupId, req.userId]
        );
        await logAction(req, 'ADMIN_CREATED', `Created admin account ${fullName}`, result.insertId, groupId);
        res.status(201).json({ message: 'Admin account created successfully.', id: result.insertId });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email already exists.' });
        next(error);
    }
});

router.patch('/admins/:id', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (id === req.userId) return res.status(400).json({ error: 'Use account settings to change your own account.' });
        const accounts = await query('SELECT id, role, group_id, first_name, last_name FROM users WHERE id = ?', [id]);
        if (!accounts.length) return res.status(404).json({ error: 'Admin not found.' });
        if (accounts[0].role !== 'ADMIN') return res.status(403).json({ error: 'Only Admin accounts can be edited here.' });
        const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : null;
        const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : null;
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : null;
        if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: 'Invalid email.' });
        }
        if (firstName !== null && (!firstName || firstName.length > 50)) {
            return res.status(400).json({ error: 'First name is required and must be 50 characters or fewer.' });
        }
        if (lastName !== null && (!lastName || lastName.length > 50)) {
            return res.status(400).json({ error: 'Last name is required and must be 50 characters or fewer.' });
        }
        const status = typeof req.body.approval_status === 'string' ? req.body.approval_status.toUpperCase() : null;
        if (status && !['APPROVED', 'SUSPENDED'].includes(status)) return res.status(400).json({ error: 'Invalid account status.' });
        const requestedGroupId = req.body.group_id === undefined ? null : Number(req.body.group_id);
        if (req.body.group_id !== undefined) {
            if (!Number.isInteger(requestedGroupId) || requestedGroupId < 1) return res.status(400).json({ error: 'Choose one of the available groups.' });
            const groups = await query('SELECT id FROM `groups` WHERE id = ? AND is_available = 1', [requestedGroupId]);
            if (!groups.length) return res.status(400).json({ error: 'The selected group is not available.' });
        }
        const fullName = firstName !== null || lastName !== null
            ? `${firstName === null ? accounts[0].first_name || '' : firstName} ${lastName === null ? accounts[0].last_name || '' : lastName}`.trim()
            : null;
        await query(
            `UPDATE users SET
                token_version = token_version + IF(? IS NOT NULL AND ? <> group_id, 1, 0),
                first_name = COALESCE(?, first_name),
                last_name = COALESCE(?, last_name),
                full_name = COALESCE(?, full_name),
                email = COALESCE(?, email),
                approval_status = COALESCE(?, approval_status),
                group_id = COALESCE(?, group_id),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [requestedGroupId, requestedGroupId, firstName, lastName, fullName, email, status, requestedGroupId, id]
        );
        if (requestedGroupId !== null && Number(accounts[0].group_id) !== requestedGroupId) {
            const io = req.app.get('io');
            if (io) io.in(`user_${id}`).disconnectSockets(true);
        }
        await logAction(req, 'ADMIN_UPDATED', `Updated admin account ${id}`,
            id, requestedGroupId || accounts[0].group_id);
        res.json({ message: 'Admin account updated successfully.' });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email already exists.' });
        next(error);
    }
});

router.delete('/admins/:id', requireRole('SUPER_ADMIN'), async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (id === req.userId) return res.status(400).json({ error: 'You cannot delete your own account.' });
        const accounts = await query('SELECT id, role, username, full_name, group_id FROM users WHERE id = ?', [id]);
        if (!accounts.length) return res.status(404).json({ error: 'Admin not found.' });
        if (accounts[0].role !== 'ADMIN') return res.status(403).json({ error: 'Only Admin accounts can be deleted here.' });
        await query('DELETE FROM users WHERE id = ?', [id]);
        await logAction(req, 'ADMIN_DELETED', `Deleted admin account ${accounts[0].full_name || accounts[0].username}`,
            id, accounts[0].group_id);
        res.json({ message: 'Admin account deleted successfully.' });
    } catch (error) {
        next(error);
    }
});

router.get('/activity', async (req, res, next) => {
    try {
        const scope = scopedGroup(req, 'l');
        if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
        const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
        const where = scope.clause ? `WHERE ${scope.clause}` : '';
        const logs = await query(`
            SELECT l.*, COALESCE(NULLIF(actor.full_name, ''), actor.username) AS actor_name,
                   COALESCE(NULLIF(target.full_name, ''), target.username) AS target_name
            FROM activity_logs l
            LEFT JOIN users actor ON actor.id = l.user_id
            LEFT JOIN users target ON target.id = l.target_user_id
            ${where}
            ORDER BY l.created_at DESC LIMIT ?
        `, [...scope.params, limit]);
        res.json({ logs });
    } catch (error) {
        next(error);
    }
});

router.delete('/activity/:id', requireRole('SUPER_ADMIN'), async (req, res) => {
    try {
        const id = req.params.id;
        const maxBigInt = '9223372036854775807';
        if (!/^[1-9]\d*$/.test(id) || id.length > maxBigInt.length
            || (id.length === maxBigInt.length && id > maxBigInt)) {
            return res.status(400).json({ error: 'Invalid activity log ID.' });
        }

        const result = await query('DELETE FROM activity_logs WHERE id = ?', [id]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Activity log not found.' });
        }
        res.json({ message: 'Activity log deleted successfully.' });
    } catch (error) {
        console.error('Failed to delete activity log:', error);
        res.status(500).json({ error: 'Unable to delete activity log.' });
    }
});

module.exports = router;
