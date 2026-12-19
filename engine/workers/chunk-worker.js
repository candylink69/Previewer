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
    const { fileUrl, clip, videoW, videoH, quality, codecInfo, isFirstClip, onFrameProgress } = params;
    const C = window.EngineConstants;
    const q = window.EngineQuality.resolve(quality, videoW, videoH);
    const cw = q.cw, ch = q.ch, bitrate = q.bitrate, fps = q.fps;

    const speed = clamp(Number(clip.speed) || 1, C.MIN_SPEED, C.MAX_SPEED);
    const sourceLen = Number(clip.length) || 1;
    const outLen = sourceLen / speed;
    const totalFrames = Math.max(2, Math.round(outLen * fps));
    const keyInterval = Math.max(1, Math.round(fps * (C.KEYFRAME_INTERVAL_SEC || 1)));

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

      let encoded = 0;
      enc.encodeCanvas(canvas, 0, true);
      encoded = 1;
      if (onFrameProgress) { try { onFrameProgress(encoded / totalFrames); } catch (e) {} }

      if (totalFrames > 1) {
        const playRate = clamp(speed, 0.25, 4);
        try { video.playbackRate = playRate; } catch (e) {}
        try {
          const p = video.play();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}

        const wallStart = performance.now();
        const maxWallMs = outLen * 1000 * 1.5 + 5000;

        await new Promise((resolve) => {
          let rafId = null;
          let safetyTo = null;
          let finished = false;

          const finish = () => {
            if (finished) return;
            finished = true;
            if (rafId) cancelAnimationFrame(rafId);
            if (safetyTo) clearTimeout(safetyTo);
            resolve();
          };

          const tick = () => {
            if (finished) return;
            const now = performance.now();
            if (now - wallStart > maxWallMs) return finish();
            if (video.ended) return finish();

            const srcElapsed = Math.max(0, (video.currentTime || 0) - clip.startTime);
            const outElapsed = srcElapsed / playRate;
            const targetIdx = Math.min(totalFrames - 1, Math.floor(outElapsed * fps));

            if (targetIdx >= encoded) {
              window.EngineCanvasWorker.drawCover(ctx, video, cw, ch);
              while (encoded <= targetIdx && encoded < totalFrames) {
                const tsUs = Math.round(encoded * 1e6 / fps);
                const isKey = (encoded % keyInterval) === 0;
                enc.encodeCanvas(canvas, tsUs, isKey);
                encoded++;
              }
              if (onFrameProgress) {
                try { onFrameProgress(Math.min(1, encoded / totalFrames)); } catch (e) {}
              }
            }

            if (encoded >= totalFrames) return finish();
            rafId = requestAnimationFrame(tick);
          };

          rafId = requestAnimationFrame(tick);
          safetyTo = setTimeout(finish, maxWallMs + 2000);
        });

        try { video.pause(); } catch (e) {}
      }

      if (encoded < totalFrames) {
        window.EngineCanvasWorker.drawCover(ctx, video, cw, ch);
        while (encoded < totalFrames) {
          const tsUs = Math.round(encoded * 1e6 / fps);
          const isKey = (encoded % keyInterval) === 0;
          enc.encodeCanvas(canvas, tsUs, isKey);
          encoded++;
        }
      }

      await enc.flush();
      const chunks = enc.chunks.slice();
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
        poster
      };
    } finally {
      try { if (enc) enc.close(); } catch (e) {}
      window.EngineDecodeWorker.destroyVideo(video);
    }
  }

  return { processClip };
})();
