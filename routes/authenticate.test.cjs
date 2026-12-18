const assert = require('node:assert/strict');
const test = require('node:test');
const { createPasswordAuthenticateHandler } = require('./authenticate.cjs');

test('password authentication uses the injected sessions users collection', async () => {
  const lookups = [];
  const users = {
    async findOne(filter) {
      lookups.push(filter);
      return { username: 'test-user', passkey: 'stored-hash', id: 42 };
    }
  };
  const reply = {
    payload: null,
    send(payload) {
      this.payload = payload;
      return payload;
    }
  };
  const request = { body: { username: 'test-user', passkey: 'correct-password' } };
  const handler = createPasswordAuthenticateHandler({
    users,
    compare: async (passkey, hash) => passkey === 'correct-password' && hash === 'stored-hash',
    establishSession: async (_request, user) => ({ success: true, userId: user.id })
  });

  await handler(request, reply);

  assert.deepEqual(lookups, [{ username: 'test-user' }]);
  assert.deepEqual(reply.payload, { success: true, userId: 42 });
});
