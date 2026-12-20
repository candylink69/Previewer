const CACHE_NAME = 'previewer-v1.1.0';

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './favicon.png',
  './app.js',
  './single.js',
  './multi.js',
  './library.js',
  './db.js',
  './download.js',
  './processor.js',

  './engine/engine.js',
  './engine/core/constants.js',
  './engine/core/codec.js',
  './engine/core/quality.js',
  './engine/core/scheduler.js',
  './engine/workers/decode-worker.js',
  './engine/workers/canvas-worker.js',
  './engine/workers/encode-worker.js',
  './engine/workers/chunk-worker.js',
  './engine/workers/clip-processor.js',
  './engine/pipeline/timeline.js',
  './engine/pipeline/webm-muxer.js',
  './engine/pipeline/mp4-muxer.js',
  './engine/pipeline/gif-encoder.js',
  './engine/pipeline/muxer.js',
  './engine/pipeline/frame-store.js',
  './engine/pipeline/assembler.js',
  './engine/storage/idb-engine.js',
  './engine/storage/opfs-engine.js',
  './engine/storage/php-bridge.js',
  './engine/utils/constants.js',
  './engine/utils/time.js',
  './engine/utils/bitrate.js',
  './engine/utils/logger.js',
  './engine/utils/event-bus.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
    })
  );
});
