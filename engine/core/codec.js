window.EngineCodec = (function () {
  async function pickWebCodecs(width, height, bitrate, fps) {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;

    const candidates = [
      { codec: 'vp8', muxCodec: 'V_VP8', ext: 'webm', mime: 'video/webm' },
      { codec: 'vp09.00.10.08', muxCodec: 'V_VP9', ext: 'webm', mime: 'video/webm' }
    ];

    for (const c of candidates) {
      const base = { codec: c.codec, width, height, bitrate, framerate: fps };
      const configs = [
        Object.assign({}, base, { latencyMode: 'realtime' }),
        Object.assign({}, base),
        Object.assign({}, base, { latencyMode: 'quality' })
      ];
      for (const config of configs) {
        try {
          const support = await VideoEncoder.isConfigSupported(config);
          if (support && support.supported) {
            return { codec: c.codec, muxCodec: c.muxCodec, ext: c.ext, mime: c.mime, config, engine: 'webcodecs' };
          }
        } catch (e) {}
      }
    }
    return null;
  }

  return { pickWebCodecs };
})();
