
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { once } = require('node:events');
const express = require('express');
const test = require('node:test');

const dbPath = require.resolve('../db');
const authenticatePath = require.resolve('../middleware/authenticate');
const authRoutePath = require.resolve('./auth');
const questionRoutePath = require.resolve('./question');
const answerRoutePath = require.resolve('./answer');

const originalModules = new Map([
    [dbPath, require.cache[dbPath]],
    [authenticatePath, require.cache[authenticatePath]],
    [authRoutePath, require.cache[authRoutePath]],
    [questionRoutePath, require.cache[questionRoutePath]],
    [answerRoutePath, require.cache[answerRoutePath]]
]);

const user = {
    id: 42,
    username: 'approved-user',
    email: 'approved@example.com',
    role: 'USER',
    approval_status: 'APPROVED',
    token_version: 0,
    group_id: 1,
    group_available: 1
};

let questionInsert;
let answerInsert;

const questions = [
    { id: 83, group_id: 1, title: 'Group 1 question' },
    { id: 84, group_id: 2, title: 'Group 2 question' }
];

const answers = [
    { id: 91, question_id: 83, group_id: 1, content: 'Group 1 answer' },
    { id: 92, question_id: 84, group_id: 2, content: 'Group 2 answer' }
];

require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        query(sql, params, callback) {
            const query = sql.replace(/\s+/g, ' ').trim();
            params = params || [];

            if (query.includes('FROM permanent_user_blocks')) {
                callback(null, []);
            } else if (
                query.includes('FROM users') &&
                query.includes('LEFT JOIN `groups`') &&
                query.includes('WHERE users.email = ?')
            ) {
                callback(
                    null,
                    params[0] === user.email
                        ? [{ ...user, password: user.password }]
                        : []
                );
            } else if (
                query.includes('FROM users') &&
                query.includes('LEFT JOIN `groups`') &&
                query.includes('WHERE users.id = ?')
            ) {
                callback(
                    null,
                    Number(params[0]) === user.id ? [{ ...user }] : []
                );
            } else if (
                query.includes('FROM question') &&
                query.includes('question.id = ?')
            ) {
                const row = questions.find(
                    item =>
                        item.id === Number(params[0]) &&
                        item.group_id === Number(params[1])
                );

                callback(null, row ? [row] : []);
            } else if (query.includes('SELECT id FROM question WHERE id = ?')) {
                const row = questions.find(
                    item =>
                        item.id === Number(params[0]) &&
                        (Number(params[1]) === 1 ||
                            item.group_id === Number(params[2]))
                );

                callback(null, row ? [row] : []);
            } else if (
                query.startsWith('SELECT question.id') &&
                query.includes('FROM question')
            ) {
                callback(
                    null,
                    questions.filter(
                        item => item.group_id === Number(params[0])
                    )
                );
            } else if (query.includes('FROM answer')) {
                const requestedQuestion = questions.find(
                    item => item.id === Number(params[0])
                );

                callback(
                    null,
                    answers.filter(
                        item =>
                            item.question_id === Number(params[0]) &&
                            requestedQuestion &&
                            requestedQuestion.group_id === Number(params[2])
                    )
                );
            } else if (query === 'SELECT id, slug FROM topic WHERE id = ?') {
                callback(
                    null,
                    Number(params[0]) === 1
                        ? [{ id: 1, slug: 'climate-change' }]
                        : []
                );
            } else if (query.includes('INSERT INTO notifications')) {
                callback(null, { affectedRows: 1 });
            } else if (query.includes('INSERT INTO activity_logs')) {
                callback(null, { affectedRows: 1 });
            } else if (query.includes('INSERT INTO question')) {
                questionInsert = params;
                callback(null, { insertId: 83 });
            } else if (query.includes('INSERT INTO answer')) {
                answerInsert = params;
                callback(null, { insertId: 91 });
            } else if (
                query === 'UPDATE users SET token_version = token_version + 1 WHERE id = ?'
            ) {
                if (Number(params[0]) === user.id) {
                    user.token_version += 1;
                    callback(null, { affectedRows: 1 });
                } else {
                    callback(null, { affectedRows: 0 });
                }
            } else {
                callback(new Error(`Unexpected SQL query: ${sql}`));
            }
        }
    }
};

