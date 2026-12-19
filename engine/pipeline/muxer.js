window.EngineMuxer = {
  create(opts) {
    if (!window.EngineWebMMuxer || !window.EngineWebMMuxer.WebMMuxer) {
      throw new Error('WebM muxer not loaded');
    }
    return new window.EngineWebMMuxer.WebMMuxer(opts || {});
  }
};
