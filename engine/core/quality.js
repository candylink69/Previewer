window.EngineQuality = (function () {
  const C = window.EngineConstants;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function round16(n) { return Math.max(16, Math.round(n / 16) * 16); }

  function resolve(quality, videoW, videoH) {
    const q = clamp(Math.round(Number(quality) || 30), 1, 100);
    const vw = Math.max(16, Number(videoW) || 1280);
    const vh = Math.max(16, Number(videoH) || 720);

    const origMax = Math.max(vw, vh);
    const capMax = Math.min(origMax, C.MAX_SIDE);
    const cap16 = Math.max(C.MIN_SIDE, Math.floor(capMax / 16) * 16);
    const rawMax = C.MIN_SIDE + ((q - 1) / 99) * (cap16 - C.MIN_SIDE);
    const maxSide = Math.max(C.MIN_SIDE, Math.floor(rawMax / 16) * 16);

    const aspect = vw / vh;
    let cw, ch;
    if (aspect >= 1) { cw = maxSide; ch = Math.round(maxSide / aspect); }
    else { ch = maxSide; cw = Math.round(maxSide * aspect); }

    cw = round16(cw);
    ch = round16(ch);

    const b = window.EngineBitrate
      ? window.EngineBitrate.calc(q, cw, ch)
      : { bitrate: Math.min(2200000, Math.max(80000, Math.round(cw * ch * 16 * 0.12))), fps: q <= 20 ? 12 : (q <= 55 ? 16 : 24) };

    return { quality: q, maxSide, cw, ch, bitrate: b.bitrate, fps: b.fps };
  }

  return { resolve, round16, clamp };
})();
