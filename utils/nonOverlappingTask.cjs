function createNonOverlappingTask(task) {
  let running = false;

  return async function runNonOverlappingTask(...args) {
    if (running) return false;

    running = true;
    try {
      await task(...args);
      return true;
    } finally {
      running = false;
    }
  };
}

module.exports = { createNonOverlappingTask };
