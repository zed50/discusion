const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { hashEmail, hashEmailCandidates, emailLockName } = require('../permanent-block');
const authenticate = require('../middleware/authenticate');
const SECRET_KEY = process.env.JWT_SECRET || 'your_secret_key';

const connectionQuery = (connection, sql, params = []) => new Promise((resolve, reject) => {
    connection.query(sql, params, (error, results) => error ? reject(error) : resolve(results));
});

const connectionAction = (connection, action) => new Promise((resolve, reject) => {
    connection[action]((error) => error ? reject(error) : resolve());
});

const getConnection = () => new Promise((resolve, reject) => {
    db.getConnection((error, connection) => error ? reject(error) : resolve(connection));
});

// Register a new user
router.post('/register', async (req, res) => {
    const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
    const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
    const { email, password } = req.body;
    const safeEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const groupId = Number(req.body.group_id);
    if (!firstName || firstName.length > 50) {
        return res.status(400).json({ error: 'First name is required and must be 50 characters or fewer.' });
    }
    if (!lastName || lastName.length > 50) {
        return res.status(400).json({ error: 'Last name is required and must be 50 characters or fewer.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
        return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (!Number.isInteger(groupId) || groupId < 1) {
        return res.status(400).json({ error: 'Choose one of the available groups.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    let connection;
    let lockAcquired = false;
    let transactionStarted = false;
    const identityHash = hashEmail(safeEmail);
    const identityHashes = hashEmailCandidates(safeEmail);
    const lockName = emailLockName(identityHash);
    try {
        const hashedPassword = await bcrypt.hash(password, 12);
        connection = await getConnection();
        const lock = await connectionQuery(connection, 'SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
        lockAcquired = Number(lock[0]?.acquired) === 1;
        if (!lockAcquired) {
            return res.status(503).json({ error: 'Registration is temporarily unavailable. Please try again.' });
        }

        await connectionAction(connection, 'beginTransaction');
        transactionStarted = true;
        const groups = await connectionQuery(
            connection,
            'SELECT id FROM `groups` WHERE id = ? AND is_available = 1',
            [groupId]
        );
        if (!groups.length) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(400).json({ error: 'The selected group is not available.' });
        }
        const blocks = await connectionQuery(
            connection,
            `SELECT id FROM permanent_user_blocks WHERE identity_hash IN (${identityHashes.map(() => '?').join(', ')}) LIMIT 1`,
            identityHashes
        );
        if (blocks.length) {
            await connectionAction(connection, 'rollback');
            transactionStarted = false;
            return res.status(403).json({
                error: 'This account has been permanently restricted from accessing the platform.'
            });
        }

        const internalUsername = `member-${crypto.randomBytes(12).toString('hex')}`;
        const fullName = `${firstName} ${lastName}`;
        await connectionQuery(connection, `
            INSERT INTO users
                (username, first_name, last_name, full_name, email, password, group_id, role, approval_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'USER', 'PENDING')
        `, [internalUsername, firstName, lastName, fullName, safeEmail, hashedPassword, groupId]);
        await connectionAction(connection, 'commit');
        transactionStarted = false;
        res.status(201).json({
            message: 'Registration submitted. Your account is awaiting administrator approval.'
        });
    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connectionAction(connection, 'rollback');
            } catch (rollbackError) {
                console.error('Failed to roll back registration:', rollbackError);
            }
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'An account with this email already exists.' });
        }
        console.error('Server Error (REGISTER):', error);
        if (!res.headersSent) res.status(500).json({ error: 'Failed to register the account.' });
    } finally {
        if (connection && lockAcquired) {
            try {
                await connectionQuery(connection, 'SELECT RELEASE_LOCK(?)', [lockName]);
            } catch (releaseError) {
                console.error('Failed to release registration identity lock:', releaseError);
            }
        }
        if (connection) connection.release();
    }
});

// Login user
router.post('/login', (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { password } = req.body;

    const identityHashes = hashEmailCandidates(email);
    db.query(
        `SELECT id FROM permanent_user_blocks WHERE identity_hash IN (${identityHashes.map(() => '?').join(', ')}) LIMIT 1`,
        identityHashes,
        (blockError, blocks) => {
            if (blockError) return res.status(500).json({ error: 'Unable to verify your account.' });
            if (blocks.length) {
                return res.status(403).json({
                    error: 'This account has been permanently restricted from accessing the platform.'
                });
            }

            const sql = `SELECT users.*, groups.is_available AS group_available
                FROM users LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
                WHERE users.email = ?`;
            db.query(sql, [email], async (err, results) => {
                if (err) return res.status(500).json({ error: err });
                if (results.length === 0) return res.status(400).json({ error: 'User not found' });

                const user = results[0];

                // Compare password
                const match = await bcrypt.compare(password, user.password);
                if (!match) return res.status(400).json({ error: 'Incorrect password' });

                // Create JWT token
                const status = user.approval_status || 'APPROVED';
                if (status === 'PENDING') {
                    return res.status(403).json({ error: 'Your account is awaiting administrator approval.' });
                }
                if (status === 'REJECTED') {
                    return res.status(403).json({ error: 'Your registration request has been rejected. Please contact the administrator.' });
                }
                if (status === 'SUSPENDED') {
                    return res.status(403).json({ error: 'Your account has been suspended. Please contact the administrator.' });
                }

                const role = user.role || 'USER';
                if (role !== 'SUPER_ADMIN' && (!Number.isInteger(Number(user.group_id)) || Number(user.group_id) < 1)) {
                    return res.status(403).json({ error: 'Your account needs a group assignment before platform access.' });
                }
                if (role !== 'SUPER_ADMIN' && Number(user.group_available) !== 1) {
                    return res.status(403).json({ error: 'Your assigned group is not available. Contact an administrator.' });
                }
                const tokenVersion = Number(user.token_version || 0);
                const token = jwt.sign(
                    { id: user.id, role, approvalStatus: status, tokenVersion },
                    SECRET_KEY,
                    { expiresIn: '7d' }
                );

                res.json({
                    token,
                    username: user.username,
                    firstName: user.first_name || '',
                    lastName: user.last_name || '',
                    fullName: user.full_name || [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username,
                    groupId: user.group_id === null ? null : Number(user.group_id),
                    id: user.id,
                    role,
                    approvalStatus: status,
                    preferredLanguage: user.preferred_language === 'am' ? 'am' : 'en'
                });
            });
        }
    );
});

router.get('/session', authenticate, (req, res) => {
    res.json({
        id: req.userId,
        role: req.userRole,
        approvalStatus: req.approvalStatus,
        groupId: req.userGroupId
    });
});

router.post('/logout', authenticate, (req, res, next) => {
    db.query(
        'UPDATE users SET token_version = token_version + 1 WHERE id = ?',
        [req.userId],
        (error, result) => {
            if (error) return next(error);
            if (result.affectedRows !== 1) {
                return res.status(401).json({ error: 'Your account no longer exists.' });
            }
            const io = req.app.get('io');
            if (io) io.in(`user_${req.userId}`).disconnectSockets(true);
            return res.json({ message: 'Signed out successfully.' });
        }
    );
});

module.exports = router;