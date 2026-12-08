const crypto = require('crypto');

const identitySecrets = () => Array.from(new Set([
    process.env.BLOCK_IDENTITY_SECRET,
    process.env.JWT_SECRET || 'your_secret_key'
].filter(Boolean)));

function hashEmailWithSecret(email, secret) {
    return crypto.createHmac('sha256', secret)
        .update(String(email).trim().toLowerCase())
        .digest('hex');
}

function hashEmail(email) {
    return hashEmailWithSecret(email, identitySecrets()[0]);
}

function hashEmailCandidates(email) {
    return identitySecrets().map((secret) => hashEmailWithSecret(email, secret));
}

function emailLockName(emailHash) {
    return `permanent-block:${emailHash.slice(0, 47)}`;
}

module.exports = { hashEmail, hashEmailCandidates, emailLockName };
