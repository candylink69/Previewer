window.EngineWebMMuxer = (function () {
  function concat(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], offset);
      offset += arrays[i].length;
    }
    return out;
  }

  function writeVintSize(size) {
    size = Math.max(0, Math.floor(size));
    if (size < 0x7F) return new Uint8Array([0x80 | size]);
    if (size < 0x3FFF) return new Uint8Array([0x40 | (size >> 8), size & 0xFF]);
    if (size < 0x1FFFFF) return new Uint8Array([0x20 | (size >> 16), (size >> 8) & 0xFF, size & 0xFF]);
    if (size < 0x0FFFFFFF) {
      return new Uint8Array([
        0x10 | (size >> 24),
        (size >> 16) & 0xFF,
        (size >> 8) & 0xFF,
        size & 0xFF
      ]);
    }
    const arr = new Uint8Array(8);
    arr[0] = 0x01;
    let v = size;
    for (let i = 7; i >= 1; i--) {
      arr[i] = v & 0xFF;
      v = Math.floor(v / 256);
    }
    return arr;
  }

  function el(id, payload) {
    const data = payload || new Uint8Array(0);
    return concat([new Uint8Array(id), writeVintSize(data.length), data]);
  }

  function u(num, len) {
    const arr = new Uint8Array(len);
    let v = Math.max(0, Math.floor(Number(num) || 0));
    for (let i = len - 1; i >= 0; i--) {
      arr[i] = v & 0xFF;
      v = Math.floor(v / 256);
    }
    return arr;
  }

  function f64(num) {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setFloat64(0, Number(num) || 0, false);
    return new Uint8Array(buf);
  }

  function str(s) {
    return new TextEncoder().encode(String(s));
  }

  class WebMMuxer {
    constructor(opts) {
      opts = opts || {};
      this.width = Math.max(2, Math.round(opts.width || 320));
      this.height = Math.max(2, Math.round(opts.height || 180));
      this.muxCodec = opts.muxCodec || 'V_VP8';
      this.fps = Number(opts.fps) || 16;
      this.declaredDurationMs = Number(opts.durationMs) || 0;

      this.clusters = [];
      this.currentBlocks = [];
      this.currentClusterTimeMs = null;
      this.lastTimestampMs = 0;
      this.hasChunks = false;
    }

    _flushCluster() {
      if (!this.currentBlocks.length) return;
      const timeBytes = el([0xE7], u(this.currentClusterTimeMs, 4));
      const payload = concat([timeBytes, ...this.currentBlocks]);
      this.clusters.push(el([0x1F, 0x43, 0xB6, 0x75], payload));
      this.currentBlocks = [];
    }

    addChunk(input, relativeMs, isKey) {
      let data = null;
      if (input instanceof Uint8Array) data = input;
      else if (input && input.data instanceof Uint8Array) data = input.data;
      else if (input && typeof input.copyTo === 'function') {
        data = new Uint8Array(input.byteLength);
        input.copyTo(data);
      }
      if (!data || !data.length) return;

      let ms = Math.max(0, Math.round(Number(relativeMs) || 0));
      if (this.hasChunks && ms < this.lastTimestampMs) ms = this.lastTimestampMs;

      if (
        this.currentClusterTimeMs === null ||
        ms - this.currentClusterTimeMs > 12000 ||
        (isKey && this.currentBlocks.length > 0 && ms - this.currentClusterTimeMs >= 500)
      ) {
        this._flushCluster();
        this.currentClusterTimeMs = ms;
      }

      let rel = ms - this.currentClusterTimeMs;
      if (rel > 32767) rel = 32767;
      if (rel < -32768) rel = -32768;

      const header = new Uint8Array(4);
      header[0] = 0x81; // TrackNumber 1 as VINT
      header[1] = (rel >> 8) & 0xFF;
      header[2] = rel & 0xFF;
      header[3] = isKey ? 0x80 : 0x00;

      const block = el([0xA3], concat([header, data]));
      this.currentBlocks.push(block);

      this.lastTimestampMs = ms;
      this.hasChunks = true;
    }

    finalize(durationMsOverride) {
      this._flushCluster();

      const durationMs = Number(durationMsOverride) || this.declaredDurationMs
        || (this.lastTimestampMs + Math.round(1000 / (this.fps || 16)));

      const ebmlHeader = el([0x1A, 0x45, 0xDF, 0xA3], concat([
        el([0x42, 0x86], u(1, 1)),        // EBMLVersion
        el([0x42, 0xF7], u(1, 1)),        // EBMLReadVersion
        el([0x42, 0xF2], u(4, 1)),        // EBMLMaxIDLength
        el([0x42, 0xF3], u(8, 1)),        // EBMLMaxSizeLength
        el([0x42, 0x82], str('webm')),    // DocType
        el([0x42, 0x87], u(4, 1)),        // DocTypeVersion
        el([0x42, 0x85], u(2, 1))         // DocTypeReadVersion
      ]));

      const info = el([0x15, 0x49, 0xA9, 0x66], concat([
        el([0x2A, 0xD7, 0xB1], u(1000000, 4)), // TimecodeScale (1ms)
        el([0x44, 0x89], f64(durationMs)),      // Duration
        el([0x4D, 0x80], str('PreviewerEngine')),
        el([0x57, 0x41], str('PreviewerEngine'))
      ]));

      const videoElem = el([0xE0], concat([
        el([0xB0], u(this.width, 2)),   // PixelWidth
        el([0xBA], u(this.height, 2))   // PixelHeight
      ]));

      const trackChildren = [
        el([0xD7], u(1, 1)),            // TrackNumber
        el([0x73, 0xC5], u(1, 1)),      // TrackUID
        el([0x83], u(1, 1)),            // TrackType = video
        el([0x86], str(this.muxCodec))  // CodecID
      ];

      if (this.fps && this.fps > 0) {
        const ns = Math.round(1e9 / this.fps);
        trackChildren.push(el([0x23, 0xE3, 0x83], u(ns, 4))); // DefaultDuration
      }

      trackChildren.push(videoElem);

      const trackEntry = el([0xAE], concat(trackChildren)); // ✅ TrackEntry = 0xAE
      const tracks = el([0x16, 0x54, 0xAE, 0x6B], trackEntry);

      const segmentPayload = concat([info, tracks, ...this.clusters]);
      const segment = el([0x18, 0x53, 0x80, 0x67], segmentPayload);

      return new Blob([ebmlHeader, segment], { type: 'video/webm' });
    }
  }

  return { WebMMuxer };
})();
