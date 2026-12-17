
const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const db = require('./db');
const authenticate = require('./middleware/authenticate');

// Require a secure JWT secret in production
const SECRET_KEY = process.env.JWT_SECRET;

if (!SECRET_KEY) {
    console.error('ERROR: JWT_SECRET environment variable is required.');
    process.exit(1);
}

// Load .env only if DB_HOST is not already provided
if (!process.env.DB_HOST && typeof process.loadEnvFile === 'function') {
    try {
        process.loadEnvFile();
    } catch (error) {
        // .env file is optional
    }
}

// Import backend routes
const authRoutes = require('./routes/auth');
const questionRoutes = require('./routes/question');
const answerRoutes = require('./routes/answer');
const topicRoutes = require('./routes/topic');
const chatRoutes = require('./routes/chat');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');
const groupRoutes = require('./routes/groups');
const commentRoutes = require('./routes/comment');
const notificationRoutes = require('./routes/notification');

const app = express();
const server = http.createServer(app);

// Socket.IO configuration
const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL || '*',
        methods: ['GET', 'POST']
    }
});

// Make Socket.IO available to Express routes
app.set('io', io);

// Socket.IO authentication middleware
io.use((socket, next) => {
    const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token;

    if (!token) {
        return next(new Error('Authentication token required'));
    }

    try {
        const payload = jwt.verify(token, SECRET_KEY);

        socket.userId = Number(payload.id);

        if (!Number.isInteger(socket.userId) || socket.userId < 1) {
            return next(new Error('Invalid user identity'));
        }

        db.query(
            `SELECT users.id, users.role, users.approval_status,
                    users.token_version, users.group_id,
                    groups.is_available AS group_available
             FROM users
             LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
             WHERE users.id = ?`,
            [socket.userId],
            (error, users) => {
                if (error) {
                    return next(new Error('Unable to verify account access'));
                }

                if (!users.length) {
                    return next(new Error('Account access has been revoked'));
                }

                const user = users[0];
                const status = user.approval_status || 'APPROVED';

                if (
                    Number(payload.tokenVersion || 0) !==
                    Number(user.token_version || 0)
                ) {
                    return next(new Error('Account session has been revoked'));
                }

                if (
                    status !== 'APPROVED' ||
                    (
                        user.role !== 'SUPER_ADMIN' &&
                        (
                            !Number.isInteger(Number(user.group_id)) ||
                            Number(user.group_id) < 1 ||
                            Number(user.group_available) !== 1
                        )
                    )
                ) {
                    return next(new Error('Account access has been revoked'));
                }

                socket.userRole = user.role;
                socket.groupId =
                    user.group_id === null ? null : Number(user.group_id);

                return next();
            }
        );
    } catch (error) {
        return next(new Error('Authentication failed or token expired'));
    }
});

// Socket.IO connection handling
io.on('connection', (socket) => {
    const userRoom = 'user_' + socket.userId;

    socket.join(userRoom);

    if (socket.groupId !== null) {
        socket.join('group_' + socket.groupId);
    }

    console.log('[Socket] User ' + socket.userId + ' joined room ' + userRoom);

    socket.on('disconnect', () => {
        console.log('[Socket] User ' + socket.userId + ' disconnected');
    });
});

// Express middleware
app.use(cors());
app.use(express.json());

// Uploaded media files
app.use(
    '/uploads',
    authenticate,
    express.static(path.join(__dirname, 'uploads'))
);

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/answers', answerRoutes);
app.use('/api/topics', topicRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/notifications', notificationRoutes);

// Health check endpoint
app.get('/', (req, res) => {
    res.json({
        message: 'Discussion Platform API is running',
        status: 'OK'
    });
});

// Centralized error handling
app.use((err, req, res, next) => {
    console.error('Unhandled Server Error:', err);

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        error: err.message || 'Internal Server Error'
    });
});

// Start server
const PORT = process.env.PORT || 5000;

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server with Socket.IO running on port ${PORT}`);
});
