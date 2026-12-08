const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { hashEmailCandidates } = require('./permanent-block');

test('email hashes retain the JWT-secret identifier as a legacy lookup', () => {
    const originalJwtSecret = process.env.JWT_SECRET;
    const originalBlockSecret = process.env.BLOCK_IDENTITY_SECRET;
    process.env.JWT_SECRET = 'legacy-jwt-key';
    process.env.BLOCK_IDENTITY_SECRET = 'dedicated-block-key';

    try {
        const hashes = hashEmailCandidates(' Person@Example.com ');
        const legacyHash = crypto.createHmac('sha256', 'legacy-jwt-key')
            .update('person@example.com')
            .digest('hex');

        assert.equal(hashes.length, 2);
        assert.equal(hashes[1], legacyHash);
    } finally {
        if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalJwtSecret;
        if (originalBlockSecret === undefined) delete process.env.BLOCK_IDENTITY_SECRET;
        else process.env.BLOCK_IDENTITY_SECRET = originalBlockSecret;
    }
});
