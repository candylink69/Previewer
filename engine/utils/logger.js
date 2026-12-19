window.EngineLogger = (function () {
  let enabled = true;
  const P = '[PreviewerEngine]';
  return {
    setEnabled(v) { enabled = !!v; },
    isEnabled() { return enabled; },
    info(...a) { if (enabled) console.log(P, ...a); },
    warn(...a) { if (enabled) console.warn(P, ...a); },
    error(...a) { if (enabled) console.error(P, ...a); },
    debug(...a) { if (enabled) console.debug(P, ...a); }
  };
})();
