-- Back up the database before applying this migration.
-- Existing accounts and discussions remain unassigned (group_id NULL) until a
-- Super Admin reviews and assigns them. Do not infer legacy group membership.
-- Compatible with MySQL 8 and MariaDB 10.4+.

CREATE TABLE IF NOT EXISTS activity_logs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id INT NULL,
    target_user_id INT NULL,
    group_id INT NULL,
    actor_role VARCHAR(20) NULL,
    target_resource_type VARCHAR(32) NULL,
    target_resource_id BIGINT NULL,
    action VARCHAR(100) NOT NULL,
    description VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_activity_created_at (created_at),
    INDEX idx_activity_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS permanent_user_blocks (
    id BIGINT NOT NULL AUTO_INCREMENT,
    blocked_user_id INT NOT NULL,
    identity_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    blocked_by INT NOT NULL,
    blocked_by_role VARCHAR(20) NOT NULL,
    group_id INT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PERMANENTLY_BLOCKED',
    blocked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_permanent_user_block_identity_hash (identity_hash),
    INDEX idx_permanent_user_blocked_user_id (blocked_user_id),
    INDEX idx_permanent_user_blocked_by (blocked_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `groups` (
    id INT NOT NULL AUTO_INCREMENT,
    name VARCHAR(32) NOT NULL,
    is_available TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_groups_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP PROCEDURE IF EXISTS ensure_discussion_column;
DELIMITER //
CREATE PROCEDURE ensure_discussion_column(
    IN target_table VARCHAR(64),
    IN target_column VARCHAR(64),
    IN column_definition VARCHAR(255)
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = target_table
          AND column_name = target_column
    ) THEN
        SET @column_migration = CONCAT(
            'ALTER TABLE `', REPLACE(target_table, '`', '``'),
            '` ADD COLUMN `', REPLACE(target_column, '`', '``'),
            '` ', column_definition
        );
        PREPARE column_statement FROM @column_migration;
        EXECUTE column_statement;
        DEALLOCATE PREPARE column_statement;
    END IF;
END//
DELIMITER ;

CALL ensure_discussion_column('groups', 'is_available', 'TINYINT(1) NOT NULL DEFAULT 0');

INSERT INTO `groups` (name, is_available) VALUES
    ('Group 1', 1), ('Group 2', 1), ('Group 3', 1), ('Group 4', 1), ('Group 5', 1),
    ('Group 6', 1), ('Group 7', 1), ('Group 8', 1), ('Group 9', 1), ('Group 10', 1),
    ('Group 11', 1), ('Group 12', 1), ('Group 13', 1), ('Group 14', 1), ('Group 15', 1),
    ('Group 16', 1), ('Group 17', 1), ('Group 18', 1), ('Group 19', 1), ('Group 20', 1)
ON DUPLICATE KEY UPDATE is_available = 1;

UPDATE `groups` SET is_available = 0
WHERE name NOT IN (
    'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5',
    'Group 6', 'Group 7', 'Group 8', 'Group 9', 'Group 10',
    'Group 11', 'Group 12', 'Group 13', 'Group 14', 'Group 15',
    'Group 16', 'Group 17', 'Group 18', 'Group 19', 'Group 20'
);

CALL ensure_discussion_column('users', 'first_name', 'VARCHAR(50) NULL');
CALL ensure_discussion_column('users', 'last_name', 'VARCHAR(50) NULL');
CALL ensure_discussion_column('users', 'group_id', 'INT NULL');
CALL ensure_discussion_column('question', 'group_id', 'INT NULL');
CALL ensure_discussion_column('activity_logs', 'group_id', 'INT NULL');
CALL ensure_discussion_column('activity_logs', 'actor_role', 'VARCHAR(20) NULL');
CALL ensure_discussion_column('activity_logs', 'target_resource_type', 'VARCHAR(32) NULL');
CALL ensure_discussion_column('activity_logs', 'target_resource_id', 'BIGINT NULL');
CALL ensure_discussion_column('permanent_user_blocks', 'group_id', 'INT NULL');
DROP PROCEDURE ensure_discussion_column;

DROP PROCEDURE IF EXISTS add_discussion_answer_indexes;
DELIMITER //
CREATE PROCEDURE add_discussion_answer_indexes()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'answer'
          AND index_name = 'idx_answer_question_id'
    ) THEN
        ALTER TABLE answer ADD INDEX idx_answer_question_id (question_id);
    END IF;
END//
DELIMITER ;
CALL add_discussion_answer_indexes();
DROP PROCEDURE add_discussion_answer_indexes;

CREATE TABLE IF NOT EXISTS discussion_comments (
    id BIGINT NOT NULL AUTO_INCREMENT,
    question_id INT NOT NULL,
    answer_id INT NULL,
    user_id INT NULL,
    content VARCHAR(2000) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_discussion_comments_question (question_id, created_at),
    INDEX idx_discussion_comments_answer (answer_id, created_at),
    CONSTRAINT fk_discussion_comments_question
        FOREIGN KEY (question_id) REFERENCES question (id) ON DELETE CASCADE,
    CONSTRAINT fk_discussion_comments_answer
        FOREIGN KEY (answer_id) REFERENCES answer (id) ON DELETE CASCADE,
    CONSTRAINT fk_discussion_comments_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    recipient_id INT NOT NULL,
    group_id INT NOT NULL,
    type VARCHAR(40) NOT NULL,
    message VARCHAR(500) NOT NULL,
    question_id INT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_notifications_recipient_group (recipient_id, group_id, is_read, created_at),
    CONSTRAINT fk_notifications_recipient
        FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_group
        FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE,
    CONSTRAINT fk_notifications_question
        FOREIGN KEY (question_id) REFERENCES question (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP PROCEDURE IF EXISTS ensure_notification_sender;
DELIMITER //
CREATE PROCEDURE ensure_notification_sender()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND table_name = 'notifications'
          AND column_name = 'sender_id'
    ) THEN
        ALTER TABLE notifications
            ADD COLUMN sender_id INT NULL,
            ADD INDEX idx_notifications_sender_recipient (sender_id, recipient_id, is_read);
    END IF;
END//
DELIMITER ;
CALL ensure_notification_sender();
DROP PROCEDURE ensure_notification_sender;

DROP PROCEDURE IF EXISTS add_discussion_group_indexes;
DELIMITER //
CREATE PROCEDURE add_discussion_group_indexes()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'users'
          AND index_name = 'idx_users_group_status'
    ) THEN
        ALTER TABLE users ADD INDEX idx_users_group_status (group_id, role, approval_status);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'question'
          AND index_name = 'idx_question_group_created'
    ) THEN
        ALTER TABLE question ADD INDEX idx_question_group_created (group_id, created_at);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'activity_logs'
          AND index_name = 'idx_activity_group_created'
    ) THEN
        ALTER TABLE activity_logs ADD INDEX idx_activity_group_created (group_id, created_at);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'permanent_user_blocks'
          AND index_name = 'idx_permanent_user_blocks_group'
    ) THEN
        ALTER TABLE permanent_user_blocks ADD INDEX idx_permanent_user_blocks_group (group_id);
    END IF;
