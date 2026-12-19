window.EngineEncodeWorker = (function () {
  function create(codecInfo, cw, ch, bitrate, fps) {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      throw new Error('WebCodecs VideoEncoder not supported');
    }

    const chunks = [];
    let encoderError = null;

    const encoder = new VideoEncoder({
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({
          data,
          type: chunk.type,
          timestampUs: chunk.timestamp,
          durationUs: chunk.duration || Math.round(1e6 / fps)
        });
      },
      error: (e) => {
        encoderError = e;
        if (window.EngineLogger) window.EngineLogger.error('VideoEncoder error:', e);
      }
    });

    const config = Object.assign({}, codecInfo && codecInfo.config ? codecInfo.config : {}, {
      codec: codecInfo ? codecInfo.codec : 'vp8',
      width: cw,
      height: ch,
      bitrate,
      framerate: fps
    });

    encoder.configure(config);

    return {
      chunks,
      getError() { return encoderError; },
      encodeCanvas(canvas, timestampUs, isKey) {
        if (encoderError) throw encoderError;
        const frame = new VideoFrame(canvas, {
          timestamp: Math.max(0, Math.round(timestampUs)),
          duration: Math.round(1e6 / fps)
        });
        try {
          encoder.encode(frame, { keyFrame: !!isKey });
        } finally {
          try { frame.close(); } catch (e) {}
        }
      },
      async flush() {
        if (encoderError) throw encoderError;
        await encoder.flush();
        if (encoderError) throw encoderError;
      },
      close() {
        try { if (encoder.state !== 'closed') encoder.close(); } catch (e) {}
      }
    };
  }

  return { create };
})();
