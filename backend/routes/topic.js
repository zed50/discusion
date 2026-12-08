const express = require('express');
const router = express.Router();
const db = require('../db');
const authenticate = require('../middleware/authenticate');
router.use(authenticate);

router.get('/', (req, res) => {
    let questionScope = '';
    const params = [];
    if (req.userRole !== 'SUPER_ADMIN') {
        questionScope = ' AND question.group_id = ?';
        params.push(req.userGroupId);
    } else if (req.query.group_id !== undefined && req.query.group_id !== '') {
        const groupId = Number(req.query.group_id);
        if (!Number.isInteger(groupId) || groupId < 1) {
            return res.status(400).json({ error: 'A valid group filter is required.' });
        }
        questionScope = ' AND question.group_id = ?';
        params.push(groupId);
    }
    const sql = `
        SELECT topic.id, topic.name, topic.slug, topic.category,
               topic.category_slug, topic.subgroup, topic.description,
               topic.sort_order, COUNT(question.id) AS question_count
        FROM topic
        LEFT JOIN question ON question.topic_id = topic.id${questionScope}
        WHERE topic.slug <> 'general'
        GROUP BY topic.id, topic.name, topic.slug, topic.category,
                 topic.category_slug, topic.subgroup, topic.description,
                 topic.sort_order
        ORDER BY topic.sort_order, topic.name
    `;

    db.query(sql, params, (err, results) => {
        if (err) {
            console.error('Database Error (GET Topics):', err);
            return res.status(500).json({ error: 'Database error while fetching topics' });
        }
        res.json(results);
    });
});

module.exports = router;
