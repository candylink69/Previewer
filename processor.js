// Legacy bridge: old PreviewerProcessor API -> PreviewerEngine
window.PreviewerProcessor = (function () {
  function engine() {
    if (!window.PreviewerEngine) throw new Error('PreviewerEngine not loaded');
    return window.PreviewerEngine;
  }

  function estimateQuality(quality, videoW, videoH) {
    return window.EngineQuality.resolve(quality, videoW, videoH);
  }

  function loadMetadata(file) {
    return engine().loadMetadata(file);
  }

  function generate(file, settings, onProgress) {
    return engine().generate(file, settings, onProgress);
  }

  // Old isolated processor API compatibility
  function createProcessor() {
    return {
      loadMetadata(file) {
        return engine().loadMetadata(file);
      },
      generate(file, settings, onProgress) {
        return engine().generate(file, settings, onProgress);
      },
      destroy() {}
    };
  }

  return { estimateQuality, loadMetadata, generate, createProcessor };
})();
