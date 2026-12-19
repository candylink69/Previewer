window.EngineMP4Muxer = (function () {
  const te = new TextEncoder();

  function u16(v) {
    return new Uint8Array([(v >> 8) & 255, v & 255]);
  }
  function u32(v) {
    v = Math.max(0, v) >>> 0;
    return new Uint8Array([
      (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255
    ]);
  }
  function str(s) { return te.encode(String(s)); }
  function concat(arrs) {
    let total = 0;
    for (let i = 0; i < arrs.length; i++) total += arrs[i].length;
    const out = new Uint8Array(total);
    let o = 0;
    for (let i = 0; i < arrs.length; i++) { out.set(arrs[i], o); o += arrs[i].length; }
    return out;
  }
  function box(type, ...children) {
    const payload = concat(children.filter(Boolean));
    const t = typeof type === 'string' ? str(type).slice(0, 4) : type;
    return concat([u32(8 + payload.length), t, payload]);
  }
  function fullbox(type, version, flags, ...children) {
    const vf = u32(((version & 255) << 24) | (flags & 0xFFFFFF));
    return box(type, vf, ...children);
  }

  const MATRIX = concat([
    u32(0x00010000), u32(0), u32(0),
    u32(0), u32(0x00010000), u32(0),
    u32(0), u32(0), u32(0x40000000)
  ]);

  class MP4Muxer {
    constructor(opts) {
      opts = opts || {};
      this.width = Math.max(2, Math.round(opts.width || 320));
      this.height = Math.max(2, Math.round(opts.height || 180));
      this.fps = Number(opts.fps) || 24;
      this.durationMs = Number(opts.durationMs) || 0;
      this.avcC = opts.avcC
        ? (opts.avcC instanceof Uint8Array ? opts.avcC : new Uint8Array(opts.avcC))
        : null;
      this.samples = [];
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
      this.samples.push({
        data,
        timestampUs: Math.max(0, Math.round((Number(relativeMs) || 0) * 1000)),
        isKey: !!isKey
      });
    }

    finalize(durationMsOverride) {
      if (!this.avcC) throw new Error('MP4 muxing requires H.264 decoder config (avcC)');
      if (!this.samples.length) throw new Error('No samples to mux');

      const samples = this.samples.slice().sort((a, b) => a.timestampUs - b.timestampUs);
      const baseTs = samples[0].timestampUs;
      for (const s of samples) s.ts = Math.max(0, s.timestampUs - baseTs);

      const n = samples.length;
      const frameDurUs = Math.max(1000, Math.round(1e6 / this.fps));
      const declaredUs = Math.round((Number(durationMsOverride) || this.durationMs || 0) * 1000);
      const deltas = new Uint32Array(n);

      for (let i = 0; i < n; i++) {
        if (i < n - 1) {
          let d = samples[i + 1].ts - samples[i].ts;
          if (d <= 0) d = frameDurUs;
          deltas[i] = Math.max(1, d);
        } else {
          let d = declaredUs > samples[i].ts ? (declaredUs - samples[i].ts) : frameDurUs;
          if (d <= 0) d = frameDurUs;
          deltas[i] = Math.max(1, d);
        }
      }

      let totalSampleUs = 0;
      for (let i = 0; i < n; i++) totalSampleUs += deltas[i];
      const totalUs = Math.max(declaredUs || 0, totalSampleUs);

      // stts runs
      const sttsEntries = [];
      let runCount = 1, runDelta = deltas[0];
      for (let i = 1; i < n; i++) {
        if (deltas[i] === runDelta) runCount++;
        else { sttsEntries.push([runCount, runDelta]); runCount = 1; runDelta = deltas[i]; }
      }
      sttsEntries.push([runCount, runDelta]);

      // stss
      const syncSamples = [];
      for (let i = 0; i < n; i++) if (samples[i].isKey) syncSamples.push(i + 1);
      if (!syncSamples.length || syncSamples[0] !== 1) syncSamples.unshift(1);

      const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));

      const makeMoov = (chunkOffset) => {
        const avc1 = box('avc1',
          new Uint8Array(6),
          u16(1),
          u16(0), u16(0), u32(0), u32(0), u32(0),
          u16(this.width), u16(this.height),
          u32(0x00480000), u32(0x00480000),
          u32(0),
          u16(1),
          new Uint8Array(32),
          u16(0x0018),
          new Uint8Array([0xFF, 0xFF]),
          box('avcC', this.avcC)
        );

        const stsd = fullbox('stsd', 0, 0, u32(1), avc1);
        const stts = fullbox('stts', 0, 0, concat([
          u32(sttsEntries.length),
          ...sttsEntries.map(([c, d]) => concat([u32(c), u32(d)]))
        ]));
        const stss = fullbox('stss', 0, 0, concat([
          u32(syncSamples.length),
          ...syncSamples.map(s => u32(s))
        ]));
        const stsc = fullbox('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1));
        const stsz = fullbox('stsz', 0, 0, concat([
          u32(0), u32(n),
          ...samples.map(s => u32(s.data.length))
        ]));
        const stco = fullbox('stco', 0, 0, u32(1), u32(chunkOffset));
        const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco);

        const vmhd = fullbox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0));
        const url = fullbox('url ', 0, 1);
        const dref = fullbox('dref', 0, 0, u32(1), url);
        const dinf = box('dinf', dref);
        const minf = box('minf', vmhd, dinf, stbl);

        const mdhd = fullbox('mdhd', 0, 0,
          u32(0), u32(0), u32(1000000), u32(totalUs), u16(0x55C4), u16(0)
        );
        const hdlr = fullbox('hdlr', 0, 0,
          u32(0), str('vide'), u32(0), u32(0), u32(0), str('VideoHandler\0')
        );
        const mdia = box('mdia', mdhd, hdlr, minf);

        const movieDuration = Math.max(1, Math.round(totalUs / 1000));
        const tkhd = fullbox('tkhd', 0, 3,
          u32(0), u32(0), u32(1), u32(0), u32(movieDuration),
          u32(0), u32(0),
          u16(0), u16(0), u16(0), u16(0),
          MATRIX,
          u32(this.width << 16), u32(this.height << 16)
        );
        const trak = box('trak', tkhd, mdia);

        const mvhd = fullbox('mvhd', 0, 0,
          u32(0), u32(0), u32(1000), u32(movieDuration),
          u32(0x00010000), u16(0x0100), u16(0),
          u32(0), u32(0),
          MATRIX,
          u32(0), u32(0), u32(0), u32(0), u32(0), u32(0),
          u32(2)
        );

        return box('moov', mvhd, trak);
      };

      const moovPlaceholder = makeMoov(0);
      const mdatDataOffset = ftyp.length + moovPlaceholder.length + 8;
      const moov = makeMoov(mdatDataOffset);
      const mdat = box('mdat', concat(samples.map(s => s.data)));

      return new Blob([ftyp, moov, mdat], { type: 'video/mp4' });
    }
  }

  return { MP4Muxer };
})();
