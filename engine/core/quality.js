window.EngineQuality = (function () {
  const C = window.EngineConstants;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function round16(n) { return Math.max(16, Math.round(n / 16) * 16); }

  function dimsFor(vw, vh, side) {
    const aspect = vw / vh;
    let cw, ch;
    if (aspect >= 1) {
      cw = side;
      ch = Math.max(16, Math.round(side / aspect));
    } else {
      ch = side;
      cw = Math.max(16, Math.round(side * aspect));
    }
    cw = round16(cw);
    ch = round16(ch);
    return { cw, ch };
  }

  function resolveGif(videoW, videoH, targetSizeMB, totalDuration) {
    const vw = Math.max(16, Number(videoW) || 1280);
    const vh = Math.max(16, Number(videoH) || 720);
    const aspect = vw / vh;
    const target = Number(targetSizeMB) || 0;

    let side = C.GIF_MAX_SIDE || 320;
    let fps = C.GIF_FPS || 10;

    if (target > 0) {
      side = clamp(Math.round(Math.sqrt(target * 12000)), 128, 480);
      side = Math.max(96, Math.round(side / 16) * 16);
      fps = target < 2 ? 6 : (target < 5 ? 8 : 10);
    } else if ((Number(totalDuration) || 0) > 60) {
      fps = 8;
    }

    const origCap = Math.max(96, Math.floor(Math.max(vw, vh) / 16) * 16);
    side = Math.min(side, origCap);

    let cw, ch;
    if (aspect >= 1) {
      cw = side;
      ch = Math.max(16, Math.round(side / aspect));
    } else {
      ch = side;
      cw = Math.max(16, Math.round(side * aspect));
    }
    cw = Math.max(16, Math.round(cw / 2) * 2);
    ch = Math.max(16, Math.round(ch / 2) * 2);

    return {
      quality: 0,
      maxSide: side,
      cw,
      ch,
      bitrate: 0,
      fps,
      format: 'gif',
      estimatedBytes: target > 0 ? Math.round(target * 1024 * 1024) : 0
    };
  }

  function resolve(quality, videoW, videoH, opts) {
    opts = opts || {};
    const format = String(opts.format || 'webm').toLowerCase();
    const q = clamp(Math.round(Number(quality) || 30), 1, 100);
    const vw = Math.max(16, Number(videoW) || 1280);
    const vh = Math.max(16, Number(videoH) || 720);

    if (format === 'gif') {
      return resolveGif(vw, vh, opts.targetSizeMB, opts.durationSec);
    }

    const fps = q <= 20 ? C.DEFAULT_FPS_LOW : (q <= 55 ? C.DEFAULT_FPS_MID : C.DEFAULT_FPS_HIGH);

    const origMax = Math.max(vw, vh);
    const capMax = Math.min(origMax, C.MAX_SIDE);
    const cap16 = Math.max(C.MIN_SIDE, Math.floor(capMax / 16) * 16);
    const rawMax = C.MIN_SIDE + ((q - 1) / 99) * (cap16 - C.MIN_SIDE);
    let maxSide = Math.max(C.MIN_SIDE, Math.floor(rawMax / 16) * 16);

    let d = dimsFor(vw, vh, maxSide);
    let b = window.EngineBitrate.calc(q, d.cw, d.ch, {
      fps,
      targetSizeMB: opts.targetSizeMB,
      durationSec: opts.durationSec
    });

    if (Number(opts.targetSizeMB) > 0 && Number(opts.durationSec) > 0) {
      let guard = 0;
      while ((d.cw * d.ch * fps * 0.11 > b.bitrate) && maxSide > C.MIN_SIDE && guard < 40) {
        maxSide = Math.max(C.MIN_SIDE, maxSide - 16);
        d = dimsFor(vw, vh, maxSide);
        b = window.EngineBitrate.calc(q, d.cw, d.ch, {
          fps,
          targetSizeMB: opts.targetSizeMB,
          durationSec: opts.durationSec
        });
        guard++;
      }
    }

    const durationSec = Number(opts.durationSec) || 0;
    const estimatedBytes = Number(opts.targetSizeMB) > 0
      ? Math.round(Number(opts.targetSizeMB) * 1024 * 1024)
      : Math.round((b.bitrate * durationSec) / 8);

    return {
      quality: q,
      maxSide,
      cw: d.cw,
      ch: d.ch,
      bitrate: b.bitrate,
      fps: b.fps,
      format,
      estimatedBytes
    };
  }

  return { resolve, resolveGif, round16, clamp };
})();
