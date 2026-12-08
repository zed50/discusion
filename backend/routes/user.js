const express = require('express');
const router = express.Router();
const db = require('../db');
const authenticate = require('../middleware/authenticate');

router.use(authenticate);

function groupScope(req, alias = 'users') {
    if (req.userRole !== 'SUPER_ADMIN') {
        return { clause: `${alias}.group_id = ?`, params: [req.userGroupId] };
    }
    if (req.query.group_id === undefined || req.query.group_id === '') {
        return { clause: '', params: [] };
    }
    const groupId = Number(req.query.group_id);
    if (!Number.isInteger(groupId) || groupId < 1) return null;
    return { clause: `${alias}.group_id = ?`, params: [groupId] };
}

// List approved members in the caller's group. Super Admins may optionally filter.
router.get('/', (req, res) => {
    const scope = groupScope(req);
    if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = req.query.filter || 'all';
    const sort = req.query.sort || 'most_active';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const offset = (page - 1) * limit;
    const whereParts = ["users.role = 'USER'", "users.approval_status = 'APPROVED'"];
    const params = [...scope.params];
    if (scope.clause) whereParts.push(scope.clause);
    if (search) {
        whereParts.push('(users.first_name LIKE ? OR users.last_name LIKE ? OR users.full_name LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const sortClauses = {
        most_active: '(question_count + answer_count) DESC, users.id DESC',
        newest: 'users.created_at DESC, users.id DESC',
        most_questions: 'question_count DESC, users.id DESC',
        most_answers: 'answer_count DESC, users.id DESC'
    };
    const orderBy = sortClauses[sort] || sortClauses.most_active;
    let having = '';
    if (filter === 'askers') having = 'HAVING question_count > 0';
    if (filter === 'answerers') having = 'HAVING answer_count > 0';
    const baseQuery = `
        SELECT users.id, users.first_name, users.last_name, users.full_name,
               users.username, users.bio, users.avatar_url, users.created_at,
               users.group_id, \`groups\`.name AS group_name, users.approval_status,
               COALESCE(q.q_count, 0) AS question_count,
               COALESCE(a.a_count, 0) AS answer_count
        FROM users
        LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
        LEFT JOIN (
            SELECT user_id, COUNT(*) AS q_count
            FROM question GROUP BY user_id
        ) q ON q.user_id = users.id
        LEFT JOIN (
            SELECT answer.user_id, COUNT(*) AS a_count
            FROM answer INNER JOIN question ON question.id = answer.question_id
            GROUP BY answer.user_id
        ) a ON a.user_id = users.id
        WHERE ${whereParts.join(' AND ')}
        ${having}
    `;

    db.query(`SELECT COUNT(*) AS total FROM (${baseQuery}) AS filtered_users`, params, (countError, countResults) => {
        if (countError) {
            console.error('Database Error (COUNT Users):', countError);
            return res.status(500).json({ error: 'Failed to retrieve user count.' });
        }
        const total = Number(countResults[0]?.total || 0);
        const totalPages = Math.ceil(total / limit) || 1;
        db.query(`${baseQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
            [...params, limit, offset], (dataError, users) => {
                if (dataError) {
                    console.error('Database Error (GET Users):', dataError);
                    return res.status(500).json({ error: 'Failed to retrieve community members.' });
                }
                return res.json({ users, pagination: { total, page, limit, totalPages } });
            });
    });
});

// Public profiles and discussion history are visible only within the assigned group.
router.get('/:id', (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) {
        return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const canViewAll = req.userRole === 'SUPER_ADMIN';
    const userSql = `
        SELECT users.id, users.first_name, users.last_name, users.full_name,
               users.username, users.bio, users.avatar_url, users.created_at,
               users.group_id, \`groups\`.name AS group_name, users.approval_status,
               CASE WHEN users.id = ? OR ? IN ('ADMIN', 'SUPER_ADMIN') THEN users.email ELSE NULL END AS email,
               (SELECT COUNT(*) FROM question WHERE question.user_id = users.id
                    AND question.group_id <=> users.group_id) AS question_count,
               (SELECT COUNT(*) FROM answer INNER JOIN question ON question.id = answer.question_id
                    WHERE answer.user_id = users.id AND question.group_id <=> users.group_id) AS answer_count
        FROM users
        LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
        WHERE users.id = ?
          AND (? = 1 OR users.group_id = ?)
          AND (users.role <> 'USER' OR users.approval_status = 'APPROVED')
    `;
    db.query(userSql, [req.userId, req.userRole, userId, canViewAll ? 1 : 0, req.userGroupId], (error, rows) => {
        if (error) {
            console.error('Database Error (GET User Profile):', error);
            return res.status(500).json({ error: 'Database error fetching user profile.' });
        }
        if (!rows.length) return res.status(404).json({ error: 'User profile not found.' });
        const profile = rows[0];
        const groupPredicate = profile.group_id === null ? 'question.group_id IS NULL' : 'question.group_id = ?';
        const groupParams = profile.group_id === null ? [userId] : [profile.group_id, userId];
        const questionsSql = `
            SELECT question.id, question.title, question.description, question.created_at,
                   topic.name AS topic_name, topic.slug AS topic_slug,
                   (SELECT COUNT(*) FROM answer WHERE answer.question_id = question.id) AS answer_count
            FROM question LEFT JOIN topic ON topic.id = question.topic_id
            WHERE ${groupPredicate} AND question.user_id = ?
            ORDER BY question.created_at DESC LIMIT 30
        `;
        const answersSql = `
            SELECT answer.id, answer.content, answer.created_at, answer.question_id,
                   question.title AS question_title
            FROM answer INNER JOIN question ON question.id = answer.question_id
            WHERE question.group_id <=> ? AND answer.user_id = ?
            ORDER BY answer.created_at DESC LIMIT 30
        `;
        db.query(questionsSql, groupParams, (questionError, questions) => {
            if (questionError) {
                console.error('Database Error (GET User Questions):', questionError);
                return res.status(500).json({ error: 'Database error fetching user questions.' });
            }
            db.query(answersSql, [profile.group_id, userId], (answerError, answers) => {
                if (answerError) {
                    console.error('Database Error (GET User Answers):', answerError);
                    return res.status(500).json({ error: 'Database error fetching user answers.' });
                }
                return res.json({ user: profile, questions, answers });
            });
        });
    });
});

router.put('/profile', (req, res) => {
    const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : null;
    const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : null;
    const bio = typeof req.body.bio === 'string' ? req.body.bio.trim().slice(0, 300) : null;
    if (firstName !== null && (!firstName || firstName.length > 50)) {
        return res.status(400).json({ error: 'First name is required and must be 50 characters or fewer.' });
    }
    if (lastName !== null && (!lastName || lastName.length > 50)) {
        return res.status(400).json({ error: 'Last name is required and must be 50 characters or fewer.' });
    }
    db.query(`
        UPDATE users SET
            first_name = COALESCE(?, first_name),
            last_name = COALESCE(?, last_name),
            full_name = CONCAT_WS(' ', COALESCE(?, first_name), COALESCE(?, last_name)),
            bio = COALESCE(?, bio)
        WHERE id = ?
    `, [firstName, lastName, firstName, lastName, bio, req.userId], (error) => {
        if (error) {
            console.error('Database Error (UPDATE Profile):', error);
            return res.status(500).json({ error: 'Failed to update profile.' });
        }
        return res.json({
            message: 'Profile updated successfully.',
            first_name: firstName,
            last_name: lastName,
            bio
        });
    });
});

router.put('/language', (req, res) => {
    const language = req.body?.language;
    if (language !== 'en' && language !== 'am') {
        return res.status(400).json({ error: 'Choose a supported language.' });
    }
    db.query('UPDATE users SET preferred_language = ? WHERE id = ?', [language, req.userId], (error) => {
        if (error) {
            console.error('Database Error (UPDATE language preference):', error);
            return res.status(500).json({ error: 'Failed to update language preference.' });
        }
        return res.json({ preferred_language: language });
    });
});

module.exports = router;