for (const path of [
    authenticatePath,
    authRoutePath,
    questionRoutePath,
    answerRoutePath
]) {
    delete require.cache[path];
}

const authRoutes = require('./auth');
const questionRoutes = require('./question');
const answerRoutes = require('./answer');

test(
    'approved users post questions and answers with their authenticated identity; logout revokes the token',
    async t => {
        user.password = await bcrypt.hash('correct-password', 4);
        user.token_version = 0;
        user.approval_status = 'APPROVED';
        questionInsert = null;
        answerInsert = null;

        const app = express();
        app.use(express.json());
        app.use('/api/auth', authRoutes);
        app.use('/api/questions', questionRoutes);
        app.use('/api/answers', answerRoutes);
        app.set('io', { in() { return { disconnectSockets() {} }; } });

        const server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');

        t.after(async () => {
            await new Promise((resolve, reject) =>
                server.close(error => error ? reject(error) : resolve())
            );

            for (const [path, original] of originalModules) {
                if (original) require.cache[path] = original;
                else delete require.cache[path];
            }
        });

        const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

        const unauthenticatedQuestion = await fetch(`${baseUrl}/questions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                description: 'No token',
                topic_id: 1
            })
        });

        assert.equal(unauthenticatedQuestion.status, 401);

        const login = await fetch(`${baseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: user.email,
                password: 'correct-password'
            })
        });

        assert.equal(login.status, 200);

        const session = await login.json();
        assert.equal(session.approvalStatus, 'APPROVED');

        const authorization = {
            Authorization: `Bearer ${session.token}`
        };

        const scopedQuestions = await fetch(`${baseUrl}/questions`, {
            headers: authorization
        });

        assert.equal(scopedQuestions.status, 200);
        assert.deepEqual(
            (await scopedQuestions.json()).map(item => item.id),
            [83]
        );

        const crossGroupQuestion = await fetch(
            `${baseUrl}/questions/84`,
            { headers: authorization }
        );

        assert.equal(crossGroupQuestion.status, 404);

        const crossGroupAnswers = await fetch(
            `${baseUrl}/answers/84`,
            { headers: authorization }
        );

        assert.equal(crossGroupAnswers.status, 200);
        assert.deepEqual(await crossGroupAnswers.json(), []);

        const ownGroupAnswers = await fetch(
            `${baseUrl}/answers/83`,
            { headers: authorization }
        );

        assert.deepEqual(
            (await ownGroupAnswers.json()).map(item => item.id),
            [91]
        );

        const questionResponse = await fetch(`${baseUrl}/questions`, {
            method: 'POST',
            headers: {
                ...authorization,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                title: 'A question',
                description: 'Question body',
                topic_id: 1,
                group_id: 2,
                user_id: 999
            })
        });

        assert.equal(questionResponse.status, 201);
        assert.equal(questionInsert[2], user.id);
        assert.equal(questionInsert[5], user.group_id);

        const answerResponse = await fetch(`${baseUrl}/answers`, {
            method: 'POST',
            headers: {
                ...authorization,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                content: 'An answer',
                question_id: 83,
                user_id: 999
            })
        });

        assert.equal(answerResponse.status, 201);
        assert.equal(answerInsert[2], user.id);

        const logout = await fetch(`${baseUrl}/auth/logout`, {
            method: 'POST',
            headers: authorization
        });

        assert.equal(logout.status, 200);
        assert.equal(user.token_version, 1);

        const revokedRequest = await fetch(`${baseUrl}/questions`, {
            method: 'POST',
            headers: {
                ...authorization,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                description: 'Old session',
                topic_id: 1
            })
        });

        assert.equal(revokedRequest.status, 401);

        user.token_version = 0;
        user.approval_status = 'PENDING';

        const pendingLogin = await fetch(`${baseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: user.email,
                password: 'correct-password'
            })
        });

        assert.equal(pendingLogin.status, 403);
        assert.deepEqual(await pendingLogin.json(), {
            error: 'Your account is awaiting administrator approval.'
        });

        user.approval_status = 'REJECTED';

        const rejectedLogin = await fetch(`${baseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: user.email,
                password: 'correct-password'
            })
        });

        assert.equal(rejectedLogin.status, 403);
        assert.deepEqual(await rejectedLogin.json(), {
            error: 'Your registration request has been rejected. Please contact the administrator.'
        });
    }
);
