window.EngineBitrate = (function () {
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function calc(quality, cw, ch) {
    const C = window.EngineConstants || {
      MIN_BITRATE: 80000, MAX_BITRATE: 2200000,
      DEFAULT_FPS_LOW: 12, DEFAULT_FPS_MID: 16, DEFAULT_FPS_HIGH: 24
    };
    const q = clamp(Math.round(Number(quality) || 30), 1, 100);
    const fps = q <= 20 ? C.DEFAULT_FPS_LOW : (q <= 55 ? C.DEFAULT_FPS_MID : C.DEFAULT_FPS_HIGH);
    const w = Math.max(2, Number(cw) || 144);
    const h = Math.max(2, Number(ch) || 80);
    const computed = Math.round(w * h * fps * 0.12);
    const bitrate = Math.round(clamp(computed, C.MIN_BITRATE, C.MAX_BITRATE));
    return { bitrate, fps };
  }

  return { calc, clamp };
})();
