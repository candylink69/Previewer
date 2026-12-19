window.EngineDecodeWorker = (function () {
  const HIDDEN_STYLE = 'position:fixed;left:0;top:0;width:320px;height:180px;opacity:0.001;pointer-events:none;z-index:-9999;';

  function createVideo() {
    const v = document.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    v.style.cssText = HIDDEN_STYLE;
    document.body.appendChild(v);
    return v;
  }

  function destroyVideo(v) {
    if (!v) return;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
    try { if (v.parentNode) v.parentNode.removeChild(v); } catch (e) {}
  }

  async function load(url, videoEl) {
    const v = videoEl || createVideo();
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
      const onErr = () => fail(new Error('Video decode error'));
      const to = setTimeout(() => {
        if (done) return;
        if (isFinite(v.duration) && v.duration > 0) ok();
        else fail(new Error('Video load timeout'));
      }, 25000);

      v.addEventListener('loadedmetadata', onMeta, { once: true });
      v.addEventListener('durationchange', onDur);
      v.addEventListener('error', onErr, { once: true });
      v.src = url;
      v.load();
    });
    return { video: v, duration: v.duration, width: v.videoWidth || 1280, height: v.videoHeight || 720 };
  }

  function seekWithEvent(v, target, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      const cleanup = () => { clearTimeout(to); v.removeEventListener('seeked', onSeeked); };
      const finish = () => { if (done) return; done = true; cleanup(); setTimeout(resolve, 50); };
      const onSeeked = () => finish();
      const to = setTimeout(() => {
        if (done) return;
        done = true; cleanup();
        reject(new Error('Seek timeout'));
      }, timeoutMs || 12000);
      v.addEventListener('seeked', onSeeked, { once: true });
      try { v.currentTime = target; }
      catch (e) { cleanup(); done = true; reject(e); }
    });
  }

  async function seek(v, t, baseUrl) {
    const dur = isFinite(v.duration) ? v.duration : 0;
    const target = Math.max(0, Math.min(Math.max(0, dur - 0.08), Number(t) || 0));
    if (Math.abs(v.currentTime - target) < 0.05 && v.readyState >= 2) return;

    try {
      await seekWithEvent(v, target, 12000);
    } catch (e) {
      if (!baseUrl) throw e;
      await new Promise((resolve, reject) => {
        let done = false;
        const cleanup = () => {
          clearTimeout(to);
          v.removeEventListener('loadeddata', onLoaded);
          v.removeEventListener('error', onErr);
        };
        const finish = () => { if (done) return; done = true; cleanup(); setTimeout(resolve, 150); };
        const onLoaded = () => finish();
        const onErr = () => { if (done) return; done = true; cleanup(); reject(new Error('Seek fallback load error')); };
        const to = setTimeout(() => {
          if (done) return;
          done = true; cleanup();
          reject(new Error('Seek fallback timeout'));
        }, 15000);

        v.addEventListener('loadeddata', onLoaded, { once: true });
        v.addEventListener('error', onErr, { once: true });
        v.src = baseUrl + '#t=' + target.toFixed(2);
        v.load();
      });
    }
  }

  return { createVideo, destroyVideo, load, seek, HIDDEN_STYLE };
})();
