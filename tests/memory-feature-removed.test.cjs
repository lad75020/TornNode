const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

test('the Memory UI and backend endpoint are not registered', () => {
  const main = fs.readFileSync(path.join(root, 'client/src/main.jsx'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.cjs'), 'utf8');
  const protectIndex = fs.readFileSync(path.join(root, 'routes/protectIndex.cjs'), 'utf8');

  assert.doesNotMatch(main, /MemoryGraph|\/memory|>\s*Memory\s*</);
  assert.doesNotMatch(server, /memoryMcp/);
  assert.doesNotMatch(protectIndex, /\/memory/);
  assert.equal(fs.existsSync(path.join(root, 'routes/memoryMcp.cjs')), false);
  assert.equal(fs.existsSync(path.join(root, 'client/src/MemoryGraphExplorer.jsx')), false);
  assert.equal(fs.existsSync(path.join(root, 'client/src/MemoryGraphImageGenerator.jsx')), false);
});

test('the retired Memory maintenance commands are absent', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const memoryScripts = Object.keys(packageJson.scripts || {}).filter((name) => name.startsWith('memory:'));

  assert.deepEqual(memoryScripts, []);
  assert.equal(fs.existsSync(path.join(root, 'MEMORY.md')), false);
});