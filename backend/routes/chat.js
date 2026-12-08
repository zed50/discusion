const express = require('express');
const db = require('../db');
const authenticate = require('../middleware/authenticate');

const router = express.Router();
router.use(authenticate);

// GET /api/chat/conversations - List recent conversations with latest message, timestamp & unread count
router.get('/conversations', (req, res) => {
    const currentUserId = req.userId;

    const sql = `
        SELECT 
            partner.id AS partner_id,
            partner.username,
            partner.first_name,
            partner.last_name,
            partner.full_name,
            partner.avatar_url,
            latest.id AS last_message_id,
            latest.content AS last_message_content,
            latest.created_at AS last_message_time,
            latest.sender_id AS last_message_sender_id,
            COALESCE(unread.unread_count, 0) AS unread_count
        FROM users partner
        INNER JOIN (
            SELECT 
                CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS other_user_id,
                MAX(id) AS max_id
            FROM chat_messages
            WHERE sender_id = ? OR recipient_id = ?
            GROUP BY other_user_id
        ) latest_conv ON latest_conv.other_user_id = partner.id
        INNER JOIN chat_messages latest ON latest.id = latest_conv.max_id
        LEFT JOIN (
            SELECT sender_id, COUNT(*) AS unread_count
            FROM chat_messages
            WHERE recipient_id = ? AND is_read = 0
            GROUP BY sender_id
        ) unread ON unread.sender_id = partner.id
        WHERE (? = 1 OR partner.group_id = ?)
        ORDER BY latest.created_at DESC
    `;

    const superAdmin = req.userRole === 'SUPER_ADMIN' ? 1 : 0;
    db.query(sql, [currentUserId, currentUserId, currentUserId, currentUserId,
        superAdmin, req.userGroupId], (err, conversations) => {
        if (res.headersSent) return;
        if (err) {
            console.error('Database Error (GET Conversations):', err.message);
            return res.status(500).json({ error: 'Could not load recent conversations.' });
        }
        res.json(conversations || []);
    });
});

// GET /api/chat/members (and /users for backward compatibility) - List eligible community members
router.get(['/members', '/users'], (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const currentUserId = req.userId;

    let sql = `
        SELECT 
            users.id, 
            users.username,
            users.first_name,
            users.last_name,
            users.full_name, 
            users.bio, 
            users.avatar_url,
            users.created_at,
            (SELECT COUNT(*) FROM question WHERE question.user_id = users.id AND question.group_id = users.group_id) AS question_count,
            (SELECT COUNT(*) FROM answer INNER JOIN question ON question.id = answer.question_id
                WHERE answer.user_id = users.id AND question.group_id = users.group_id) AS answer_count,
            (SELECT COUNT(*) FROM chat_messages
                WHERE chat_messages.sender_id = users.id
                  AND chat_messages.recipient_id = ?
                  AND chat_messages.is_read = 0) AS unread_count
        FROM users
        WHERE users.id <> ?
          AND users.role = 'USER' AND users.approval_status = 'APPROVED'
          AND (? = 1 OR users.group_id = ?)
    `;
    const params = [currentUserId, currentUserId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId];

    if (search) {
        sql += ' AND (users.first_name LIKE ? OR users.last_name LIKE ? OR users.full_name LIKE ?)';
        params.push('%' + search + '%', '%' + search + '%', '%' + search + '%');
    }

    sql += ' ORDER BY users.username ASC LIMIT 100';

    db.query(sql, params, (err, members) => {
        if (res.headersSent) return;
        if (err) {
            console.error('Database Error (GET Chat Members):', err.message);
            return res.status(500).json({ error: 'Could not load community members.' });
        }
        res.json(members || []);
    });
});

// GET /api/chat/unread-count - Total unread messages count for current user
router.get('/unread-count', (req, res) => {
    const sql = `SELECT COUNT(*) AS count FROM chat_messages message
        INNER JOIN users sender ON sender.id = message.sender_id
        WHERE message.recipient_id = ? AND message.is_read = 0
          AND (? = 1 OR sender.group_id = ?)`;
    db.query(sql, [req.userId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId], (err, results) => {
        if (res.headersSent) return;
        if (err) {
            console.error('Database Error (GET Unread Count):', err.message);
            return res.status(500).json({ error: 'Could not load unread message count.' });
        }
        res.json({ unread_count: results[0]?.count || 0 });
    });
});

