window.PreviewerProcessor = (function () {
  function engine() {
    if (!window.PreviewerEngine) throw new Error('PreviewerEngine not loaded');
    return window.PreviewerEngine;
  }
  return {
    estimateQuality(quality, videoW, videoH, opts) {
      return window.EngineQuality.resolve(quality, videoW, videoH, opts);
    },
    loadMetadata(file) { return engine().loadMetadata(file); },
    generate(file, settings, onProgress) { return engine().generate(file, settings, onProgress); },
    reencodeBlob(blob, options, onProgress) { return engine().reencodeBlob(blob, options, onProgress); },
    createProcessor() {
      return {
        loadMetadata: (f) => engine().loadMetadata(f),
        generate: (f, s, p) => engine().generate(f, s, p),
        destroy() {}
      };
    }
  };
})();