END//
DELIMITER ;
CALL add_discussion_group_indexes();
DROP PROCEDURE add_discussion_group_indexes;

DROP PROCEDURE IF EXISTS add_discussion_group_constraints;
DELIMITER //
CREATE PROCEDURE add_discussion_group_constraints()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = DATABASE() AND table_name = 'users'
          AND constraint_name = 'fk_users_group'
    ) THEN
        ALTER TABLE users ADD CONSTRAINT fk_users_group
            FOREIGN KEY (group_id) REFERENCES `groups` (id)
            ON UPDATE RESTRICT ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = DATABASE() AND table_name = 'question'
          AND constraint_name = 'fk_question_group'
    ) THEN
        ALTER TABLE question ADD CONSTRAINT fk_question_group
            FOREIGN KEY (group_id) REFERENCES `groups` (id)
            ON UPDATE RESTRICT ON DELETE RESTRICT;
    END IF;
END//
DELIMITER ;
CALL add_discussion_group_constraints();
DROP PROCEDURE add_discussion_group_constraints;

-- Fill names only when the legacy full_name is available; preserve the
-- original full_name and username columns for historical compatibility.
UPDATE users
SET first_name = TRIM(SUBSTRING_INDEX(full_name, ' ', 1)),
    last_name = NULLIF(TRIM(SUBSTRING(full_name, LENGTH(SUBSTRING_INDEX(full_name, ' ', 1)) + 1)), '')
WHERE full_name IS NOT NULL
  AND TRIM(full_name) <> ''
  AND first_name IS NULL;

-- Intentionally do not assign legacy users or questions to any group here.
-- Assign verified users through the Super Admin Group Management workflow;
-- their owned questions can then be assigned explicitly by that operation.
