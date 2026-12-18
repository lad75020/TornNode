import assert from 'node:assert/strict';
import test from 'node:test';
import { appendBoundedMessage } from '../client/src/hooks/wsMessageBuffer.mjs';

test('retains exactly the requested number of newest WebSocket messages', () => {
  assert.deepEqual(appendBoundedMessage([], 'first', 1), ['first']);
  assert.deepEqual(appendBoundedMessage(['first'], 'second', 1), ['second']);
  assert.deepEqual(appendBoundedMessage(['first', 'second'], 'third', 1), ['third']);

  assert.deepEqual(appendBoundedMessage(['first'], 'second', 2), ['first', 'second']);
  assert.deepEqual(appendBoundedMessage(['first', 'second'], 'third', 2), ['second', 'third']);
});

test('uses the default cap for invalid maxMessages values', () => {
  const messages = Array.from({ length: 800 }, (_, index) => `message-${index}`);
  const next = appendBoundedMessage(messages, 'latest', 0);

  assert.equal(next.length, 800);
  assert.equal(next[0], 'message-1');
  assert.equal(next.at(-1), 'latest');
});
