const assert = require('node:assert/strict');
const test = require('node:test');
const { createNonOverlappingTask } = require('./nonOverlappingTask.cjs');

test('skips a timer tick while the previous asynchronous task is still running', async () => {
  let executions = 0;
  let release;
  const task = async () => {
    executions += 1;
    await new Promise((resolve) => {
      release = resolve;
    });
  };
  const run = createNonOverlappingTask(task);

  const firstRun = run();
  const overlappingRun = await run();

  assert.equal(overlappingRun, false);
  assert.equal(executions, 1);

  release();
  assert.equal(await firstRun, true);

  const nextRun = run();
  release();
  assert.equal(await nextRun, true);
  assert.equal(executions, 2);
});
