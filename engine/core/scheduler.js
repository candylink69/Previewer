window.EngineScheduler = (function () {
  async function runOrdered(tasks, concurrency, options) {
    options = options || {};
    const total = tasks.length;
    if (!total) return [];

    const results = new Array(total);
    const doneFlags = new Array(total).fill(false);
    let nextOrdered = 0;
    let completed = 0;
    let failed = null;
    let nextStart = 0;

    const limit = Math.max(1, Math.min(Number(concurrency) || 2, total));

    function flushOrdered() {
      while (nextOrdered < total && doneFlags[nextOrdered]) {
        if (options.onOrdered) {
          try { options.onOrdered(nextOrdered, results[nextOrdered]); } catch (e) {}
        }
        nextOrdered++;
      }
    }

    async function worker() {
      while (true) {
        if (failed) return;
        if (options.isCancelled && options.isCancelled()) return;
        const idx = nextStart++;
        if (idx >= total) return;
        const task = tasks[idx];
        try {
          const res = await task.run();
          results[task.index] = res;
          doneFlags[task.index] = true;
          completed++;
          if (options.onProgress) {
            try { options.onProgress(completed, total); } catch (e) {}
          }
          flushOrdered();
        } catch (err) {
          failed = err;
          throw err;
        }
      }
    }

    const workers = [];
    for (let i = 0; i < limit; i++) workers.push(worker());
    await Promise.all(workers);
    if (failed) throw failed;
    return results;
  }

  return { runOrdered };
})();
