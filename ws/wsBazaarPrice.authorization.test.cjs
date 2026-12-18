process.env.TORN_API_KEY ||= 'test-key';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const registerBazaarWebSocket = require('./wsBazaarPrice.cjs');

function createFastify() {
  const routes = new Map();
  const closeHooks = [];
  return {
    fastify: {
      addHook(name, hook) {
        if (name === 'onClose') closeHooks.push(hook);
      },
      get(path, _options, handler) {
        routes.set(path, handler);
      },
      log: {
        debug() {},
        error() {},
        info() {},
        warn() {}
      },
      websocketServer: { clients: new Set() }
    },
    async close() {
      for (const hook of closeHooks) {
        await new Promise((resolve) => hook(null, resolve));
      }
    },
    routes
  };
}

function createSocket() {
  const socket = new EventEmitter();
  socket.readyState = 1;
  socket.sent = [];
  socket.ping = () => {};
  socket.send = (payload) => socket.sent.push(JSON.parse(payload));
  socket.terminate = () => {};
  return socket;
}

test('rejects anonymous Bazaar watch mutations while retaining the read-only connection', async (t) => {
  const { fastify, close, routes } = createFastify();
  await registerBazaarWebSocket(fastify);
  await new Promise((resolve) => setImmediate(resolve));
  const socket = createSocket();

  t.after(async () => {
    socket.emit('close');
    await close();
  });

  routes.get('/wsb')({ socket }, { session: {} });
  socket.emit('message', JSON.stringify({ type: 'watch', itemId: 38 }));

  assert.deepEqual(socket.sent.at(-1), {
    type: 'auth',
    ok: false,
    error: 'authentication required'
  });
});
