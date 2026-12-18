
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
const activityLogIds = new Set(['9007199254740993', '42', '77']);
const attemptedIds = [];
let failDelete = false;
let activityReadQueries = [];

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        query(sql, params, callback) {
            if (sql.includes('FROM activity_logs l')) {
                activityReadQueries.push({ sql, params });
                callback(null, [{ id: '42', action: 'USER_APPROVED', description: 'Approved user' }]);
                return;
            }
            if (sql !== 'DELETE FROM activity_logs WHERE id = ?') {
                callback(new Error(`Unexpected SQL query: ${sql}`));
                return;
            }
            attemptedIds.push(String(params[0]));
            if (failDelete) {
                callback(new Error('Database connection details must not reach clients.'));
                return;
            }
            callback(null, { affectedRows: activityLogIds.delete(String(params[0])) ? 1 : 0 });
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
            id: 1,
            role,
            groupId: 1
        };
        req.userId = 1;
        req.userRole = role;
        req.userGroupId = 1;

        next();
    }
};

delete require.cache[routePath];
const adminRoutes = require('./admin');

test('activity logs are group-scoped and deletion is Super Admin-only with validated IDs', async (t) => {
    const app = express();
    app.use('/admin', adminRoutes);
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

    const endpoint = `http://127.0.0.1:${server.address().port}/admin/activity`;
    const deleteLog = (id, role = 'SUPER_ADMIN') => fetch(`${endpoint}/${id}`, {
        method: 'DELETE',
        headers: { 'x-test-role': role }
    });

    const adminReadResponse = await fetch(endpoint, { headers: { 'x-test-role': 'ADMIN' } });
    assert.equal(adminReadResponse.status, 200);
    assert.equal(activityReadQueries[0].sql.includes('WHERE l.group_id = ?'), true);
    assert.equal(activityReadQueries[0].params[0], 1);

    const superAdminReadResponse = await fetch(endpoint, { headers: { 'x-test-role': 'SUPER_ADMIN' } });
    assert.equal(superAdminReadResponse.status, 200);
    assert.equal(activityReadQueries[1].sql.includes('WHERE l.group_id = ?'), false);
    assert.deepEqual(await superAdminReadResponse.json(), {
        logs: [{ id: '42', action: 'USER_APPROVED', description: 'Approved user' }]
    });
    assert.deepEqual([...activityLogIds], ['9007199254740993', '42', '77']);

    const deletedResponse = await deleteLog('9007199254740993');
    assert.equal(deletedResponse.status, 200);
    assert.deepEqual(await deletedResponse.json(), { message: 'Activity log deleted successfully.' });
    assert.deepEqual([...activityLogIds], ['42', '77']);
    assert.deepEqual(attemptedIds, ['9007199254740993']);

    const missingResponse = await deleteLog('9007199254740993');
    assert.equal(missingResponse.status, 404);
    assert.deepEqual(await missingResponse.json(), { error: 'Activity log not found.' });

    const invalidResponse = await deleteLog('9223372036854775808');
    assert.equal(invalidResponse.status, 400);
    assert.deepEqual(await invalidResponse.json(), { error: 'Invalid activity log ID.' });
    assert.deepEqual(attemptedIds, ['9007199254740993', '9007199254740993']);

    const adminResponse = await deleteLog('42', 'ADMIN');
    assert.equal(adminResponse.status, 403);
    assert.deepEqual([...activityLogIds], ['42', '77']);
    assert.deepEqual(attemptedIds, ['9007199254740993', '9007199254740993']);

    const userResponse = await deleteLog('77', 'USER');
    assert.equal(userResponse.status, 403);
    assert.deepEqual([...activityLogIds], ['42', '77']);
    assert.deepEqual(attemptedIds, ['9007199254740993', '9007199254740993']);

    failDelete = true;
    const loggedErrors = [];
    const originalConsoleError = console.error;
    console.error = (...args) => loggedErrors.push(args);

    let serverErrorResponse;
    try {
        serverErrorResponse = await deleteLog('77');
    } finally {
        console.error = originalConsoleError;
    }

    assert.equal(serverErrorResponse.status, 500);
    assert.deepEqual(await serverErrorResponse.json(), { error: 'Unable to delete activity log.' });
    assert.equal(loggedErrors[0][0], 'Failed to delete activity log:');
    assert.deepEqual([...activityLogIds], ['42', '77']);
    assert.deepEqual(attemptedIds, ['9007199254740993', '9007199254740993', '77']);

    failDelete = false;
});
