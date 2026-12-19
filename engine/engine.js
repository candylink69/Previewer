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

  async function generate(file, settings, onProgress) {
    if (!file) throw new Error('No video file selected');
    settings = settings || {};

    let lastReportAt = 0;
    function report(percent, message, force) {
      const now = performance.now();
      if (!force && now - lastReportAt < 120) return;
      lastReportAt = now;
      if (onProgress) {
        try {
          onProgress({
            percent: Math.max(0, Math.min(100, percent)),
            message: message || ''
          });
        } catch (e) {}
      }
    }

    report(0, 'Reading video metadata...', true);
    const meta = await loadMetadata(file);
    const q = window.EngineQuality.resolve(settings.quality, meta.width, meta.height);
    const timeline = window.EngineTimeline.build(meta.duration, settings);

    report(3, 'Detecting video encoder...', true);
    const codecInfo = await window.EngineCodec.pickWebCodecs(q.cw, q.ch, q.bitrate, q.fps);
    if (!codecInfo) throw new Error('WebCodecs VideoEncoder is not supported on this device');

    const fileUrl = URL.createObjectURL(file);
    const totalClips = timeline.clips.length;
    const clipProgress = new Array(totalClips).fill(0);

    function computeClipPercent() {
      let sum = 0;
      for (let i = 0; i < totalClips; i++) sum += clipProgress[i] || 0;
      const avg = totalClips ? (sum / totalClips) : 0;
      return 5 + avg * 75; // 5..80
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
            codecInfo,
            isFirstClip: clip.index === 0,
            onFrameProgress: (ratio) => {
              clipProgress[clip.index] = Math.max(0, Math.min(1, ratio));
              report(computeClipPercent(), `Rendering clip ${clip.index + 1}/${totalClips}...`, false);
            }
          });
          clipProgress[clip.index] = 1;
          report(computeClipPercent(), `Clip ${clip.index + 1}/${totalClips} ready`, false);
          return res;
        }
      }));

      const orderedResults = await window.EngineScheduler.runOrdered(
        tasks,
        C.CONCURRENCY_MOBILE || 2,
        {
          onProgress: (done, total) => {
            report(5 + (done / total) * 75, `Rendering clips ${done}/${total}...`, false);
          },
          onOrdered: (idx) => {
            if (window.EngineBus) window.EngineBus.emit('clip-ordered', { index: idx });
          }
        }
      );

      report(81, 'Assembling final preview...', true);
      const finalBlob = window.EngineAssembler.assemble(orderedResults, {
        width: q.cw,
        height: q.ch,
        muxCodec: codecInfo.muxCodec,
        fps: q.fps,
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
        mime: 'video/webm',
        ext,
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

  return {
    loadMetadata,
    generate,
    version: (window.EngineConstants && window.EngineConstants.ENGINE_VERSION) || '1.0.0'
  };
})();
