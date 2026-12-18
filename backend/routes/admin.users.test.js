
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
let activityLogs;
let transactionSnapshot;
let connectionCount;
let failLogInsert;

const resetData = () => {
    users = [
        { id: 21, username: 'rejected-user', role: 'USER', approval_status: 'REJECTED', group_id: 1 },
        { id: 22, username: 'approved-user', role: 'USER', approval_status: 'APPROVED', group_id: 1 },
        { id: 23, username: 'regular-admin', role: 'ADMIN', approval_status: 'APPROVED' },
        { id: 24, username: 'another-rejected-user', role: 'USER', approval_status: 'REJECTED', group_id: 1 },
        { id: 25, username: 'rollback-user', role: 'USER', approval_status: 'REJECTED', group_id: 1 }
    ];
    activityLogs = [];
    transactionSnapshot = null;
    connectionCount = 0;
    failLogInsert = false;
};

resetData();

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        getConnection(callback) {
            connectionCount += 1;

            callback(null, {
                beginTransaction(callback) {
                    transactionSnapshot = {
                        users: users.map((user) => ({ ...user })),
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
                        activityLogs = transactionSnapshot.activityLogs;
                    }
                    transactionSnapshot = null;
                    callback(null);
                },
                release() {},
                query(sql, params, callback) {
                    if (sql === 'SELECT id, username, role, approval_status, group_id FROM users WHERE id = ? FOR UPDATE') {
                        callback(null, users.filter((user) => user.id === Number(params[0])));
                        return;
                    }

                    if (sql === "DELETE FROM users WHERE id = ? AND role = 'USER' AND approval_status = 'REJECTED'") {
                        const index = users.findIndex((user) =>
                            user.id === Number(params[0]) &&
                            user.role === 'USER' &&
                            user.approval_status === 'REJECTED'
                        );

                        if (index === -1) {
                            callback(null, { affectedRows: 0 });
                            return;
                        }

                        users.splice(index, 1);
                        callback(null, { affectedRows: 1 });
                        return;
                    }

                    if (sql.includes('INSERT INTO activity_logs')) {
                        if (failLogInsert) {
                            callback(new Error('Activity log insert failed.'));
                            return;
                        }

                        activityLogs.push(params.slice());
                        callback(null, { affectedRows: 1 });
                        return;
                    }

                    callback(new Error(`Unexpected SQL query: ${sql}`));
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

test('only Admins can permanently delete rejected users and the action is logged atomically', async (t) => {
    const app = express();
    app.use('/admin', adminRoutes);

    app.use((error, req, res, next) => {
        res.status(500).json({ error: 'Request failed.' });
    });

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    t.after(async () => {
        await new Promise((resolve, reject) =>
            server.close((error) => error ? reject(error) : resolve())
        );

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

    const deleteUser = (id, role = 'ADMIN') => fetch(`${endpoint}/${id}`, {
        method: 'DELETE',
        headers: { 'x-test-role': role }
    });

    const deletedResponse = await deleteUser(21);
    assert.equal(deletedResponse.status, 200);
    assert.deepEqual(await deletedResponse.json(), {
        message: 'Rejected user deleted successfully.'
    });
    assert.equal(users.some((user) => user.id === 21), false);
    assert.deepEqual(activityLogs, [
        [3, '21', 1, 'ADMIN', '21', 'USER_DELETED', 'Deleted rejected user account rejected-user']
    ]);

    const missingResponse = await deleteUser(21);
    assert.equal(missingResponse.status, 404);

    const approvedResponse = await deleteUser(22);
    assert.equal(approvedResponse.status, 409);

    const adminAccountResponse = await deleteUser(23);
    assert.equal(adminAccountResponse.status, 409);

    const invalidResponse = await deleteUser('2147483648');
    assert.equal(invalidResponse.status, 400);

    const connectionCountBeforeUnauthorized = connectionCount;
    const unauthorizedResponse = await deleteUser(24, 'USER');
    assert.equal(unauthorizedResponse.status, 403);
    assert.equal(connectionCount, connectionCountBeforeUnauthorized);
    assert.equal(users.some((user) => user.id === 24), true);

    failLogInsert = true;

    const failedResponse = await deleteUser(25, 'SUPER_ADMIN');
    assert.equal(failedResponse.status, 500);
    assert.equal(users.some((user) => user.id === 25), true);
    assert.equal(activityLogs.some((log) => log[1] === '25'), false);

    failLogInsert = false;

    const superAdminResponse = await deleteUser(24, 'SUPER_ADMIN');
    assert.equal(superAdminResponse.status, 200);
    assert.equal(users.some((user) => user.id === 24), false);
});
