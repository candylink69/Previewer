window.EngineOPFS = (function () {
  let rootPromise = null;

  function isSupported() {
    return !!(navigator.storage && navigator.storage.getDirectory);
  }

  async function getRoot() {
    if (!isSupported()) throw new Error('OPFS not supported');
    if (rootPromise) return rootPromise;
    rootPromise = (async () => {
      const root = await navigator.storage.getDirectory();
      try {
        return await root.getDirectoryHandle('previewer_temp', { create: true });
      } catch (e) {
        return root;
      }
    })();
    return rootPromise;
  }

  async function writeFile(name, data) {
    const dir = await getRoot();
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }

  async function readFile(name) {
    const dir = await getRoot();
    const fh = await dir.getFileHandle(name);
    return await fh.getFile();
  }

  async function remove(name) {
    const dir = await getRoot();
    try { await dir.removeEntry(name); } catch (e) {}
  }

  async function clear() {
    if (!isSupported()) return;
    try {
      const dir = await getRoot();
      if (typeof dir.values === 'function') {
        for await (const entry of dir.values()) {
          try { await dir.removeEntry(entry.name, { recursive: true }); } catch (e) {}
        }
      } else if (typeof dir.keys === 'function') {
        for await (const name of dir.keys()) {
          try { await dir.removeEntry(name, { recursive: true }); } catch (e) {}
        }
      }
    } catch (e) {}
  }

  async function getUsage() {
    if (navigator.storage && navigator.storage.estimate) {
      return await navigator.storage.estimate();
    }
    return null;
  }

  return { isSupported, writeFile, readFile, remove, clear, getUsage };
})();