// GET /api/chat/:userId/messages - Messages in a 1-on-1 conversation
router.get('/:userId/messages', (req, res) => {
    const recipientId = Number(req.params.userId);
    const afterId = Number(req.query.after || 0);
    const currentUserId = req.userId;

    if (!Number.isInteger(recipientId) || recipientId < 1 || recipientId === currentUserId
        || !Number.isInteger(afterId) || afterId < 0) {
        return res.status(400).json({ error: 'A valid conversation participant is required.' });
    }

    // Function to fetch messages after optional read marking
    const fetchMessages = () => {
        const params = [currentUserId, recipientId, recipientId, currentUserId];
        let sql = `
            SELECT id, sender_id, recipient_id, content, created_at, is_read, read_at
            FROM chat_messages
            WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
        `;

        if (afterId > 0) {
            sql += ' AND id > ? ORDER BY id ASC LIMIT 100';
            params.push(afterId);
            db.query(sql, params, (error, messages) => {
                if (res.headersSent) return;
                if (error) {
                    console.error('Database Error (GET New Messages):', error.message);
                    return res.status(500).json({ error: 'Could not load messages.' });
                }
                res.json(messages || []);
            });
            return;
        }

        sql += ' ORDER BY id DESC LIMIT 100';
        db.query(sql, params, (error, messages) => {
            if (res.headersSent) return;
            if (error) {
                console.error('Database Error (GET Message History):', error.message);
                return res.status(500).json({ error: 'Could not load message history.' });
            }
            res.json((messages || []).reverse());
        });
    };

    db.query(
        'SELECT id FROM users WHERE id = ? AND (? = 1 OR group_id = ?)',
        [recipientId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId],
        (memberError, members) => {
            if (memberError) {
                console.error('Database Error (Validate Conversation Participant):', memberError.message);
                return res.status(500).json({ error: 'Could not validate conversation participant.' });
            }
            if (!members.length) return res.status(404).json({ error: 'Conversation not found.' });
            const markReadSql = `
                UPDATE chat_messages
                SET is_read = 1, read_at = CURRENT_TIMESTAMP
                WHERE sender_id = ? AND recipient_id = ? AND is_read = 0
            `;
            db.query(markReadSql, [recipientId, currentUserId], (markErr, markRes) => {
                if (!markErr) {
                    db.query(
                        `UPDATE notifications SET is_read = 1
                         WHERE recipient_id = ? AND type = 'NEW_MESSAGE'
                           AND sender_id = ? AND is_read = 0`,
                        [currentUserId, recipientId],
                        () => {}
                    );
                }
                if (!markErr && markRes && markRes.affectedRows > 0) {
                    try {
                        const io = req.app.get('io');
                        if (io) {
                            io.to('user_' + recipientId).emit('messages_read', { reader_id: currentUserId });
                        }
                    } catch (socketErr) {
                        console.warn('Socket emit error on messages_read (ignored):', socketErr.message);
                    }
                }
                fetchMessages();
            });
        }
    );
});

// POST /api/chat/:userId/messages - Send a private message
router.post('/:userId/messages', (req, res) => {
    const recipientId = Number(req.params.userId);
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const currentUserId = req.userId;

    if (!Number.isInteger(recipientId) || recipientId < 1) {
        return res.status(400).json({ error: 'Choose a valid community member.' });
    }
    if (recipientId === currentUserId) {
        return res.status(400).json({ error: 'You cannot send a message to yourself.' });
    }
    if (!content || content.length > 4000) {
        return res.status(400).json({ error: 'Messages must be between 1 and 4,000 characters.' });
    }

    // Verify the recipient is an approved member of the same group.
    db.query(
        `SELECT id, username, group_id FROM users
         WHERE id = ? AND role = 'USER' AND approval_status = 'APPROVED'
           AND (? = 1 OR group_id = ?)`,
        [recipientId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId],
        (userError, users) => {
        if (res.headersSent) return;
        if (userError) {
            console.error('Database Error (Validate Chat Recipient):', userError.message);
            return res.status(500).json({ error: 'Could not validate recipient.' });
        }
        if (!users || !users.length) {
            return res.status(404).json({ error: 'That community member could not be found.' });
        }

        const insertSql = 'INSERT INTO chat_messages (sender_id, recipient_id, content, is_read) VALUES (?, ?, ?, 0)';
        db.query(insertSql, [currentUserId, recipientId, content], (insertError, result) => {
            if (res.headersSent) return;
            if (insertError) {
                console.error('Database Error (POST Chat Message):', insertError.message);
                return res.status(500).json({ error: 'Your message could not be sent.' });
            }

            db.query(
                `INSERT INTO notifications
                    (recipient_id, group_id, sender_id, type, message, question_id, is_read)
                 SELECT ?, ?, ?, 'NEW_MESSAGE', ?, ?, 0
                 WHERE EXISTS (
                    SELECT 1 FROM users WHERE id = ? AND (? = 1 OR group_id = ?)
                 )`,
                [recipientId, users[0].group_id || req.userGroupId, currentUserId, content.slice(0, 500), null,
                    recipientId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId],
                (notificationError) => {
                    if (notificationError) console.error('Could not create chat notification:', notificationError);
                }
            );

            const fetchSql = 'SELECT id, sender_id, recipient_id, content, created_at, is_read, read_at FROM chat_messages WHERE id = ?';
            db.query(fetchSql, [result.insertId], (readError, messages) => {
                if (res.headersSent) return;
                const savedMessage = (!readError && messages && messages.length) ? messages[0] : {
                    id: result.insertId,
                    sender_id: currentUserId,
                    recipient_id: recipientId,
                    content,
                    created_at: new Date().toISOString(),
                    is_read: 0,
                    read_at: null
                };

                // Real-time broadcast to recipient and sender via Socket.IO
                try {
                    const io = req.app.get('io');
                    if (io) {
                        const recipientRoom = 'user_' + recipientId;
                        const senderRoom = 'user_' + currentUserId;
                        io.to(recipientRoom).emit('new_message', savedMessage);
                        io.to(recipientRoom).emit('conversation_updated', {
                            partner_id: currentUserId,
                            last_message: savedMessage
                        });
                        io.to(senderRoom).emit('conversation_updated', {
                            partner_id: recipientId,
                            last_message: savedMessage
                        });
                    }
                } catch (socketErr) {
                    console.warn('Socket broadcast error on new_message (ignored):', socketErr.message);
                }

                res.status(201).json(savedMessage);
            });
        });
    });
});

module.exports = router;
