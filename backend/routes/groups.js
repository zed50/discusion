const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', (req, res) => {
    db.query('SELECT id, name FROM `groups` WHERE is_available = 1 ORDER BY id ASC', (error, groups) => {
        if (error) {
            console.error('Database Error (GET Groups):', error);
            return res.status(500).json({ error: 'Could not load available groups.' });
        }
        return res.status(200).json({ groups });
    });
});

module.exports = router;
