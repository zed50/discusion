
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const test = require('node:test');

const dbPath = require.resolve('../db');
const authPath = require.resolve('../middleware/authenticate');
const routePath = require.resolve('./admin');
const originalModules = {
    db: require.cache[dbPath],
    auth: require.cache[authPath],
    routes: require.cache[routePath]
};
let users;
let blocks;
let activityLogs;
let transactionSnapshot;
let failActivityInsert;
let socketEvents;
let disconnectedRooms;

const resetData = () => {
    users = [
        { id: 21, username: 'pending-user', email: 'pending@example.com', role: 'USER', approval_status: 'PENDING', group_id: 1 },
        { id: 22, username: 'approved-user', email: 'approved@example.com', role: 'USER', approval_status: 'APPROVED', group_id: 1 },
        { id: 23, username: 'super-admin', email: 'super@example.com', role: 'SUPER_ADMIN', approval_status: 'APPROVED' }
    ];
    blocks = [];
    activityLogs = [];
    transactionSnapshot = null;
    failActivityInsert = false;
    socketEvents = [];
    disconnectedRooms = [];
};

resetData();

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        getConnection(callback) {
            callback(null, {
                beginTransaction(callback) {
                    transactionSnapshot = {
                        users: users.map((user) => ({ ...user })),
                        blocks: blocks.slice(),
                        activityLogs: activityLogs.slice()
                    };
                    callback(null);
                },
                commit(callback) {
                    transactionSnapshot = null;
                    callback(null);
                },
                rollback(callback) {
                    if (transactionSnapshot) {
                        users = transactionSnapshot.users;
                        blocks = transactionSnapshot.blocks;
                        activityLogs = transactionSnapshot.activityLogs;
                    }
                    transactionSnapshot = null;
                    callback(null);
                },
                release() {},
                query(sql, params, callback) {
                    if (sql === 'SELECT GET_LOCK(?, 10) AS acquired') {
                        callback(null, [{ acquired: 1 }]);
                    } else if (sql === 'SELECT id, username, email, role, group_id FROM users WHERE id = ?'
                        || sql === 'SELECT id, username, email, role, group_id FROM users WHERE id = ? FOR UPDATE') {
                        callback(null, users.filter((user) => user.id === Number(params[0])));
                    } else if (sql.startsWith('SELECT id FROM permanent_user_blocks WHERE identity_hash IN')) {
                        callback(null, blocks.filter((block) => block.identity_hash === params[0]));
                    } else if (sql.includes('INSERT INTO permanent_user_blocks')) {
                        blocks.push({
                            blocked_user_id: Number(params[0]),
                            identity_hash: params[1],
                            blocked_by: Number(params[2]),
                            blocked_by_role: params[3],
                            status: 'PERMANENTLY_BLOCKED'
                        });
                        callback(null, { affectedRows: 1 });
                    } else if (sql === "DELETE FROM users WHERE id = ? AND role = 'USER'") {
                        const index = users.findIndex((user) => user.id === Number(params[0]) && user.role === 'USER');
                        if (index === -1) return callback(null, { affectedRows: 0 });
                        users.splice(index, 1);
                        callback(null, { affectedRows: 1 });
                    } else if (sql.includes('INSERT INTO activity_logs')) {
                        if (failActivityInsert) return callback(new Error('Audit insert failed.'));
                        activityLogs.push(params.slice());
                        callback(null, { affectedRows: 1 });
                    } else if (sql === 'SELECT RELEASE_LOCK(?)') {
                        callback(null, [{ released: 1 }]);
                    } else {
                        callback(new Error(`Unexpected SQL query: ${sql}`));
                    }
                }
            });
        }
    }
};

require.cache[authPath] = {
    id: authPath,
    filename: authPath,
    loaded: true,
    exports: (req, res, next) => {
        const role = req.get('x-test-role');

        req.user = {
            id: 3,
            role,
            groupId: 1
        };
        req.userId = 3;
        req.userRole = role;
        req.userGroupId = 1;

        next();
    }
};

delete require.cache[routePath];
const adminRoutes = require('./admin');

test('Admin and Super Admin permanently block users and cannot target administrator accounts', async (t) => {
    resetData();

    const app = express();
    app.use('/admin', adminRoutes);
    app.set('io', {
        to(room) {
            return { emit(event) { socketEvents.push([room, event]); } };
        },
        in(room) {
            return { disconnectSockets() { disconnectedRooms.push(room); } };
        }
    });
    app.use((error, req, res, next) => res.status(500).json({ error: 'Request failed.' }));

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    t.after(async () => {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

        for (const [path, original] of [
            [dbPath, originalModules.db],
            [authPath, originalModules.auth],
            [routePath, originalModules.routes]
        ]) {
            if (original) require.cache[path] = original;
            else delete require.cache[path];
        }
    });

    const endpoint = `http://127.0.0.1:${server.address().port}/admin/users`;
    const blockUser = (id, role = 'ADMIN') => fetch(`${endpoint}/${id}/block`, {
        method: 'POST',
        headers: { 'x-test-role': role }
    });

    const adminResponse = await blockUser(21);
    assert.equal(adminResponse.status, 200);
    assert.deepEqual(await adminResponse.json(), {
        message: 'User permanently blocked and removed successfully.'
    });
    assert.equal(users.some((user) => user.id === 21), false);
    assert.equal(blocks[0].blocked_user_id, 21);
    assert.equal(blocks[0].blocked_by_role, 'ADMIN');
    assert.equal(blocks[0].status, 'PERMANENTLY_BLOCKED');
    assert.deepEqual(activityLogs[0], [
        3, '21', 1, 'ADMIN', '21', 'PERMANENT_USER_BLOCK',
        'Permanently blocked user ID 21; administrator role ADMIN.'
    ]);

    const superAdminResponse = await blockUser(22, 'SUPER_ADMIN');
    assert.equal(superAdminResponse.status, 200);
    assert.equal(blocks[1].blocked_by_role, 'SUPER_ADMIN');

    await new Promise((resolve) => setTimeout(resolve, 120));

    assert.deepEqual(socketEvents, [
        ['user_21', 'account:blocked'],
        ['user_22', 'account:blocked']
    ]);
    assert.deepEqual(disconnectedRooms, ['user_21', 'user_22']);

    const adminTargetResponse = await blockUser(23, 'SUPER_ADMIN');
    assert.equal(adminTargetResponse.status, 403);

    const unauthorizedResponse = await blockUser(23, 'USER');
    assert.equal(unauthorizedResponse.status, 403);
    assert.equal(users.some((user) => user.id === 23), true);
});

test('permanent block and audit record roll back together when activity logging fails', async () => {
    resetData();
    failActivityInsert = true;

    const app = express();
    app.use('/admin', adminRoutes);
    app.use((error, req, res, next) => res.status(500).json({ error: 'Request failed.' }));

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/admin/users/21/block`, {
            method: 'POST',
            headers: { 'x-test-role': 'ADMIN' }
        });

        assert.equal(response.status, 500);
        assert.equal(users.some((user) => user.id === 21), true);
        assert.equal(blocks.length, 0);
        assert.equal(activityLogs.length, 0);
    } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

        failActivityInsert = false;

        for (const [path, original] of [
            [dbPath, originalModules.db],
            [authPath, originalModules.auth],
            [routePath, originalModules.routes]
        ]) {
            if (original) require.cache[path] = original;
            else delete require.cache[path];
        }
    }
});
