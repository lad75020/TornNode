'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  enforceCsrfOrigin,
  getConfiguredOrigins,
  isAllowedOrigin
} = require('./originPolicy.cjs');

test('allows same-host and explicitly configured origins', () => {
  const configured = getConfiguredOrigins({
    CORS_ALLOWED_ORIGINS: 'https://admin.example.com, https://app.example.com'
  });
  const request = { headers: { host: 'app.example.com' } };

  assert.equal(isAllowedOrigin('https://app.example.com', request, configured), true);
  assert.equal(isAllowedOrigin('https://admin.example.com', request, configured), true);
  assert.equal(isAllowedOrigin('https://evil.example', request, configured), false);
});

test('rejects cross-site unsafe requests', () => {
  const request = {
    method: 'POST',
    headers: { host: 'app.example.com', origin: 'https://evil.example' }
  };
  let response;
  const reply = {
    code(statusCode) {
      response = { statusCode };
      return this;
    },
    send(body) {
      response.body = body;
    }
  };
  let continued = false;

  enforceCsrfOrigin(request, reply, () => { continued = true; }, new Set());

  assert.equal(continued, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.message, 'Cross-site request rejected');
});

test('allows same-origin unsafe requests and safe cross-origin reads', () => {
  const reply = { code() { throw new Error('unexpected rejection'); } };
  let continued = 0;
  const done = () => { continued += 1; };

  enforceCsrfOrigin({ method: 'POST', headers: { host: 'app.example.com', origin: 'https://app.example.com' } }, reply, done, new Set());
  enforceCsrfOrigin({ method: 'GET', headers: { host: 'app.example.com', origin: 'https://evil.example' } }, reply, done, new Set());

  assert.equal(continued, 2);
});
