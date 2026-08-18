'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { authorizeSocket } = require('../routes/wsHandler.cjs');
process.env.TORN_API_KEY = '';
const wsBazaarPrice = require('../ws/wsBazaarPrice.cjs');
const {
  claimPublicConnection,
  releasePublicConnection,
  publicClientKey,
  allowPublicMessage,
  hasPublicSubscriptionCapacity,
  PUBLIC_CONNECTION_LIMIT_PER_IP,
  PUBLIC_MESSAGE_LIMIT,
  MAX_PUBLIC_SUBSCRIPTIONS,
} = wsBazaarPrice;

function socket() {
  const frames = [];
  let closed;
  return {
    frames,
    get closed() { return closed; },
    send(frame) { frames.push(frame); },
    close(...args) { closed = args; },
  };
}

test('anonymous authorization is opt-in and does not consult private session state', async () => {
  const ws = socket();
  let validated = false;
  const ok = await authorizeSocket({
    authSessions: {
      async validateAndRenew() { validated = true; throw new Error('should not be called'); },
    },
  }, ws, { url: '/wsb' }, { allowAnonymous: true });
  assert.equal(ok, true);
  assert.equal(validated, false);
  assert.deepEqual(ws.frames, []);
  assert.equal(ws.closed, undefined);
});

test('public WebSocket route rate limit uses the public client key helper', async () => {
  let route;
  await wsBazaarPrice({
    log: { info() {}, warn() {} },
    redis: null,
    websocketServer: {},
    get(path, options) { route = { path, options }; },
  });

  assert.equal(route.path, '/wsb');
  assert.equal(route.options.config.rateLimit.max, 30);
  assert.equal(route.options.config.rateLimit.timeWindow, '1 minute');
  assert.equal(route.options.config.rateLimit.keyGenerator, publicClientKey);
});

test('public socket resource guards bound connections, messages, and subscriptions', () => {
  const address = 'bazaar-resource-test';
  const keys = [];
  for (let index = 0; index < PUBLIC_CONNECTION_LIMIT_PER_IP; index += 1) {
    const key = claimPublicConnection({ ip: address });
    assert.equal(key, address);
    keys.push(key);
  }
  assert.equal(claimPublicConnection({ ip: address }), null);
  keys.forEach(releasePublicConnection);

  const ws = {
    frames: [],
    send(frame) { this.frames.push(frame); },
    close(...args) { this.closed = args; },
  };
  for (let index = 0; index < PUBLIC_MESSAGE_LIMIT; index += 1) {
    assert.equal(allowPublicMessage(ws), true);
  }
  assert.equal(allowPublicMessage(ws), false);
  assert.deepEqual(ws.closed, [4429, 'rate limit exceeded']);
  assert.equal(ws.frames.length, 1);

  const full = { bazaarSubscriptions: new Set(Array.from(
    { length: MAX_PUBLIC_SUBSCRIPTIONS },
    (_, index) => index + 1,
  )) };
  assert.equal(hasPublicSubscriptionCapacity(full, 1), true);
  assert.equal(hasPublicSubscriptionCapacity(full, MAX_PUBLIC_SUBSCRIPTIONS + 1), false);
});

test('public connection guards isolate clients forwarded through the same proxy', () => {
  const proxiedAddress = '10.0.0.7';
  const firstClient = {
    ip: proxiedAddress,
    headers: { 'cf-connecting-ip': '203.0.113.10' },
  };
  const secondClient = {
    ip: proxiedAddress,
    headers: { 'cf-connecting-ip': '203.0.113.11' },
  };
  const firstKeys = [];

  try {
    assert.equal(publicClientKey({
      ip: proxiedAddress,
      headers: {
        'cf-connecting-ip': '203.0.113.10',
        'x-real-ip': '203.0.113.20',
        'x-forwarded-for': '203.0.113.30, 10.0.0.7',
      },
    }), '203.0.113.10');
    assert.equal(publicClientKey({
      ip: proxiedAddress,
      headers: {
        'x-real-ip': '203.0.113.20',
        'x-forwarded-for': '203.0.113.30, 10.0.0.7',
      },
    }), '203.0.113.20');
    assert.equal(publicClientKey({
      ip: proxiedAddress,
      headers: { 'x-forwarded-for': '203.0.113.30, 10.0.0.7' },
    }), '203.0.113.30');

    for (let index = 0; index < PUBLIC_CONNECTION_LIMIT_PER_IP; index += 1) {
      const key = claimPublicConnection(firstClient);
      assert.equal(key, '203.0.113.10');
      firstKeys.push(key);
    }
    assert.equal(claimPublicConnection(firstClient), null);
    assert.equal(claimPublicConnection(secondClient), '203.0.113.11');
  } finally {
    firstKeys.forEach(releasePublicConnection);
    releasePublicConnection('203.0.113.11');
  }
});

test('public connection guards ignore invalid forwarded addresses and fall back safely', () => {
  const invalidForwardedHeaders = {
    'cf-connecting-ip': 'not-an-ip',
    'x-real-ip': 'also-not-an-ip',
    'x-forwarded-for': 'unknown, 203.0.113.25',
  };
  const requestIpKey = claimPublicConnection({
    ip: '198.51.100.30',
    socket: { remoteAddress: '10.0.0.8' },
    headers: invalidForwardedHeaders,
  });
  const socketKey = claimPublicConnection({
    socket: { remoteAddress: '198.51.100.31' },
    headers: invalidForwardedHeaders,
  });

  try {
    assert.equal(requestIpKey, '198.51.100.30');
    assert.equal(socketKey, '198.51.100.31');
  } finally {
    releasePublicConnection(requestIpKey);
    releasePublicConnection(socketKey);
  }
});

test('private authorization still rejects an unauthenticated request', async () => {
  const ws = socket();
  const ok = await authorizeSocket({
    authSessions: { async validateAndRenew() { return { ok: false }; } },
  }, ws, { url: '/ws' });
  assert.equal(ok, false);
  assert.deepEqual(ws.closed, [4401, 'unauthenticated']);
  assert.deepEqual(ws.frames, ['{"type":"auth","ok":false,"error":"unauthenticated"}']);
});
