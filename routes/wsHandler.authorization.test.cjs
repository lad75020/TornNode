const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const registerWsHandler = require('./wsHandler.cjs');
const { resetCommandLimits } = require('../utils/wsCommandGuard.cjs');

test.beforeEach(resetCommandLimits);

function createFastify() {
  const routes = new Map();
  const fastify = {
    log: {
      debug() {},
      error() {},
      info() {},
      warn() {}
    },
    get(path, options, handler) {
      routes.set(path, typeof options === 'function' ? options : handler);
    },
    register(plugin) {
      return plugin(this);
    }
  };

  registerWsHandler(fastify, false);
  return { fastify, routes };
}

function createSocket() {
  const socket = new EventEmitter();
  socket.readyState = 1;
  socket.sent = [];
  socket.ping = () => {};
  socket.send = (payload) => socket.sent.push(JSON.parse(payload));
  socket.terminate = () => {};
  socket.close = (code, reason) => { socket.closed = { code, reason }; };
  return socket;
}

test('rejects unauthenticated updatePrice commands before they can mutate global item data', async (t) => {
  const { routes } = createFastify();
  const socket = createSocket();
  const request = { session: {} };

  t.after(() => socket.emit('close', 1000, 'test complete'));
  routes.get('/ws')(socket, request);
  socket.emit('message', JSON.stringify({ type: 'updatePrice', id: 38, price: 1 }), false);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(socket.sent, [
    { type: 'auth', ok: false, error: 'authentication required' }
  ]);
});

test('rejects global mutation commands from authenticated non-admin users', async (t) => {
  const { routes } = createFastify();
  const socket = createSocket();
  const request = {
    session: { TornAPIKey: 'present', userID: 7, userType: 'user' }
  };

  t.after(() => socket.emit('close', 1000, 'test complete'));
  routes.get('/ws')(socket, request);
  socket.emit('message', JSON.stringify({ type: 'updatePrice', id: 38, price: 1 }), false);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(socket.sent, [
    { type: 'session', userID: 7, time: socket.sent[0].time },
    { type: 'updatePrice', ok: false, error: 'admin authorization required' }
  ]);
});

test('closes sockets that exceed the application message limit', async (t) => {
  const { routes } = createFastify();
  const socket = createSocket();
  const request = {
    session: { TornAPIKey: 'present', userID: 7, userType: 'admin' }
  };

  t.after(() => socket.emit('close', 1000, 'test complete'));
  routes.get('/ws')(socket, request);
  socket.emit('message', 'x'.repeat((64 * 1024) + 1), false);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(socket.closed, { code: 1009, reason: 'Message too large' });
});
