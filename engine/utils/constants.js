// Compatibility alias (core/constants.js पहले load होता है)
if (!window.EngineConstants) {
  window.EngineConstants = Object.freeze({
    RES_MULTIPLE: 16, MIN_SIDE: 144, MAX_SIDE: 1440,
    MIN_BITRATE: 80000, MAX_BITRATE: 2200000,
    DEFAULT_FPS_LOW: 12, DEFAULT_FPS_MID: 16, DEFAULT_FPS_HIGH: 24,
    MIN_SPEED: 0.25, MAX_SPEED: 3.0,
    MAX_CLIPS: 60, MIN_CLIP_LEN: 0.5, MAX_CLIP_LEN: 10,
    MAX_BATCH_FILES: 10, CONCURRENCY_MOBILE: 2,
    KEYFRAME_INTERVAL_SEC: 1, POSTER_QUALITY: 0.72,
    PHP_BASE: 'http://127.0.0.1:57249', ENGINE_VERSION: '1.0.0'
  });
}
