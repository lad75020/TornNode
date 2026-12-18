'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  consumeCommand,
  getCommandType,
  isAdmin,
  isAdminCommand,
  resetCommandLimits
} = require('./wsCommandGuard.cjs');

test.beforeEach(resetCommandLimits);

test('extracts string and JSON websocket command types', () => {
  assert.equal(getCommandType('stats'), 'stats');
  assert.equal(getCommandType('{"type":"updatePrice","id":1}'), 'updatePrice');
  assert.equal(getCommandType('{bad'), 'invalid-json');
});

test('identifies admin-only global mutation commands', () => {
  assert.equal(isAdmin({ userType: 'admin' }), true);
  assert.equal(isAdmin({ userType: 'user' }), false);
  assert.equal(isAdminCommand('updatePrice'), true);
  assert.equal(isAdminCommand('dailyPriceAverage'), true);
  assert.equal(isAdminCommand('getAllTornLogs'), false);
});

test('rate limits expensive commands per user and resets after the window', () => {
  assert.equal(consumeCommand(7, 'dailyPriceAverage', 1_000).allowed, true);
  const rejected = consumeCommand(7, 'dailyPriceAverage', 1_001);
  assert.equal(rejected.allowed, false);
  assert.ok(rejected.retryAfterMs > 0);
  assert.equal(consumeCommand(8, 'dailyPriceAverage', 1_001).allowed, true);
  assert.equal(consumeCommand(7, 'dailyPriceAverage', 3_601_001).allowed, true);
});
