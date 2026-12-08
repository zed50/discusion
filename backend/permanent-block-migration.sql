USE discussion_platform;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
