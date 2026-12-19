window.EngineFrameStore = (function () {
  const store = new Map();

  async function putClip(index, clipData) {
    store.set(index, clipData);
    if (window.EngineOPFS && window.EngineOPFS.isSupported()) {
      try {
        const meta = {
          index,
          chunksCount: clipData.chunks ? clipData.chunks.length : 0,
          width: clipData.width,
          height: clipData.height,
          fps: clipData.fps,
          durationMs: clipData.durationMs,
          muxCodec: clipData.muxCodec
        };
        await window.EngineOPFS.writeFile(
          'clip_meta_' + index + '.json',
          new Blob([JSON.stringify(meta)], { type: 'application/json' })
        );
      } catch (e) {}
    }
    return index;
  }

  function getClip(index) { return store.get(index) || null; }
  function getAll() {
    const keys = Array.from(store.keys()).sort((a, b) => a - b);
    return keys.map(k => store.get(k));
  }
  function clear() { store.clear(); }

  return { putClip, getClip, getAll, clear };
})();
