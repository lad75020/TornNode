const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const { connectSessionsDb } = require('./userModel.cjs');

test('connectSessionsDb inserts the sessions database before URI query parameters', async (t) => {
  const originalConnect = mongoose.connect;
  let connectedUri = '';

  mongoose.connect = async (uri) => {
    connectedUri = uri;
    return { connection: { name: 'sessions' } };
  };
  t.after(() => {
    mongoose.connect = originalConnect;
  });

  await connectSessionsDb('mongodb://127.0.0.1:27017/?replicaSet=rs0');

  assert.equal(connectedUri, 'mongodb://127.0.0.1:27017/sessions?replicaSet=rs0');
});