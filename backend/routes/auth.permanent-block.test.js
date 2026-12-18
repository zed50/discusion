
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const test = require('node:test');
const jwt = require('jsonwebtoken');
const { hashEmail } = require('../permanent-block');

const dbPath = require.resolve('../db');
const routePath = require.resolve('./auth');

const originalModules = {
    db: require.cache[dbPath],
    routes: require.cache[routePath]
};

const blockedEmail = 'blocked@example.com';
const blockedHash = hashEmail(blockedEmail);
let insertedUsers = [];

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        getConnection(callback) {
            callback(null, {
                beginTransaction(callback) {
                    callback(null);
                },
                commit(callback) {
                    callback(null);
                },
                rollback(callback) {
                    callback(null);
                },
                release() {},
                query(sql, params, callback) {
                    if (sql === 'SELECT GET_LOCK(?, 10) AS acquired') {
                        callback(null, [{ acquired: 1 }]);
                    } else if (sql.includes('FROM `groups` WHERE id = ?')) {
                        callback(null, [{ id: Number(params[0]) }]);
                    } else if (sql.includes('SELECT id FROM permanent_user_blocks')) {
                        callback(null, params[0] === blockedHash ? [{ id: 1 }] : []);
                    } else if (sql === 'SELECT RELEASE_LOCK(?)') {
                        callback(null, [{ released: 1 }]);
                    } else if (sql.includes('INSERT INTO users')) {
                        insertedUsers.push(params);
                        callback(null, { insertId: 31 });
                    } else {
                        callback(new Error(`Unexpected connection query: ${sql}`));
                    }
                }
            });
        },

        query(sql, params, callback) {
            if (sql.includes('FROM permanent_user_blocks')) {
                callback(null, params[0] === blockedHash ? [{ id: 1 }] : []);
                return;
            }

            if (sql.includes('FROM users LEFT JOIN `groups`')) {
                callback(null, []);
                return;
            }

            callback(new Error(`Unexpected pool query: ${sql}`));
        }
    }
};

delete require.cache[routePath];
const authRoutes = require('./auth');
const authenticate = require('../middleware/authenticate');

test('registration and login reject a permanently blocked email', async (t) => {
    insertedUsers = [];

    const app = express();
    app.use(express.json());
    app.use('/auth', authRoutes);

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    t.after(async () => {
        await new Promise((resolve, reject) =>
            server.close((error) => error ? reject(error) : resolve())
        );

        for (const [path, original] of [
            [dbPath, originalModules.db],
            [routePath, originalModules.routes]
        ]) {
            if (original) require.cache[path] = original;
            else delete require.cache[path];
        }
    });

    const endpoint = `http://127.0.0.1:${server.address().port}/auth`;

    const registration = await fetch(`${endpoint}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            first_name: 'Blocked',
            last_name: 'User',
            email: blockedEmail,
            group_id: 1,
            password: 'valid-password'
        })
    });

    assert.equal(registration.status, 403);
    assert.deepEqual(await registration.json(), {
        error: 'This account has been permanently restricted from accessing the platform.'
    });
    assert.equal(insertedUsers.length, 0);

    const newRegistration = await fetch(`${endpoint}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            first_name: 'New',
            last_name: 'Member',
            email: 'new-member@example.com',
            group_id: 1,
            password: 'valid-password'
        })
    });

    assert.equal(newRegistration.status, 201);
    assert.equal(insertedUsers.length, 1);
    assert.equal(insertedUsers[0][1], 'New');
    assert.equal(insertedUsers[0][2], 'Member');
    assert.equal(insertedUsers[0][4], 'new-member@example.com');
    assert.equal(insertedUsers[0][6], 1);

    const login = await fetch(`${endpoint}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: blockedEmail,
            password: 'valid-password'
        })
    });

    assert.equal(login.status, 403);
    assert.deepEqual(await login.json(), {
        error: 'This account has been permanently restricted from accessing the platform.'
    });
});

test('a token issued before deletion cannot access protected APIs afterwards', async (t) => {
    const originalDb = require.cache[dbPath];

    require.cache[dbPath] = {
        id: dbPath,
        filename: dbPath,
        loaded: true,
        exports: {
            query(sql, params, callback) {
                if (sql.includes('FROM permanent_user_blocks')) {
                    callback(null, []);
                    return;
                }

                if (sql.includes('FROM users')) {
                    callback(null, []);
                    return;
                }

                callback(new Error(`Unexpected query: ${sql}`));
            }
        }
    };

    delete require.cache[require.resolve('../middleware/authenticate')];
    const isolatedAuthenticate = require('../middleware/authenticate');

    const app = express();
    app.get('/protected', isolatedAuthenticate, (req, res) => {
        res.json({ ok: true });
    });

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
        const token = jwt.sign(
            { id: 31, role: 'USER' },
            process.env.JWT_SECRET || 'your_secret_key'
        );

        const response = await fetch(
            `http://127.0.0.1:${server.address().port}/protected`,
            {
                headers: { Authorization: `Bearer ${token}` }
            }
        );

        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), {
            error: 'Your account no longer exists.'
        });
    } finally {
        await new Promise((resolve, reject) =>
            server.close((error) => error ? reject(error) : resolve())
        );

        if (originalDb) require.cache[dbPath] = originalDb;
        else delete require.cache[dbPath];

        delete require.cache[require.resolve('../middleware/authenticate')];
    }
});
