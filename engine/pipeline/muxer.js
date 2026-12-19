window.EngineMuxer = {
  create(opts) {
    opts = opts || {};
    if (opts.container === 'mp4' || opts.muxCodec === 'avc1') {
      if (!window.EngineMP4Muxer || !window.EngineMP4Muxer.MP4Muxer) {
        throw new Error('MP4 muxer not loaded');
      }
      return new window.EngineMP4Muxer.MP4Muxer(opts);
    }
    if (!window.EngineWebMMuxer || !window.EngineWebMMuxer.WebMMuxer) {
      throw new Error('WebM muxer not loaded');
    }
    return new window.EngineWebMMuxer.WebMMuxer(opts);
  }
};
