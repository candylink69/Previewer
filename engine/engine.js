window.PreviewerEngine = (function () {
  const C = window.EngineConstants;

  function fmtBase(name) {
    return String(name || 'video')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 36) || 'video';
  }

  async function loadMetadata(file) {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:180px;opacity:0.001;pointer-events:none;z-index:-9999;';
    document.body.appendChild(v);

    try {
      v.src = url;
      v.load();
      await new Promise((resolve, reject) => {
        let done = false;
        const cleanup = () => {
          clearTimeout(to);
          v.removeEventListener('loadedmetadata', onMeta);
          v.removeEventListener('durationchange', onDur);
          v.removeEventListener('error', onErr);
        };
        const ok = () => {
          if (done) return;
          if (!isFinite(v.duration) || v.duration <= 0) return;
          done = true; cleanup(); resolve();
        };
        const fail = (e) => { if (done) return; done = true; cleanup(); reject(e); };
        const onMeta = () => ok();
        const onDur = () => ok();
        const onErr = () => fail(new Error('Unsupported video format'));
        const to = setTimeout(() => {
          if (done) return;
          if (isFinite(v.duration) && v.duration > 0) ok();
          else fail(new Error('Video metadata load timeout'));
        }, 25000);

        v.addEventListener('loadedmetadata', onMeta, { once: true });
        v.addEventListener('durationchange', onDur);
        v.addEventListener('error', onErr, { once: true });
      });
      if (!isFinite(v.duration) || v.duration <= 0) throw new Error('Unable to read video duration');
      return { duration: v.duration, width: v.videoWidth || 1280, height: v.videoHeight || 720 };
    } finally {
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
      try { if (v.parentNode) v.parentNode.removeChild(v); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
    }
  }

  async function runVideoPipeline(file, meta, timeline, settings, format, onProgress) {
    let lastReportAt = 0;
    function report(percent, message, force) {
      const now = performance.now();
      if (!force && now - lastReportAt < 120) return;
      lastReportAt = now;
      if (onProgress) {
        try { onProgress({ percent: Math.max(0, Math.min(100, percent)), message: message || '' }); } catch (e) {}
      }
    }

    const q = window.EngineQuality.resolve(settings.quality, meta.width, meta.height, {
      format,
      targetSizeMB: settings.targetSizeMB,
      durationSec: timeline.totalDuration
    });

    report(3, `Detecting ${format.toUpperCase()} encoder...`, true);
    const codecInfo = await window.EngineCodec.pickWebCodecs(q.cw, q.ch, q.bitrate, q.fps, format);
    if (!codecInfo) {
      if (format === 'mp4') throw new Error('MP4 (H.264) encoder not supported on this device. Please choose WebM.');
      throw new Error('WebCodecs VideoEncoder not supported on this device');
    }

    const fileUrl = URL.createObjectURL(file);
    const totalClips = timeline.clips.length;
    const clipProgress = new Array(totalClips).fill(0);

    function computePercent() {
      let sum = 0;
      for (let i = 0; i < totalClips; i++) sum += clipProgress[i] || 0;
      return 5 + (totalClips ? (sum / totalClips) : 0) * 75;
    }

    try {
      const tasks = timeline.clips.map(clip => ({
        index: clip.index,
        run: async () => {
          const res = await window.EngineChunkWorker.processClip({
            fileUrl,
            clip,
            videoW: meta.width,
            videoH: meta.height,
            quality: settings.quality,
            qualityParams: q,
            codecInfo,
            isFirstClip: clip.index === 0,
            onFrameProgress: (ratio) => {
              clipProgress[clip.index] = Math.max(0, Math.min(1, ratio));
              report(computePercent(), `Rendering clip ${clip.index + 1}/${totalClips}...`, false);
            }
          });
          clipProgress[clip.index] = 1;
          report(computePercent(), `Clip ${clip.index + 1}/${totalClips} ready`, false);
          return res;
        }
      }));

      const orderedResults = await window.EngineScheduler.runOrdered(tasks, C.CONCURRENCY_MOBILE || 2, {
        onProgress: (done, total) => report(5 + (done / total) * 75, `Rendering clips ${done}/${total}...`, false),
        onOrdered: (idx) => { if (window.EngineBus) window.EngineBus.emit('clip-ordered', { index: idx }); }
      });

      report(81, 'Assembling final preview...', true);
      const finalBlob = window.EngineAssembler.assemble(orderedResults, {
        width: q.cw,
        height: q.ch,
        fps: q.fps,
        container: codecInfo.container,
        muxCodec: codecInfo.muxCodec,
        durationMs: timeline.totalDuration * 1000,
        onProgress: (written, total) => {
          const ratio = total ? (written / total) : 1;
          report(81 + ratio * 18, 'Muxing video...', false);
        }
      });

      const ext = codecInfo.ext || 'webm';
      const base = fmtBase(file.name);
      const filename = `preview_${base}_${Date.now()}.${ext}`;
      const poster = (orderedResults[0] && orderedResults[0].poster) || '';

      report(100, 'Preview ready!', true);

      return {
        blob: finalBlob,
        mime: codecInfo.mime,
        ext,
        format,
        filename,
        width: q.cw,
        height: q.ch,
        duration: timeline.totalDuration,
        clips: timeline.count,
        quality: q,
        speed: timeline.speed,
        poster
      };
    } finally {
      try { URL.revokeObjectURL(fileUrl); } catch (e) {}
    }
  }

  async function generateGif(file, meta, timeline, settings, onProgress) {
    let lastReportAt = 0;
    function report(percent, message, force) {
      const now = performance.now();
      if (!force && now - lastReportAt < 150) return;
      lastReportAt = now;
      if (onProgress) {
        try { onProgress({ percent: Math.max(0, Math.min(100, percent)), message: message || '' }); } catch (e) {}
      }
    }

    const q = window.EngineQuality.resolveGif(meta.width, meta.height, settings.targetSizeMB, timeline.totalDuration);
    const gifW = q.cw, gifH = q.ch, gifFps = q.fps;
    const delayCs = Math.max(2, Math.round(100 / gifFps));
    const intervalSec = 1 / gifFps;

    report(2, 'Preparing GIF encoder...', true);
    const gifEnc = new window.EngineGifEncoder.GifEncoder({
      width: gifW,
      height: gifH,
      delayCs,
      loop: 0
    });

    const fileUrl = URL.createObjectURL(file);
    const video = window.EngineDecodeWorker.createVideo();
    const gifCvs = window.EngineCanvasWorker.create(gifW, gifH);
    const gifCtx = gifCvs.ctx;
    const gifCanvas = gifCvs.canvas;
    let poster = '';

    try {
      await window.EngineDecodeWorker.load(fileUrl, video);

      const totalClips = timeline.clips.length;
      for (let ci = 0; ci < totalClips; ci++) {
        const clip = timeline.clips[ci];
        const speed = Math.max(0.25, Math.min(4, Number(clip.speed) || 1));
        const outLen = clip.length / speed;

        report(5 + (ci / totalClips) * 85, `Capturing clip ${ci + 1}/${totalClips} for GIF...`, true);

        await window.EngineDecodeWorker.seek(video, clip.startTime, fileUrl);
        await new Promise((resolve) => {
          if (video.readyState >= 2) return resolve();
          let done = false;
          const finish = () => { if (done) return; done = true; clearTimeout(to); resolve(); };
          const to = setTimeout(finish, 1200);
          video.addEventListener('loadeddata', finish, { once: true });
        });

        window.EngineCanvasWorker.drawCover(gifCtx, video, gifW, gifH);
        if (!poster && ci === 0) {
          poster = window.EngineCanvasWorker.frameDataUrl(gifCanvas, C.POSTER_QUALITY || 0.72);
        }
        gifEnc.addFrame(gifCanvas, delayCs);

        let nextOutTime = intervalSec;

        if (outLen > 0.02) {
          video.playbackRate = speed;
          try {
            const p = video.play();
            if (p && p.catch) p.catch(() => {});
          } catch (e) {}

          await new Promise((resolve) => {
            let finished = false;
            let rafId = null;
            let safetyTo = null;

            const finish = () => {
              if (finished) return;
              finished = true;
              if (safetyTo) clearTimeout(safetyTo);
              try { if (rafId) cancelAnimationFrame(rafId); } catch (e) {}
              try { video.pause(); } catch (e) {}
              resolve();
            };

            safetyTo = setTimeout(finish, outLen * 1000 * 1.9 + 8000);

            const tick = () => {
              if (finished) return;
              const srcElapsed = Math.max(0, video.currentTime - clip.startTime);
              const outElapsed = srcElapsed / speed;

              if (outElapsed >= nextOutTime && outElapsed < outLen) {
                window.EngineCanvasWorker.drawCover(gifCtx, video, gifW, gifH);
                gifEnc.addFrame(gifCanvas, delayCs);
                nextOutTime += intervalSec;
                if (nextOutTime <= outElapsed) nextOutTime = outElapsed + intervalSec;
              }

              if (srcElapsed >= clip.length - 0.01 || video.ended || outElapsed >= outLen) {
                finish();
                return;
              }

              rafId = requestAnimationFrame(tick);
            };

            rafId = requestAnimationFrame(tick);
          });
        }
      }

      report(95, 'Finalizing GIF...', true);
      const blob = gifEnc.finalize();
      const base = fmtBase(file.name);
      const filename = `preview_${base}_${Date.now()}.gif`;

      report(100, 'GIF ready!', true);

      return {
        blob,
        mime: 'image/gif',
        ext: 'gif',
        format: 'gif',
        filename,
        width: gifW,
        height: gifH,
        duration: timeline.totalDuration,
        clips: timeline.count,
        quality: q,
        speed: timeline.speed,
        poster
      };
    } finally {
      window.EngineDecodeWorker.destroyVideo(video);
      try { URL.revokeObjectURL(fileUrl); } catch (e) {}
    }
  }

  async function generate(file, settings, onProgress) {
    if (!file) throw new Error('No video file selected');
    settings = settings || {};
    const format = String(settings.format || 'webm').toLowerCase();
    if (['webm', 'mp4', 'gif'].indexOf(format) === -1) throw new Error('Unsupported output format: ' + format);

    const report = (p, m) => { if (onProgress) { try { onProgress({ percent: p, message: m }); } catch (e) {} } };

    report(0, 'Reading video metadata...');
    const meta = await loadMetadata(file);
    const timeline = window.EngineTimeline.build(meta.duration, settings);

    if (format === 'gif') {
      return await generateGif(file, meta, timeline, settings, onProgress);
    }

    return await runVideoPipeline(file, meta, timeline, settings, format, onProgress);
  }

  async function reencodeBlob(blob, options, onProgress) {
    if (!blob) throw new Error('No preview data to convert');
    options = options || {};
    const format = String(options.format || 'webm').toLowerCase();
    if (['webm', 'mp4', 'gif'].indexOf(format) === -1) throw new Error('Unsupported format: ' + format);

    const srcName = options.sourceName || ('preview.' + (blob.type && blob.type.includes('mp4') ? 'mp4' : (blob.type && blob.type.includes('gif') ? 'gif' : 'webm')));
    let file = blob;
    try {
      file = new File([blob], srcName, { type: blob.type || 'video/webm' });
    } catch (e) {
      try { Object.defineProperty(blob, 'name', { value: srcName, configurable: true }); } catch (_) {}
      file = blob;
    }

    const meta = await loadMetadata(file);
    const timeline = window.EngineTimeline.buildWhole(meta.duration, { speed: options.speed || 1 });
    const settings = {
      quality: options.quality != null ? options.quality : 65,
      targetSizeMB: options.targetSizeMB || 0,
      format
    };

    if (format === 'gif') {
      return await generateGif(file, meta, timeline, settings, onProgress);
    }
    return await runVideoPipeline(file, meta, timeline, settings, format, onProgress);
  }

  return {
    loadMetadata,
    generate,
    reencodeBlob,
    version: (window.EngineConstants && window.EngineConstants.ENGINE_VERSION) || '1.1.0'
  };
})();
