window.EngineTimeline = (function () {
  const C = window.EngineConstants;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function build(duration, settings) {
    settings = settings || {};
    const dur = Number(duration) || 0;
    if (!isFinite(dur) || dur <= 0) throw new Error('Invalid video duration');

    const N = Math.max(1, Math.min(C.MAX_CLIPS, Math.round(Number(settings.numClips) || 10)));
    const L = clamp(Number(settings.clipDur) || 2, C.MIN_CLIP_LEN, C.MAX_CLIP_LEN);
    const speed = clamp(Number(settings.speed) || 1, C.MIN_SPEED, C.MAX_SPEED);

    const skipStartSec = Math.max(0, (Number(settings.skipStart) || 0) * 60);
    const skipEndSec = Math.max(0, (Number(settings.skipEnd) || 0) * 60);

    const rawStart = Math.min(skipStartSec, Math.max(0, dur - L - 0.15));
    const rawEnd = dur - skipEndSec;
    const usable = rawEnd - rawStart;

    if (usable <= L + 0.15) {
      throw new Error('Skip values too large — not enough usable video');
    }

    const endT = Math.max(rawStart + L + 0.15, rawEnd);
    const maxStart = Math.max(rawStart, endT - L - 0.15);
    const span = maxStart - rawStart;
    const outLen = L / speed;
    const clips = [];

    for (let i = 0; i < N; i++) {
      const t = N === 1 ? (rawStart + span / 2) : (rawStart + (span * i) / (N - 1));
      clips.push({
        index: i,
        startTime: Math.max(0, Math.min(dur - 0.1, t)),
        length: L,
        speed,
        outLength: outLen
      });
    }

    return {
      clips,
      count: N,
      clipLen: L,
      speed,
      startT: rawStart,
      endT,
      usable,
      totalDuration: N * outLen
    };
  }

  function buildWhole(duration, settings) {
    settings = settings || {};
    const dur = Number(duration) || 0;
    if (!isFinite(dur) || dur <= 0) throw new Error('Invalid video duration');
    const speed = clamp(Number(settings.speed) || 1, C.MIN_SPEED, C.MAX_SPEED);
    const outLen = dur / speed;
    return {
      clips: [{ index: 0, startTime: 0, length: dur, speed, outLength: outLen }],
      count: 1,
      clipLen: dur,
      speed,
      startT: 0,
      endT: dur,
      usable: dur,
      totalDuration: outLen,
      whole: true
    };
  }

  return { build, buildWhole };
})();
