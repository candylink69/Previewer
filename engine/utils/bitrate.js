window.EngineBitrate = (function () {
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function calc(quality, cw, ch, opts) {
    opts = opts || {};
    const C = window.EngineConstants;
    const q = clamp(Math.round(Number(quality) || 30), 1, 100);
    const fps = opts.fps || (q <= 20 ? C.DEFAULT_FPS_LOW : (q <= 55 ? C.DEFAULT_FPS_MID : C.DEFAULT_FPS_HIGH));
    const w = Math.max(16, Number(cw) || 144);
    const h = Math.max(16, Number(ch) || 80);

    const targetSizeMB = Number(opts.targetSizeMB) || 0;
    const durationSec = Number(opts.durationSec) || 0;

    if (targetSizeMB > 0 && durationSec > 0) {
      const usableBytes = targetSizeMB * 1024 * 1024 * 0.92;
      const b = Math.round((usableBytes * 8) / durationSec);
      return {
        bitrate: Math.round(clamp(b, C.TARGET_MIN_BITRATE, C.TARGET_MAX_BITRATE)),
        fps
      };
    }

    const computed = Math.round(w * h * fps * 0.12);
    return {
      bitrate: Math.round(clamp(computed, C.MIN_BITRATE, C.MAX_BITRATE)),
      fps
    };
  }

  return { calc, clamp };
})();
