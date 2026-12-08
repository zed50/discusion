const mysql = require('mysql2');
const bcrypt = require('bcrypt');

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'mysql',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '',
    database: process.env.DB_NAME || 'discussion_platform',
    port: Number(process.env.DB_PORT) || 3306,
    waitForConnections: true,
    connectionLimit: 15,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000
});

// Run idempotent schema initialization
pool.getConnection((err, connection) => {
    if (err) {
        console.error('Database connection failed:', err.message);
        return;
    }
    console.log('Connected to MySQL database pool!');

    // 1. Create chat_messages table if not exists
    const createChatTable = `
        CREATE TABLE IF NOT EXISTS chat_messages (
            id BIGINT NOT NULL AUTO_INCREMENT,
            sender_id INT NOT NULL,
            recipient_id INT NOT NULL,
            content VARCHAR(4000) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            is_read TINYINT(1) NOT NULL DEFAULT 0,
            read_at TIMESTAMP NULL DEFAULT NULL,
            PRIMARY KEY (id),
            INDEX idx_chat_sender_recipient_id (sender_id, recipient_id, id),
            INDEX idx_chat_recipient_sender_id (recipient_id, sender_id, id),
            INDEX idx_chat_unread (recipient_id, is_read)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    connection.query(createChatTable, (tblErr) => {
        if (tblErr) {
            console.error('Notice on chat_messages table check:', tblErr.message);
        }

        // 2. Add columns to users table safely
        const userColumns = [
            { name: 'full_name', spec: 'VARCHAR(100) NULL' },
            { name: 'bio', spec: 'VARCHAR(300) NULL' },
            { name: 'avatar_url', spec: 'VARCHAR(255) NULL' },
            { name: 'created_at', spec: 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP' },
            { name: 'role', spec: "VARCHAR(20) NOT NULL DEFAULT 'USER'" },
            { name: 'approval_status', spec: "VARCHAR(20) NOT NULL DEFAULT 'APPROVED'" },
            { name: 'updated_at', spec: 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP' },
            { name: 'approved_by', spec: 'INT NULL' },
            { name: 'approved_at', spec: 'TIMESTAMP NULL DEFAULT NULL' },
            { name: 'token_version', spec: 'INT NOT NULL DEFAULT 0' },
            { name: 'preferred_language', spec: "VARCHAR(2) NOT NULL DEFAULT 'en'" }
        ];

        userColumns.forEach(({ name, spec }) => {
            connection.query(`ALTER TABLE users ADD COLUMN ${name} ${spec}`, (colErr) => {
                // Ignore 1060 (duplicate column)
            });
        });

        // 3. Add columns to chat_messages table safely
        const chatColumns = [
            { name: 'is_read', spec: 'TINYINT(1) NOT NULL DEFAULT 0' },
            { name: 'read_at', spec: 'TIMESTAMP NULL DEFAULT NULL' }
        ];

        chatColumns.forEach(({ name, spec }) => {
            connection.query(`ALTER TABLE chat_messages ADD COLUMN ${name} ${spec}`, (colErr) => {
                // Ignore 1060 (duplicate column)
            });
        });

        connection.query(`
            CREATE TABLE IF NOT EXISTS activity_logs (
                id BIGINT NOT NULL AUTO_INCREMENT,
                user_id INT NULL,
                target_user_id INT NULL,
                action VARCHAR(100) NOT NULL,
                description VARCHAR(500) NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                INDEX idx_activity_created_at (created_at),
                INDEX idx_activity_user_id (user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `, (activityErr) => {
            if (activityErr) console.error('Notice on activity_logs table check:', activityErr.message);
        });

        connection.query(`
            CREATE TABLE IF NOT EXISTS permanent_user_blocks (
                id BIGINT NOT NULL AUTO_INCREMENT,
                blocked_user_id INT NOT NULL,
                identity_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                blocked_by INT NOT NULL,
                blocked_by_role VARCHAR(20) NOT NULL,
                status VARCHAR(32) NOT NULL DEFAULT 'PERMANENTLY_BLOCKED',
                blocked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_permanent_user_block_identity_hash (identity_hash),
                INDEX idx_permanent_user_blocked_user_id (blocked_user_id),
                INDEX idx_permanent_user_blocked_by (blocked_by)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `, (blockErr) => {
            if (blockErr) console.error('Notice on permanent_user_blocks table check:', blockErr.message);
        });

        connection.query(
            "UPDATE users SET role = 'USER' WHERE role IS NULL OR role = ''",
            () => {}
        );
        connection.query(
            "UPDATE users SET approval_status = 'APPROVED' WHERE approval_status IS NULL OR approval_status = ''",
            () => {}
        );

        const bootstrapEmail = process.env.SUPER_ADMIN_EMAIL;
        const bootstrapPassword = process.env.SUPER_ADMIN_PASSWORD;
        if (bootstrapEmail) {
            const normalizedEmail = bootstrapEmail.trim().toLowerCase();
            connection.query(
                'SELECT id, role FROM users WHERE email = ?',
                [normalizedEmail],
                async (superErr, superUsers) => {
                    if (superErr) {
                        console.error('Failed to check Super Admin account:', superErr.message);
                        return;
                    }
                    if (superUsers.length) {
                        const account = superUsers[0];
                        let sql = "UPDATE users SET role = 'SUPER_ADMIN', approval_status = 'APPROVED' WHERE id = ?";
                        let params = [account.id];
                        if (account.role !== 'SUPER_ADMIN' && bootstrapPassword) {
                            try {
                                const hash = await bcrypt.hash(bootstrapPassword, 12);
                                sql = "UPDATE users SET role = 'SUPER_ADMIN', approval_status = 'APPROVED', password = ? WHERE id = ?";
                                params = [hash, account.id];
                            } catch (bootstrapError) {
                                console.error('Failed to hash Super Admin password:', bootstrapError.message);
                                return;
                            }
                        }
                        connection.query(
                            sql,
                            params,
                            (promoteError) => {
                                if (promoteError) {
                                    console.error('Failed to promote Super Admin account:', promoteError.message);
                                }
                            }
                        );
                        return;
                    }
                    if (!bootstrapPassword) {
                        console.error('SUPER_ADMIN_PASSWORD is required to create a new Super Admin account.');
                        return;
                    }
                    try {
                        const hash = await bcrypt.hash(bootstrapPassword, 12);
                        connection.query(
                            `INSERT INTO users (username, full_name, email, password, role, approval_status)
                             VALUES (?, ?, ?, ?, 'SUPER_ADMIN', 'APPROVED')`,
                            [
                                'superadmin',
                                'Super Administrator',
                                normalizedEmail,
                                hash
                            ],
                            (createError) => {
                                if (createError) {
                                    console.error('Failed to create Super Admin account:', createError.message);
                                }
                            }
                        );
                    } catch (bootstrapError) {
                        console.error('Failed to bootstrap Super Admin:', bootstrapError.message);
                    }
                }
            );
        }

        connection.release();
    });
});

module.exports = pool;