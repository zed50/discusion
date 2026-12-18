
const jwt = require('jsonwebtoken');
const db = require('../db');
const { hashEmailCandidates } = require('../permanent-block');

const SECRET_KEY = process.env.JWT_SECRET || 'your_secret_key';

module.exports = function authenticate(req, res, next) {
    const authorization = req.get('Authorization') || '';
    const token = authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : '';

    if (!token) {
        return res.status(401).json({
            error: 'Please log in to continue.'
        });
    }

    let payload;

    try {
        payload = jwt.verify(token, SECRET_KEY);
    } catch (error) {
        return res.status(401).json({
            error: 'Your session has expired. Please log in again.'
        });
    }

    const tokenVersion = payload.tokenVersion === undefined
        ? 0
        : Number(payload.tokenVersion);

    req.userId = Number(payload.id);

    if (
        !Number.isInteger(req.userId) || req.userId < 1 ||
        !Number.isInteger(tokenVersion) || tokenVersion < 0
    ) {
        return res.status(401).json({
            error: 'Your session is invalid. Please log in again.'
        });
    }

    db.query(
        `SELECT users.id, users.email, users.role, users.approval_status,
                users.token_version, users.group_id,
                groups.is_available AS group_available
         FROM users
         LEFT JOIN \`groups\` ON \`groups\`.id = users.group_id
         WHERE users.id = ?`,
        [req.userId],
        (error, results) => {
            if (error) {
                return res.status(500).json({
                    error: 'Unable to verify your account.'
                });
            }

            if (!results.length) {
                return res.status(401).json({
                    error: 'Your account no longer exists.'
                });
            }

            const user = results[0];

            if (tokenVersion !== Number(user.token_version || 0)) {
                return res.status(401).json({
                    error: 'Your session has been revoked. Please sign in again.'
                });
            }

            req.user = {
                id: Number(user.id),
                email: user.email,
                role: user.role || 'USER',
                approvalStatus: user.approval_status || 'APPROVED',
                tokenVersion: Number(user.token_version || 0),
                groupId: user.group_id === null
                    ? null
                    : Number(user.group_id)
            };

            req.userRole = req.user.role;
            req.approvalStatus = req.user.approvalStatus;
            req.userGroupId = req.user.groupId;

            if (
                req.userRole !== 'USER' &&
                req.approvalStatus === 'SUSPENDED'
            ) {
                return res.status(401).json({
                    error: 'This account has been suspended. Please sign in again.'
                });
            }

            if (
                req.userRole === 'USER' &&
                req.approvalStatus !== 'APPROVED'
            ) {
                return res.status(401).json({
                    error: 'Your account is not approved for platform access.'
                });
            }

            if (
                req.userRole !== 'SUPER_ADMIN' &&
                (
                    !Number.isInteger(req.userGroupId) ||
                    req.userGroupId < 1 ||
                    Number(user.group_available) !== 1
                )
            ) {
                return res.status(403).json({
                    error: 'Your account needs a group assignment before platform access.'
                });
            }

            if (!user.email) {
                return res.status(401).json({
                    error: 'Your account identity could not be verified.'
                });
            }

            const identityHashes = hashEmailCandidates(user.email);

            db.query(
                `SELECT id FROM permanent_user_blocks
                 WHERE identity_hash IN (${identityHashes.map(() => '?').join(', ')})
                 LIMIT 1`,
                identityHashes,
                (blockError, blocks) => {
                    if (blockError) {
                        return res.status(500).json({
                            error: 'Unable to verify your account restrictions.'
                        });
                    }

                    if (blocks.length) {
                        return res.status(403).json({
                            error: 'This account has been permanently restricted from accessing the platform.'
                        });
                    }

                    return next();
                }
            );
        }
    );
};
