Previewer-APK/
├── index.html              # Main UI entry (Home, Single, Multi, Library)
├── style.css               # Saara UI/CSS (dark neon theme)
├── favicon.png             # App icon 
├── app.js                  # Core helpers / nav / download / modal / init
├── single.js               # Single Video UI logic
├── multi.js                # Multi Video isolated queue logic
├── library.js              # Library folders/previews UI logic
├── db.js                   # Legacy bridge -> EngineDB # Old DB layer (can be merged into engine/storage)
├── download.js             # Legacy bridge -> EnginePhpBridge # Download logic (uses php-bridge)
├── processor.js            # Legacy bridge -> PreviewerEngine
│
├── engine/
│   ├── engine.js             # Engine Facade (main thread coordinator)
│   ├── core/
│   │   ├── constants.js      # Fixed configs (16-multiple, fade timings)
│   │   ├── codec.js          # Codec selection (VP8/VP9/H264), hardware hints
│   │   ├── quality.js        # 1-100 quality → resolution + bitrate mapping
│   │   └── scheduler.js      # Worker Pool + Ordered Result Cache
│   ├── workers/
│   │   ├── decode-worker.js   # VideoDecoder + demux (WebCodecs)
│   │   ├── canvas-worker.js   # OffscreenCanvas rendering + transitions
│   │   ├── encode-worker.js   # VideoEncoder + mux (WebCodecs)
│   │   ├── chunk-worker.js    # Per-clip segment processing
│   │   └── clip-processor.js
│   ├── pipeline/
│   │   ├── timeline.js        # Skip start/end → evenly spaced timestamps
│   │   ├── webm-muxer.js
│   │   ├── muxer.js           # WebM/MP4 muxing (mp4-muxer / webm-muxer)
│   │   ├── frame-store.js     # Frame/Chunk temporary storage
│   │   ├── assembler.js       # Ordered clips merging (sequence order)
│   │   ├── mp4-muxer.js
│   │   └── gif-encoder.js
│   ├── storage/
│   │   ├── idb-engine.js      # IndexedDB for previews/folders
│   │   ├── opfs-engine.js     # OPFS streaming for large temp files
│   │   └── php-bridge.js      # PHP server communication (save/download)
│   └── utils/
│       ├── constants.js
│       ├── time.js            # mm:ss formatting, timestamp math
│       ├── bitrate.js         # Bitrate calculation (resolution-aware)
│       ├── logger.js          # Console logging (toggleable)
│       └── event-bus.js       # Cross-worker communication
│
└── server/                    # HopWeb PHP Environment
    ├── save.php               # Direct save to Movies/Previewer/
    ├── check.php
    ├── background.php         # Background task heartbeat (optional)
    └── manifest.json          # PHP routes/config
