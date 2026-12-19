window.EnginePhpBridge = (function () {
  function getBase() {
    const C = window.EngineConstants || {};
    return (C.PHP_BASE || 'http://127.0.0.1:57249').replace(/\/+$/, '');
  }

  function getSaveUrls() {
    const base = getBase();
    return [base + '/server/save.php', base + '/save.php'];
  }

  function getCheckUrls() {
    const base = getBase();
    return [
      base + '/server/check.php',
      base + '/check.php',
      base + '/server/save.php?mode=status',
      base + '/save.php?mode=status'
    ];
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const opts = Object.assign({}, options || {});
      if (controller) opts.signal = controller.signal;

      const to = setTimeout(() => {
        if (done) return;
        done = true;
        try { if (controller) controller.abort(); } catch (e) {}
        reject(new Error('Request timeout'));
      }, timeoutMs || 30000);

      fetch(url, opts).then(res => {
        if (done) return;
        done = true;
        clearTimeout(to);
        resolve(res);
      }).catch(err => {
        if (done) return;
        done = true;
        clearTimeout(to);
        reject(err);
      });
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        resolve(s.split(',')[1] || '');
      };
      fr.onerror = () => reject(fr.error || new Error('Read failed'));
      fr.readAsDataURL(blob);
    });
  }

  async function uploadBinary(blob, filename) {
    const urls = getSaveUrls();
    let lastErr = null;
    for (const url of urls) {
      try {
        const target = url + '?mode=binary&filename=' + encodeURIComponent(filename) + '&t=' + Date.now();
        const res = await fetchWithTimeout(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: blob
        }, 60000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.error) || 'PHP binary save failed');
        return data;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Binary upload failed');
  }

  async function uploadChunks(blob, filename, chunkSize) {
    chunkSize = chunkSize || (512 * 1024);
    const urls = getSaveUrls();
    const token = 'up_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
    const total = Math.max(1, Math.ceil(blob.size / chunkSize));
    let chosen = null;

    for (const url of urls) {
      try {
        const pingUrl = url + '?mode=chunk_init&filename=' + encodeURIComponent(filename) + '&token=' + token;
        const res = await fetchWithTimeout(pingUrl, { method: 'GET' }, 10000);
        if (res.ok) {
          const j = await res.json();
          if (j && j.ok) { chosen = url; break; }
        }
      } catch (e) {}
    }
    if (!chosen) throw new Error('Chunk upload endpoint not reachable');

    let lastResult = null;
    for (let i = 0; i < total; i++) {
      const start = i * chunkSize;
      const end = Math.min(blob.size, start + chunkSize);
      const slice = blob.slice(start, end);
      const partUrl = chosen
        + '?mode=chunk_part&token=' + encodeURIComponent(token)
        + '&index=' + i
        + '&total=' + total
        + '&filename=' + encodeURIComponent(filename);

      const res = await fetchWithTimeout(partUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice
      }, 60000);

      if (!res.ok) throw new Error('Chunk ' + i + ' HTTP ' + res.status);
      const j = await res.json();
      if (!j || !j.ok) throw new Error((j && j.error) || ('Chunk ' + i + ' failed'));
      lastResult = j;
      if (j.done) return j;
    }
    return lastResult || { ok: true, path: chosen };
  }

  async function uploadBase64(blob, filename) {
    const base64 = await blobToBase64(blob);
    const urls = getSaveUrls();
    let lastErr = null;
    for (const url of urls) {
      try {
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, base64 })
        }, 60000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.error) || 'PHP base64 save failed');
        return data;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Base64 upload failed');
  }

  async function saveToGallery(blob, filename) {
    // 1) Binary (fastest, low memory)
    try {
      return await uploadBinary(blob, filename);
    } catch (e1) {
      if (window.EngineLogger) window.EngineLogger.warn('Binary upload failed:', e1.message);
    }

    // 2) Chunk upload for larger files
    try {
      if (blob.size > 1 * 1024 * 1024) {
        return await uploadChunks(blob, filename);
      }
    } catch (e2) {
      if (window.EngineLogger) window.EngineLogger.warn('Chunk upload failed:', e2.message);
    }

    // 3) Base64 JSON fallback
    return await uploadBase64(blob, filename);
  }

  async function checkServer() {
    const urls = getCheckUrls();
    for (const url of urls) {
      try {
        const res = await fetchWithTimeout(url, { method: 'GET' }, 8000);
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          return Object.assign({ ok: true, endpoint: url }, data);
        }
      } catch (e) {}
    }
    return { ok: false, error: 'PHP server not reachable' };
  }

  return { saveToGallery, checkServer, blobToBase64 };
})();
