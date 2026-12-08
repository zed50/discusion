const express = require('express');
const db = require('../db');
const authenticate = require('../middleware/authenticate');

const router = express.Router();
router.use(authenticate);

function canAccessGroup(req, groupId) {
    return req.userRole === 'SUPER_ADMIN' || Number(groupId) === req.userGroupId;
}

router.get('/question/:questionId', (req, res) => {
    const questionId = Number(req.params.questionId);
    if (!Number.isInteger(questionId) || questionId < 1) {
        return res.status(400).json({ error: 'A valid question is required.' });
    }
    db.query(`
        SELECT comments.id, comments.question_id, comments.answer_id, comments.user_id,
               comments.content, comments.created_at,
               COALESCE(NULLIF(users.full_name, ''), users.username) AS author
        FROM discussion_comments comments
        INNER JOIN question ON question.id = comments.question_id
        LEFT JOIN users ON users.id = comments.user_id
        WHERE question.id = ? AND (? = 1 OR question.group_id = ?)
        ORDER BY comments.created_at ASC
    `, [questionId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId], (error, comments) => {
        if (error) {
            console.error('Database Error (GET Discussion Comments):', error);
            return res.status(500).json({ error: 'Could not load discussion comments.' });
        }
        return res.json(comments);
    });
});

router.post('/', (req, res) => {
    const questionId = Number(req.body?.question_id);
    const answerId = req.body?.answer_id == null || req.body.answer_id === ''
        ? null : Number(req.body.answer_id);
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!Number.isInteger(questionId) || questionId < 1
        || (answerId !== null && (!Number.isInteger(answerId) || answerId < 1))) {
        return res.status(400).json({ error: 'A valid discussion is required.' });
    }
    if (!content || content.length > 2000) {
        return res.status(400).json({ error: 'Comments must be between 1 and 2,000 characters.' });
    }
    db.query('SELECT id, group_id, user_id FROM question WHERE id = ?', [questionId], (questionError, questions) => {
        if (questionError) {
            console.error('Database Error (Validate Comment Question):', questionError);
            return res.status(500).json({ error: 'Could not validate the discussion.' });
        }
        if (!questions.length || !canAccessGroup(req, questions[0].group_id)) {
            return res.status(404).json({ error: 'Discussion not found.' });
        }
        const insertComment = () => {
            db.query(
                'INSERT INTO discussion_comments (question_id, answer_id, user_id, content) VALUES (?, ?, ?, ?)',
                [questionId, answerId, req.userId, content],
                (insertError, result) => {
                    if (insertError) {
                        console.error('Database Error (POST Discussion Comment):', insertError);
                        return res.status(500).json({ error: 'Could not post your comment.' });
                    }
                    db.query(`
                        SELECT comments.id, comments.question_id, comments.answer_id, comments.user_id,
                               comments.content, comments.created_at,
                               COALESCE(NULLIF(users.full_name, ''), users.username) AS author
                        FROM discussion_comments comments
                        LEFT JOIN users ON users.id = comments.user_id
                        WHERE comments.id = ?
                    `, [result.insertId], (savedError, savedRows) => {
                        if (savedError || !savedRows.length) {
                            console.error('Could not reload saved comment:', savedError);
                            return res.status(500).json({ error: 'Comment was saved but could not be loaded.' });
                        }
                        const savedComment = savedRows[0];
                        const groupId = questions[0].group_id;
                        if (!Number.isInteger(Number(groupId)) || Number(groupId) < 1) {
                            return res.status(409).json({ error: 'Assign this legacy discussion to a group before commenting.' });
                        }
                        const recipientId = Number(questions[0].user_id);
                        const notify = (done) => {
                            if (recipientId === req.userId) return done(null);
                            db.query(
                                `INSERT INTO notifications (recipient_id, group_id, type, message, question_id)
                                 VALUES (?, ?, 'NEW_COMMENT', 'A new comment was posted in your discussion.', ?)`,
                                [recipientId, groupId, questionId],
                                done
                            );
                        };
                        return notify((notifyError) => {
                            if (notifyError) {
                                console.error('Could not create comment notification:', notifyError);
                                return res.status(500).json({ error: 'Comment saved, but its notification could not be created.' });
                            }
                            db.query(`
                                INSERT INTO activity_logs
                                    (user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
                                VALUES (?, ?, ?, 'COMMENT', ?, 'COMMENT_CREATED', 'Posted a discussion comment.')
                            `, [req.userId, groupId, req.userRole, savedComment.id], (activityError) => {
                                if (activityError) {
                                    console.error('Could not record comment activity:', activityError);
                                    return res.status(500).json({ error: 'Comment saved, but its activity could not be recorded.' });
                                }
                                return res.status(201).json(savedComment);
                            });
                        });
                    });
                }
            );
        };
        if (answerId === null) return insertComment();
        db.query(
            'SELECT id FROM answer WHERE id = ? AND question_id = ?',
            [answerId, questionId],
            (answerError, answers) => {
                if (answerError) {
                    console.error('Database Error (Validate Comment Answer):', answerError);
                    return res.status(500).json({ error: 'Could not validate the answer.' });
                }
                if (!answers.length) return res.status(404).json({ error: 'Discussion answer not found.' });
                return insertComment();
            }
        );
    });
});

module.exports = router;
