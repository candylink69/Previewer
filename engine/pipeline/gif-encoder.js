window.EngineGifEncoder = (function () {
  function createPalette() {
    const p = new Uint8Array(768);
    let i = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          p[i++] = Math.round(r * 51);
          p[i++] = Math.round(g * 51);
          p[i++] = Math.round(b * 51);
        }
      }
    }
    for (let k = 0; k < 40; k++) {
      const v = Math.round((k / 39) * 255);
      p[i++] = v; p[i++] = v; p[i++] = v;
    }
    return p;
  }

  function quantize(data, w, h) {
    const out = new Uint8Array(w * h);
    let p = 0;
    for (let i = 0; i < w * h; i++) {
      const r = data[p], g = data[p + 1], b = data[p + 2], a = data[p + 3];
      p += 4;
      if (a < 128) { out[i] = 0; continue; }
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (max - min <= 18) {
        out[i] = 216 + Math.min(39, Math.round(((r + g + b) / 3) / 255 * 39));
      } else {
        const ri = Math.min(5, Math.floor(r / 51.2));
        const gi = Math.min(5, Math.floor(g / 51.2));
        const bi = Math.min(5, Math.floor(b / 51.2));
        out[i] = ri * 36 + gi * 6 + bi;
      }
    }
    return out;
  }

  function lzwEncode(pixels, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const dict = new Map();
    let bitBuffer = 0, bitCount = 0;
    const out = [];

    function writeCode(code) {
      bitBuffer |= (code << bitCount);
      bitCount += codeSize;
      while (bitCount >= 8) {
        out.push(bitBuffer & 0xFF);
        bitBuffer >>= 8;
        bitCount -= 8;
      }
    }

    writeCode(clearCode);

    if (pixels.length === 0) {
      writeCode(eoiCode);
      if (bitCount > 0) out.push(bitBuffer & 0xFF);
    } else {
      let prefix = pixels[0] & 0xFF;
      for (let i = 1; i < pixels.length; i++) {
        const k = pixels[i] & 0xFF;
        const key = (prefix << 8) | k;
        if (dict.has(key)) {
          prefix = dict.get(key);
        } else {
          writeCode(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode);
            if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
            nextCode++;
          } else {
            writeCode(clearCode);
            dict.clear();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
          }
          prefix = k;
        }
      }
      writeCode(prefix);
      writeCode(eoiCode);
      if (bitCount > 0) out.push(bitBuffer & 0xFF);
    }

    const result = [minCodeSize];
    for (let i = 0; i < out.length; i += 255) {
      const chunk = out.slice(i, i + 255);
      result.push(chunk.length);
      for (let j = 0; j < chunk.length; j++) result.push(chunk[j]);
    }
    result.push(0);
    return new Uint8Array(result);
  }

  function concat(arrs) {
    let total = 0;
    for (let i = 0; i < arrs.length; i++) total += arrs[i].length;
    const out = new Uint8Array(total);
    let o = 0;
    for (let i = 0; i < arrs.length; i++) { out.set(arrs[i], o); o += arrs[i].length; }
    return out;
  }

  class GifEncoder {
    constructor(opts) {
      opts = opts || {};
      this.width = Math.max(2, Math.round(opts.width || 320));
      this.height = Math.max(2, Math.round(opts.height || 180));
      this.delayCs = Math.max(2, Math.round(opts.delayCs || 10));
      this.loop = opts.loop == null ? 0 : opts.loop;
      this.palette = createPalette();
      this.frameBlocks = [];
    }

    addFrame(canvasOrImageData, delayCs) {
      let img;
      if (canvasOrImageData && typeof canvasOrImageData.getContext === 'function') {
        const c = canvasOrImageData;
        const ctx = c.getContext('2d');
        img = ctx.getImageData(0, 0, c.width, c.height);
      } else {
        img = canvasOrImageData;
      }
      if (!img || !img.data) return;

      const indices = quantize(img.data, this.width, this.height);
      const delay = delayCs != null ? Math.max(2, Math.round(delayCs)) : this.delayCs;

      const gce = new Uint8Array([
        0x21, 0xF9, 0x04, 0x04,
        delay & 0xFF, (delay >> 8) & 0xFF,
        0x00, 0x00
      ]);

      const desc = new Uint8Array(10);
      desc[0] = 0x2C;
      desc[1] = 0; desc[2] = 0;
      desc[3] = 0; desc[4] = 0;
      desc[5] = this.width & 0xFF;
      desc[6] = (this.width >> 8) & 0xFF;
      desc[7] = this.height & 0xFF;
      desc[8] = (this.height >> 8) & 0xFF;
      desc[9] = 0x00;

      const lzw = lzwEncode(indices, 8);
      this.frameBlocks.push(concat([gce, desc, lzw]));
    }

    finalize() {
      const header = new TextEncoder().encode('GIF89a');
      const lsd = new Uint8Array(7);
      lsd[0] = this.width & 0xFF;
      lsd[1] = (this.width >> 8) & 0xFF;
      lsd[2] = this.height & 0xFF;
      lsd[3] = (this.height >> 8) & 0xFF;
      lsd[4] = 0xF7;
      lsd[5] = 0;
      lsd[6] = 0;

      const netscape = new Uint8Array([
        0x21, 0xFF, 0x0B,
        0x4E, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2E, 0x30,
        0x03, 0x01,
        this.loop & 0xFF, (this.loop >> 8) & 0xFF,
        0x00
      ]);

      const trailer = new Uint8Array([0x3B]);
      return new Blob(
        [header, lsd, this.palette, netscape, ...this.frameBlocks, trailer],
        { type: 'image/gif' }
      );
    }
  }

  return { GifEncoder };
})();
