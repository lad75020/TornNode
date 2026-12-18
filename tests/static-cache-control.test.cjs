const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('static cache headers use the Fastify Reply API', () => {
    const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.cjs'), 'utf8');

    assert.match(
        serverSource,
        /setHeaders:\s*\(reply\)\s*=>\s*\{\s*reply\.header\('Cache-Control', 'public, max-age=31536000'\);\s*\}/
    );
});
