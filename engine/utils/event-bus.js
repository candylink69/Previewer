window.EngineBus = (function () {
  const map = new Map();
  return {
    on(evt, fn) {
      if (!map.has(evt)) map.set(evt, new Set());
      map.get(evt).add(fn);
      return () => { const s = map.get(evt); if (s) s.delete(fn); };
    },
    off(evt, fn) { const s = map.get(evt); if (s) s.delete(fn); },
    emit(evt, payload) {
      const s = map.get(evt);
      if (!s) return;
      s.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } });
    },
    clear() { map.clear(); }
  };
})();
