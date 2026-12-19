window.EngineCodec = (function () {
  async function pickWebCodecs(width, height, bitrate, fps, format) {
    format = String(format || 'webm').toLowerCase();

    if (format === 'gif') {
      return { codec: 'gif', muxCodec: 'gif', ext: 'gif', mime: 'image/gif', container: 'gif', config: null, engine: 'gif' };
    }

    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;

    if (format === 'mp4') {
      const codecs = ['avc1.42001F', 'avc1.42E01F', 'avc1.4D401F', 'avc1.64001F', 'avc1.42001E', 'avc1.42E01E'];
      for (const codec of codecs) {
        const base = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          avc: { format: 'avc' }
        };
        const extras = [{ latencyMode: 'realtime' }, {}, { latencyMode: 'quality' }];
        for (const extra of extras) {
          const config = Object.assign({}, base, extra);
          try {
            const s = await VideoEncoder.isConfigSupported(config);
            if (s && s.supported) {
              return { codec, muxCodec: 'avc1', ext: 'mp4', mime: 'video/mp4', container: 'mp4', config, engine: 'webcodecs' };
            }
          } catch (e) {}
        }
      }
      return null;
    }

    const list = [
      { codec: 'vp8', muxCodec: 'V_VP8', ext: 'webm', mime: 'video/webm' },
      { codec: 'vp09.00.10.08', muxCodec: 'V_VP9', ext: 'webm', mime: 'video/webm' }
    ];
    for (const c of list) {
      const base = { codec: c.codec, width, height, bitrate, framerate: fps };
      const extras = [{ latencyMode: 'realtime' }, {}, { latencyMode: 'quality' }];
      for (const extra of extras) {
        const config = Object.assign({}, base, extra);
        try {
          const s = await VideoEncoder.isConfigSupported(config);
          if (s && s.supported) {
            return { codec: c.codec, muxCodec: c.muxCodec, ext: c.ext, mime: c.mime, container: 'webm', config, engine: 'webcodecs' };
          }
        } catch (e) {}
      }
    }
    return null;
  }

  return { pickWebCodecs };
})();
