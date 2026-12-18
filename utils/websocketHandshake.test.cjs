'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWebSocketVerifier } = require('./websocketHandshake.cjs');

function runVerifier({ url = '/ws', origin = 'https://app.example.com', tokenResult = null } = {}) {
  const jwt = {
    verify(_token, _secret, callback) {
      if (tokenResult instanceof Error) callback(tokenResult);
      else callback(null, tokenResult);
    }
  };
  const verify = createWebSocketVerifier({ jwt, jwtSecret: 'test', configuredOrigins: new Set() });
  const req = { url, headers: { host: 'app.example.com', origin } };
  let result;
  verify({ req, origin }, (...args) => { result = args; });
  return { req, result };
}

test('rejects cross-origin websocket handshakes', () => {
  const { result } = runVerifier({ url: '/ws?token=valid', origin: 'https://evil.example', tokenResult: { userID: 1 } });
  assert.deepEqual(result, [false, 403, 'Forbidden']);
});

test('rejects missing and invalid JWTs on protected websocket paths', () => {
  assert.deepEqual(runVerifier().result, [false, 401, 'Unauthorized']);
  assert.deepEqual(runVerifier({ url: '/ws?token=bad', tokenResult: new Error('bad token') }).result, [false, 401, 'Unauthorized']);
});

test('accepts a valid JWT on the protected websocket path', () => {
  const { req, result } = runVerifier({ url: '/ws?token=valid', tokenResult: { userID: 42 } });
  assert.deepEqual(result, [true]);
  assert.deepEqual(req.user, { userID: 42 });
});

test('keeps the bazaar websocket anonymous and read-only capable', () => {
  const { req, result } = runVerifier({ url: '/wsb?token=public', tokenResult: new Error('not a JWT') });
  assert.deepEqual(result, [true]);
  assert.equal(req.user, null);
  assert.equal(req.authError, 'Invalid JWT');
});
