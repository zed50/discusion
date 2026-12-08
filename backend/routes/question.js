const express = require('express');
const router = express.Router();
const db = require('../db');
const authenticate = require('../middleware/authenticate');
router.use(authenticate);

const buildQuestionTitle = (description) => {
    const text = String(typeof description === 'string' ? description.trim() : '').replace(/\s+/g, ' ');
    if (!text) return 'Question';

    const trimmed = text.split(/(?<=[.!?])\s+|\n+/)[0].trim();
    return trimmed.length > 255 ? `${trimmed.slice(0, 252).trim()}...` : trimmed;
};

const questionSelect = `
    SELECT question.id, question.title, question.description, question.created_at,
           question.user_id, COALESCE(NULLIF(users.full_name, ''), users.username) AS author, question.topic_id,
           question.group_id, groups.name AS group_name,
           topic.name AS topic_name, topic.slug AS topic_slug,
           topic.category AS topic_category, topic.category_slug,
           topic.subgroup AS topic_subgroup, topic.description AS topic_description,
           question.custom_topic,
           (SELECT COUNT(*) FROM answer WHERE answer.question_id = question.id) AS answer_count
    FROM question
    LEFT JOIN users ON question.user_id = users.id
    LEFT JOIN topic ON question.topic_id = topic.id
    LEFT JOIN \`groups\` ON question.group_id = \`groups\`.id
`;

function groupScope(req, alias = 'question') {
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

router.get('/', (req, res) => {
    const sort = req.query.sort || 'newest';
    const topic = req.query.topic;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const offset = (page - 1) * limit;
    const sortOrders = {
        all: 'question.created_at DESC',
        newest: 'question.created_at DESC',
        answered: 'answer_count DESC, question.created_at DESC',
        most_answered: 'answer_count DESC, question.created_at DESC',
        unanswered: 'question.created_at DESC'
    };
    const orderBy = sortOrders[sort];
    if (!orderBy) return res.status(400).json({ error: 'Unsupported question sort.' });
    const scope = groupScope(req);
    if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });

    let sql = questionSelect;
    const values = [...scope.params];
    const conditions = [];
    if (scope.clause) conditions.push(scope.clause);
    if (topic) {
        conditions.push('topic.slug = ?');
        values.push(topic);
    }
    if (req.query.category) {
        conditions.push('topic.category_slug = ?');
        values.push(req.query.category);
    }
    if (search) {
        conditions.push('(question.title LIKE ? OR question.description LIKE ?)');
        values.push(`%${search}%`, `%${search}%`);
    }
    if (sort === 'unanswered') {
        conditions.push('NOT EXISTS (SELECT 1 FROM answer WHERE answer.question_id = question.id)');
    }
    if (sort === 'answered') {
        conditions.push('EXISTS (SELECT 1 FROM answer WHERE answer.question_id = question.id)');
    }
    if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`;
    sql += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    values.push(limit, offset);

    db.query(sql, values, (err, results) => {
        if (err) {
            console.error('Database Error (GET Questions):', err);
            return res.status(500).json({ error: 'Database error while fetching questions' });
        }
        res.json(results);
    });
});

router.get('/:id', (req, res) => {
    const scope = groupScope(req);
    if (!scope) return res.status(400).json({ error: 'A valid group filter is required.' });
    const conditions = ['question.id = ?'];
    const values = [req.params.id];
    if (scope.clause) {
        conditions.push(scope.clause);
        values.push(...scope.params);
    }
    db.query(`${questionSelect} WHERE ${conditions.join(' AND ')}`, values, (err, results) => {
        if (err) {
            console.error('Database Error (GET Question):', err);
            return res.status(500).json({ error: 'Database error while fetching the question' });
        }
        if (!results.length) return res.status(404).json({ error: 'Question not found.' });
        res.json(results[0]);
    });
});

router.post('/', (req, res) => {
    const rawTitle = typeof req.body.title === 'string' ? req.body.title : '';
    const description = typeof req.body.description === 'string' ? req.body.description : '';
    const { topic_id } = req.body;
    const user_id = req.userId;
    const groupId = req.userGroupId;
    const customTopic = typeof req.body.custom_topic === 'string' ? req.body.custom_topic.trim() : '';

    if (!description.trim()) {
        return res.status(400).json({ error: 'A question description is required.' });
    }
    if (!Number.isInteger(groupId) || groupId < 1) return res.status(403).json({ error: 'Your account needs a group assignment before posting.' });
    if (!Number.isInteger(Number(topic_id)) || Number(topic_id) < 1) {
        return res.status(400).json({ error: 'A valid topic_id is required.' });
    }

    const safeTitle = rawTitle.trim() || buildQuestionTitle(description);

    db.query('SELECT id, slug FROM topic WHERE id = ?', [Number(topic_id)], (topicError, topics) => {
        if (topicError) {
            console.error('Database Error (Validate Question Topic):', topicError);
            return res.status(500).json({ error: 'Database error while validating the topic.' });
        }
        if (!topics.length) return res.status(400).json({ error: 'The selected topic does not exist.' });

        const selectedTopic = topics[0];
        if (selectedTopic.slug === 'other' && (customTopic.length < 3 || customTopic.length > 60)) {
            return res.status(400).json({ error: 'Your topic must be between 3 and 60 characters.' });
        }

        const savedCustomTopic = selectedTopic.slug === 'other' ? customTopic : null;
        const sql = `
            INSERT INTO question (title, description, user_id, topic_id, custom_topic, group_id)
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        db.query(sql, [
            safeTitle.slice(0, 255),
            description.trim(),
            Number(user_id),
            Number(topic_id),
            savedCustomTopic,
            groupId
        ], (err, result) => {
            if (err) {
                console.error('Database Error (POST Question):', err);
                return res.status(500).json({ error: 'Database error while saving question' });
            }
            db.query(`
                INSERT INTO notifications (recipient_id, group_id, type, message, question_id)
                SELECT users.id, ?, 'NEW_QUESTION', 'A new question was posted in your group.', ?
                FROM users
                WHERE users.group_id = ? AND users.approval_status = 'APPROVED'
                  AND (users.role = 'ADMIN' OR users.id <> ?)
            `, [groupId, result.insertId, groupId, user_id], (notificationError) => {
                if (notificationError) {
                    console.error('Could not create question notifications:', notificationError);
                    return res.status(500).json({ error: 'Question saved, but notifications could not be created.' });
                }
                db.query(`
                    INSERT INTO activity_logs
                        (user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
                    VALUES (?, ?, ?, 'QUESTION', ?, 'QUESTION_CREATED', 'Posted a question.')
                `, [user_id, groupId, req.userRole, result.insertId], (activityError) => {
                    if (activityError) {
                        console.error('Could not record question activity:', activityError);
                        return res.status(500).json({ error: 'Question saved, but its activity could not be recorded.' });
                    }
                    return res.status(201).json({
                        message: 'Question posted successfully',
                        questionId: result.insertId
                    });
                });
            });
        });
    });
});

module.exports = router;
