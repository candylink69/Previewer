window.EngineChunkWorker = (function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function waitFrameReady(video) {
    if (video.readyState >= 2) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const cleanup = () => {
        clearTimeout(to);
        video.removeEventListener('loadeddata', onLoaded);
      };
      const finish = () => { if (done) return; done = true; cleanup(); resolve(); };
      const onLoaded = () => finish();
      const to = setTimeout(finish, 1500);
      video.addEventListener('loadeddata', onLoaded, { once: true });
    });
  }

  async function processClip(params) {
    const { fileUrl, clip, videoW, videoH, quality, qualityParams, codecInfo, isFirstClip, onFrameProgress } = params;
    const C = window.EngineConstants;

    const q = qualityParams || window.EngineQuality.resolve(quality, videoW, videoH, {
      format: codecInfo && codecInfo.container === 'mp4' ? 'mp4' : 'webm'
    });

    const cw = q.cw, ch = q.ch, bitrate = q.bitrate, fps = q.fps;
    const speed = clamp(Number(clip.speed) || 1, C.MIN_SPEED, C.MAX_SPEED);
    const sourceLen = Number(clip.length) || 1;
    const outLen = sourceLen / speed;
    const outLenUs = Math.round(outLen * 1e6);

    const frameDurUs = Math.max(1000, Math.round(1e6 / fps));
    const minDeltaUs = Math.max(2000, Math.round(frameDurUs * 0.8));
    const keyIntervalFrames = Math.max(1, Math.round(fps * (C.KEYFRAME_INTERVAL_SEC || 1)));

    const video = window.EngineDecodeWorker.createVideo();
    const cvs = window.EngineCanvasWorker.create(cw, ch);
    const ctx = cvs.ctx;
    const canvas = cvs.canvas;
    let enc = null;
    let poster = '';

    try {
      await window.EngineDecodeWorker.load(fileUrl, video);
      await window.EngineDecodeWorker.seek(video, clip.startTime, fileUrl);
      await waitFrameReady(video);

      window.EngineCanvasWorker.drawCover(ctx, video, cw, ch);
      if (isFirstClip) {
        poster = window.EngineCanvasWorker.frameDataUrl(canvas, C.POSTER_QUALITY || 0.72);
      }

      enc = window.EngineEncodeWorker.create(codecInfo, cw, ch, bitrate, fps);

      let frameCounter = 0;
      let lastOutUs = 0;

      // Initial keyframe at t=0 from current frame
      enc.encodeCanvas(canvas, 0, true);
      frameCounter = 1;

      if (outLen > 0.02) {
        video.playbackRate = clamp(speed, 0.25, 4);
        try {
          const p = video.play();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}

        await new Promise((resolve) => {
          let finished = false;
          let rvfcId = null;
          let rafId = null;
          let safetyTo = null;

          const finish = () => {
            if (finished) return;
            finished = true;
            if (safetyTo) clearTimeout(safetyTo);
            try {
              if (rvfcId != null && typeof video.cancelVideoFrameCallback === 'function') {
                video.cancelVideoFrameCallback(rvfcId);
              }
            } catch (e) {}
            try { if (rafId) cancelAnimationFrame(rafId); } catch (e) {}
            try { video.pause(); } catch (e) {}
            resolve();
          };

          safetyTo = setTimeout(finish, outLen * 1000 * 1.8 + 8000);

          const handleMediaTime = (mediaTime) => {
            if (finished) return;
            let srcElapsed = mediaTime - clip.startTime;
            if (srcElapsed < -0.08) return;
            if (srcElapsed >= sourceLen + 0.02 || video.ended) { finish(); return; }

            srcElapsed = Math.max(0, Math.min(sourceLen, srcElapsed));
            const outUs = Math.round((srcElapsed / speed) * 1e6);

            if (outUs - lastOutUs >= minDeltaUs) {
              window.EngineCanvasWorker.drawCover(ctx, video, cw, ch);
              const isKey = (frameCounter % keyIntervalFrames) === 0;
              enc.encodeCanvas(canvas, outUs, isKey);
              frameCounter++;
              lastOutUs = outUs;
              if (onFrameProgress && frameCounter % 4 === 0) {
                try { onFrameProgress(Math.min(1, outUs / outLenUs)); } catch (e) {}
              }
            }
          };

          if (typeof video.requestVideoFrameCallback === 'function') {
            const onVideoFrame = (now, meta) => {
              if (finished) return;
              const mt = (meta && typeof meta.mediaTime === 'number') ? meta.mediaTime : video.currentTime;
              handleMediaTime(mt);
              if (!finished) {
                try { rvfcId = video.requestVideoFrameCallback(onVideoFrame); } catch (e) { rvfcId = null; }
              }
            };
            try { rvfcId = video.requestVideoFrameCallback(onVideoFrame); } catch (e) { rvfcId = null; }
          }

          if (rvfcId == null) {
            const loop = () => {
              if (finished) return;
              handleMediaTime(video.currentTime);
              if (!finished) rafId = requestAnimationFrame(loop);
            };
            rafId = requestAnimationFrame(loop);
          }
        });
      }

      // Ensure last frame reaches end
      if (frameCounter > 0 && lastOutUs < outLenUs - frameDurUs * 1.2) {
        const finalTs = Math.max(lastOutUs + 1000, outLenUs - frameDurUs);
        window.EngineCanvasWorker.drawCover(ctx, video, cw, ch);
        enc.encodeCanvas(canvas, finalTs, false);
        frameCounter++;
        lastOutUs = finalTs;
      }

      await enc.flush();
      const chunks = enc.chunks.slice();
      const decoderConfig = enc.getDecoderConfig();
      enc.close();
      enc = null;

      if (onFrameProgress) { try { onFrameProgress(1); } catch (e) {} }

      return {
        index: clip.index,
        chunks,
        width: cw,
        height: ch,
        fps,
        durationMs: Math.round(outLen * 1000),
        muxCodec: codecInfo.muxCodec,
        decoderConfig,
        poster
      };
    } finally {
      try { if (enc) enc.close(); } catch (e) {}
      window.EngineDecodeWorker.destroyVideo(video);
    }
  }

  return { processClip };
})();
