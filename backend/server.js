

const path = require('path');

require('dotenv').config({
    path: path.join(__dirname, '.env')
});

// Import required packages.
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

// Import database and authentication modules.
const db = require('./db');
const authenticate = require('./middleware/authenticate');

// Validate the JWT secret.
const SECRET_KEY = process.env.JWT_SECRET;

if (!SECRET_KEY || !SECRET_KEY.trim()) {
    console.error('ERROR: JWT_SECRET environment variable is required.');
    process.exit(1);
}

// Import application routes.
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

// Initialize Express and the HTTP server.
const app = express();
const server = http.createServer(app);

// Configure Socket.IO for real-time communication.
const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL || '*',
        methods: ['GET', 'POST']
    }
});

// Make Socket.IO accessible inside application routes.
app.set('io', io);

// Authenticate incoming Socket.IO connections.
io.use((socket, next) => {
    const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token;

    if (!token) {
        return next(new Error('Authentication token required'));
    }

    try {
        // Verify the user's JWT token.
        const payload = jwt.verify(token, SECRET_KEY);

        socket.userId = Number(payload.id);

        if (
            !Number.isInteger(socket.userId) ||
            socket.userId < 1
        ) {
            return next(new Error('Invalid user identity'));
        }

        // Retrieve the user's current account and group information.
        const sql = [
            'SELECT u.id, u.role, u.approval_status,',
            'u.token_version, u.group_id,',
            'g.is_available AS group_available',
            'FROM users AS u',
            'LEFT JOIN groups AS g ON g.id = u.group_id',
            'WHERE u.id = ?'
        ].join(' ');

        db.query(sql, [socket.userId], (error, users) => {
            if (error) {
                console.error('[Socket] Database error:', error);
                return next(new Error('Unable to verify account access'));
            }

            if (!users || users.length === 0) {
                return next(new Error('Account access has been revoked'));
            }

            const user = users[0];
            const status = user.approval_status || 'APPROVED';

            // Check whether the user's session has been revoked.
            if (
                Number(payload.tokenVersion || 0) !==
                Number(user.token_version || 0)
            ) {
                return next(new Error('Account session has been revoked'));
            }

            // Verify account approval and group availability.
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

            // Store authenticated user information on the socket.
            socket.userRole = user.role;

            socket.groupId =
                user.group_id === null
                    ? null
                    : Number(user.group_id);

            return next();
        });

    } catch (error) {
        return next(new Error('Authentication failed or token expired'));
    }
});

// Handle authenticated Socket.IO connections.
io.on('connection', (socket) => {
    // Join the user's private room.
    const userRoom = 'user_' + socket.userId;

    socket.join(userRoom);

    // Join the user's group room when group membership exists.
    if (socket.groupId !== null) {
        socket.join('group_' + socket.groupId);
    }

    console.log(
        '[Socket] User ' + socket.userId +
        ' joined room ' + userRoom
    );

    // Handle socket disconnection.
    socket.on('disconnect', () => {
        console.log(
            '[Socket] User ' + socket.userId + ' disconnected'
        );
    });
});

// Configure Express middleware.
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded media files through authenticated requests.
app.use(
    '/uploads',
    authenticate,
    express.static(path.join(__dirname, 'uploads'))
);

// Register application API routes.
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

// Provide a health check endpoint.
app.get('/', (req, res) => {
    res.status(200).json({
        message: 'Discussion Platform API is running',
        status: 'OK'
    });
});

// Handle requests to unknown endpoints.
app.use((req, res) => {
    res.status(404).json({
        error: 'API endpoint not found',
        path: req.originalUrl
    });
});

// Handle application errors.
app.use((err, req, res, next) => {
    console.error('[Server Error]:', err);

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        error: err.message || 'Internal Server Error'
    });
});

// Configure the server port.
const PORT = process.env.PORT || 5000;

// Start the backend server.
server.listen(PORT, '0.0.0.0', () => {
    console.log('Discussion Platform Backend is running.');
    console.log('Server port:', PORT);
    console.log('Socket.IO: Enabled');
    console.log('Environment variables: Loaded');
    console.log('JWT authentication: Configured');
});
