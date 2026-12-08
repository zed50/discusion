const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const test = require('node:test');

const dbPath = require.resolve('../db');
const routePath = require.resolve('./groups');
const originalDbModule = require.cache[dbPath];
const originalRouteModule = require.cache[routePath];
const groups = [
    { id: 1, name: 'Group 1' },
    { id: 20, name: 'Group 20' }
];
let databaseError;

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        query(sql, callback) {
            assert.equal(
                sql,
                'SELECT id, name FROM `groups` WHERE is_available = 1 ORDER BY id ASC'
            );
            callback(databaseError, groups);
        }
    }
};
delete require.cache[routePath];
const groupRoutes = require('./groups');

test('GET /groups returns the available database groups and reports query errors as JSON', async (t) => {
    const app = express();
    app.use('/api/groups', groupRoutes);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
        if (originalDbModule) require.cache[dbPath] = originalDbModule;
        else delete require.cache[dbPath];
        if (originalRouteModule) require.cache[routePath] = originalRouteModule;
        else delete require.cache[routePath];
    });

    databaseError = null;
    const success = await fetch(`http://127.0.0.1:${server.address().port}/api/groups`);
    assert.equal(success.status, 200);
    assert.match(success.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await success.json(), { groups });

    databaseError = new Error('database unavailable');
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
        const failure = await fetch(`http://127.0.0.1:${server.address().port}/api/groups`);
        assert.equal(failure.status, 500);
        assert.match(failure.headers.get('content-type'), /application\/json/);
        assert.deepEqual(await failure.json(), { error: 'Could not load available groups.' });
    } finally {
        console.error = originalConsoleError;
        databaseError = null;
    }
});
