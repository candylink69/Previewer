window.EngineTime = {
  fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '00:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  },
  usToMs(us) { return Math.round((Number(us) || 0) / 1000); },
  msToUs(ms) { return Math.round((Number(ms) || 0) * 1000); },
  clamp(n, min, max) { return Math.max(min, Math.min(max, Number(n) || 0)); }
};
