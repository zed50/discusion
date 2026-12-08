const express = require('express');
const db = require('../db');
const authenticate = require('../middleware/authenticate');

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
    const allGroups = req.userRole === 'SUPER_ADMIN' && req.query.all === 'true';
    const groupId = req.query.group_id === undefined || req.query.group_id === ''
        ? null : Number(req.query.group_id);
    if (groupId !== null && (!Number.isInteger(groupId) || groupId < 1)) {
        return res.status(400).json({ error: 'A valid group filter is required.' });
    }
    if (groupId !== null && req.userRole !== 'SUPER_ADMIN' && groupId !== req.userGroupId) {
        return res.status(403).json({ error: 'You cannot view notifications for another group.' });
    }
    const conditions = [];
    const params = [];
    if (!allGroups) {
        conditions.push('notifications.recipient_id = ?');
        params.push(req.userId);
    }
    if (req.userRole !== 'SUPER_ADMIN') {
        conditions.push('notifications.group_id = ?');
        params.push(req.userGroupId);
    } else if (groupId !== null) {
        conditions.push('notifications.group_id = ?');
        params.push(groupId);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    db.query(`
        SELECT notifications.id, notifications.recipient_id, notifications.group_id,
               \`groups\`.name AS group_name, notifications.type, notifications.message,
               notifications.question_id, notifications.sender_id, notifications.is_read, notifications.created_at,
               COALESCE(NULLIF(sender.full_name, ''), sender.username) AS sender_name
        FROM notifications INNER JOIN \`groups\` ON \`groups\`.id = notifications.group_id
        LEFT JOIN users sender ON sender.id = notifications.sender_id
        ${where}
        ORDER BY notifications.created_at DESC LIMIT 200
    `, params, (error, rows) => {
        if (error) {
            console.error('Database Error (GET Notifications):', error);
            return res.status(500).json({ error: 'Could not load notifications.' });
        }
        return res.json({ notifications: rows });
    });
});

router.patch('/:id/read', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid notification ID.' });
    const groupCondition = req.userRole === 'SUPER_ADMIN'
        ? '1'
        : 'notifications.group_id = ?';
    const params = req.userRole === 'SUPER_ADMIN'
        ? [id, req.userId]
        : [id, req.userId, req.userGroupId];
    db.query(
        `UPDATE notifications SET is_read = 1
         WHERE id = ? AND recipient_id = ? AND ${groupCondition}`,
        params,
        (error, result) => {
            if (error) {
                console.error('Database Error (Mark Notification Read):', error);
                return res.status(500).json({ error: 'Could not update the notification.' });
            }
            if (!result.affectedRows) return res.status(404).json({ error: 'Notification not found.' });
            return res.json({ message: 'Notification marked as read.' });
        }
    );
});

module.exports = router;
