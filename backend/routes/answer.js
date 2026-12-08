const express = require('express');
const router = express.Router();
const db = require('../db');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const authenticate = require('../middleware/authenticate');
router.use(authenticate);

// configure multer storage (files stored in backend/uploads subfolder)
const storage = multer.diskStorage({
    destination: function(req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function(req, file, cb) {
        const extension = path.extname(file.originalname).toLowerCase().slice(0, 10);
        cb(null, `${Date.now()}-${require('crypto').randomBytes(12).toString('hex')}${extension}`);
    }
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024, files: 2 } });

function removeUploadedFiles(files) {
    for (const uploaded of Object.values(files || {}).flat()) {
        fs.unlink(uploaded.path, (error) => {
            if (error && error.code !== 'ENOENT') console.error('Could not remove rejected answer upload:', error);
        });
    }
}

// ---------- GET ANSWERS FOR A SPECIFIC QUESTION ----------
// This route now fetches the content PLUS the name of the person who wrote it
// also returns paths for any uploaded image/video
router.get('/:question_id', (req, res) => {
    const questionId = Number(req.params.question_id);
    if (!Number.isInteger(questionId) || questionId < 1) {
        return res.status(400).json({ error: 'A valid question is required.' });
    }

    const sql = `
        SELECT 
            answer.id, 
            answer.content, 
            answer.created_at, 
            answer.image_path,
            answer.video_path,
            answer.user_id,
            COALESCE(NULLIF(users.full_name, ''), users.username) AS full_name
        FROM answer
        INNER JOIN question ON question.id = answer.question_id
        LEFT JOIN users ON answer.user_id = users.id
        WHERE answer.question_id = ?
          AND (? = 1 OR question.group_id = ?)
        ORDER BY answer.created_at ASC
    `;

    const isSuperAdmin = req.userRole === 'SUPER_ADMIN';
    db.query(sql, [questionId, isSuperAdmin ? 1 : 0, req.userGroupId], (err, results) => {
        if (err) {
            console.error("Database Error (GET Answers):", err);
            return res.status(500).json({ error: 'Database error while fetching answers' });
        }
        res.json(results);
    });
});

// ---------- POST A NEW ANSWER ----------
// Accepts optional image/video uploads along with text
// multer middleware handles multipart/form-data
router.post('/', authenticate, upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'video', maxCount: 1 }
]), (req, res) => {
    // if body fields come from multipart they are strings
    const { content, question_id } = req.body;
    const user_id = req.userId;
    const questionId = Number(question_id);

    // SAFETY CHECK: Ensure required fields are present
    if (!content || !Number.isInteger(questionId) || questionId < 1) {
        removeUploadedFiles(req.files);
        return res.status(400).json({ 
            error: 'A question and answer content are required.'
        });
    }

    // determine file paths if any
    let imagePath = null;
    let videoPath = null;
    if (req.files) {
        if (req.files.image && req.files.image[0]) {
            imagePath = req.files.image[0].filename; // store filename, will serve from /uploads
        }
        if (req.files.video && req.files.video[0]) {
            videoPath = req.files.video[0].filename;
        }
    }

    db.query(
        'SELECT id FROM question WHERE id = ? AND (? = 1 OR group_id = ?)',
        [questionId, req.userRole === 'SUPER_ADMIN' ? 1 : 0, req.userGroupId],
        (questionError, questions) => {
            if (questionError) {
                removeUploadedFiles(req.files);
                console.error('Database Error (Validate Answer Question):', questionError);
                return res.status(500).json({ error: 'Could not validate the discussion.' });
            }
            if (!questions.length) {
                removeUploadedFiles(req.files);
                return res.status(404).json({ error: 'Question not found.' });
            }
            const sql = `
                INSERT INTO answer (content, question_id, user_id, image_path, video_path)
                VALUES (?, ?, ?, ?, ?)
            `;
            db.query(sql, [content, questionId, user_id, imagePath, videoPath], (err, result) => {
                if (err) {
                    removeUploadedFiles(req.files);
                    console.error('Database Error (POST Answer):', err);
                    return res.status(500).json({ error: 'Database error while saving answer' });
                }
                db.query(`
                    INSERT INTO notifications (recipient_id, group_id, type, message, question_id)
                    SELECT users.id, question.group_id, 'NEW_ANSWER',
                           'A new answer was posted to your question.', question.id
                    FROM question INNER JOIN users ON users.id = question.user_id
                    WHERE question.id = ? AND users.id <> ?
                `, [questionId, user_id], (notificationError) => {
                    if (notificationError) {
                        console.error('Could not create answer notification:', notificationError);
                        return res.status(500).json({ error: 'Answer saved, but its notification could not be created.' });
                    }
                    db.query(`
                        INSERT INTO activity_logs
                            (user_id, group_id, actor_role, target_resource_type, target_resource_id, action, description)
                        SELECT ?, question.group_id, ?, 'ANSWER', ?, 'ANSWER_CREATED', 'Posted an answer.'
                        FROM question WHERE question.id = ?
                    `, [user_id, req.userRole, result.insertId, questionId], (activityError) => {
                        if (activityError) {
                            console.error('Could not record answer activity:', activityError);
                            return res.status(500).json({ error: 'Answer saved, but its activity could not be recorded.' });
                        }
                        return res.status(201).json({
                            message: 'Answer posted successfully',
                            answerId: result.insertId
                        });
                    });
                });
            });
        }
    );
});

module.exports = router;