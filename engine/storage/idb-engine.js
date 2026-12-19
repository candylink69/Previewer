window.EngineDB = (function () {
  const DB_NAME = 'PreviewerEngineDB';
  const DB_VERSION = 1;
  const LS_FOLDERS = 'prv_engine_folders_v1';
  const LS_PREVIEWS = 'prv_engine_previews_v1';

  let dbPromise = null;
  let useFallback = false;

  function lsGet(key, def) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : def; }
    catch (e) { return def; }
  }
  function lsSet(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

  function blobToDataUrl(blob) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(fr.error || new Error('Read failed'));
      fr.readAsDataURL(blob);
    });
  }
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    const m = (parts[0] || '').match(/:(.*?);/);
    const mime = m ? m[1] : 'video/webm';
    const bin = atob(parts[1] || '');
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { useFallback = true; reject(new Error('IndexedDB unavailable')); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (e) { useFallback = true; reject(e); return; }

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('folders')) {
          db.createObjectStore('folders', { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('previews')) {
          const ps = db.createObjectStore('previews', { keyPath: 'id', autoIncrement: true });
          ps.createIndex('folderId', 'folderId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { useFallback = true; reject(req.error || new Error('IndexedDB open error')); };
      req.onblocked = () => { useFallback = true; reject(new Error('IndexedDB blocked')); };
    });
    return dbPromise;
  }

  function txDone(tx) {
    return new Promise((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  }

  async function idbGetFolders() {
    const db = await openDB();
    const tx = db.transaction('folders', 'readonly');
    const req = tx.objectStore('folders').getAll();
    return new Promise((res, rej) => {
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => rej(req.error);
    });
  }
  async function idbCreateFolder(name) {
    const db = await openDB();
    const tx = db.transaction('folders', 'readwrite');
    const req = tx.objectStore('folders').add({ name, createdAt: Date.now() });
    const id = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    await txDone(tx);
    return id;
  }
  async function idbGetAllPreviews() {
    const db = await openDB();
    const tx = db.transaction('previews', 'readonly');
    const req = tx.objectStore('previews').getAll();
    return new Promise((res, rej) => {
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => rej(req.error);
    });
  }
  async function idbGetPreview(id) {
    const db = await openDB();
    const tx = db.transaction('previews', 'readonly');
    const req = tx.objectStore('previews').get(id);
    return new Promise((res, rej) => {
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  }
  async function idbSavePreview(record) {
    const db = await openDB();
    const tx = db.transaction('previews', 'readwrite');
    const req = tx.objectStore('previews').add(record);
    const id = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    await txDone(tx);
    return id;
  }
  async function idbUpdatePreview(id, patch) {
    const db = await openDB();
    const tx = db.transaction('previews', 'readwrite');
    const store = tx.objectStore('previews');
    const existing = await new Promise((res, rej) => {
      const r = store.get(id);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => rej(r.error);
    });
    if (!existing) { await txDone(tx); return null; }
    const updated = Object.assign({}, existing, patch);
    if (patch.blob) updated.size = patch.blob.size;
    store.put(updated);
    await txDone(tx);
    return updated;
  }
  async function idbDeletePreview(id) {
    const db = await openDB();
    const tx = db.transaction('previews', 'readwrite');
    tx.objectStore('previews').delete(id);
    await txDone(tx);
  }
  async function idbDeleteFolder(id) {
    const db = await openDB();
    const all = await idbGetAllPreviews();
    const del = all.filter(p => p.folderId === id);
    const tx = db.transaction(['previews', 'folders'], 'readwrite');
    const ps = tx.objectStore('previews');
    del.forEach(p => ps.delete(p.id));
    tx.objectStore('folders').delete(id);
    await txDone(tx);
  }

  async function getFolders() {
    if (!useFallback) { try { return await idbGetFolders(); } catch (e) { useFallback = true; } }
    return lsGet(LS_FOLDERS, []);
  }
  async function getFolder(id) {
    const fs = await getFolders();
    return fs.find(f => f.id === id) || null;
  }
  async function createFolder(name) {
    const clean = (name || '').trim();
    if (!clean) throw new Error('Folder name required');
    if (!useFallback) { try { return await idbCreateFolder(clean); } catch (e) { useFallback = true; } }
    const fs = lsGet(LS_FOLDERS, []);
    const id = Date.now() + Math.floor(Math.random() * 1000);
    fs.push({ id, name: clean, createdAt: Date.now() });
    lsSet(LS_FOLDERS, fs);
    return id;
  }
  async function getAllPreviews() {
    if (!useFallback) { try { return await idbGetAllPreviews(); } catch (e) { useFallback = true; } }
    const raw = lsGet(LS_PREVIEWS, []);
    return raw.map(it => Object.assign({}, it, {
      blob: it.dataUrl ? dataUrlToBlob(it.dataUrl) : new Blob([], { type: 'video/webm' })
    }));
  }
  async function getPreviewsByFolder(folderId) {
    const all = await getAllPreviews();
    return all.filter(p => p.folderId === folderId).sort((a, b) => (b.time || 0) - (a.time || 0));
  }
  async function getPreview(id) {
    if (!useFallback) { try { return await idbGetPreview(id); } catch (e) { useFallback = true; } }
    const raw = lsGet(LS_PREVIEWS, []);
    const it = raw.find(p => p.id === id);
    if (!it) return null;
    return Object.assign({}, it, {
      blob: it.dataUrl ? dataUrlToBlob(it.dataUrl) : new Blob([], { type: 'video/webm' })
    });
  }
  async function savePreview(folderId, name, blob, meta) {
    const base = {
      folderId,
      name: name || 'preview.webm',
      size: blob.size,
      meta: meta || {},
      time: Date.now()
    };
    if (!useFallback) {
      try { return await idbSavePreview(Object.assign({}, base, { blob })); }
      catch (e) { useFallback = true; }
    }
    const dataUrl = await blobToDataUrl(blob);
    const raw = lsGet(LS_PREVIEWS, []);
    const id = Date.now() + Math.floor(Math.random() * 1000);
    raw.push(Object.assign({}, base, { id, dataUrl }));
    try { lsSet(LS_PREVIEWS, raw); }
    catch (e) {
      while (raw.length > 1) {
        raw.shift();
        try { lsSet(LS_PREVIEWS, raw); break; } catch (_) {}
      }
    }
    return id;
  }
  async function updatePreview(id, patch) {
    if (!useFallback) {
      try { return await idbUpdatePreview(id, patch); }
      catch (e) { useFallback = true; }
    }
    const raw = lsGet(LS_PREVIEWS, []);
    const idx = raw.findIndex(p => p.id === id);
    if (idx < 0) return null;
    let rec = Object.assign({}, raw[idx]);
    if (patch.blob) {
      rec.dataUrl = await blobToDataUrl(patch.blob);
      rec.size = patch.blob.size;
      const p2 = Object.assign({}, patch);
      delete p2.blob;
      Object.assign(rec, p2);
    } else {
      Object.assign(rec, patch);
    }
    raw[idx] = rec;
    lsSet(LS_PREVIEWS, raw);
    return rec;
  }
  async function deletePreview(id) {
    if (!useFallback) { try { await idbDeletePreview(id); return; } catch (e) { useFallback = true; } }
    lsSet(LS_PREVIEWS, lsGet(LS_PREVIEWS, []).filter(p => p.id !== id));
  }
  async function deleteFolder(id) {
    if (!useFallback) { try { await idbDeleteFolder(id); return; } catch (e) { useFallback = true; } }
    lsSet(LS_FOLDERS, lsGet(LS_FOLDERS, []).filter(f => f.id !== id));
    lsSet(LS_PREVIEWS, lsGet(LS_PREVIEWS, []).filter(p => p.folderId !== id));
  }
  async function init() {
    let fs = await getFolders();
    if (!fs.length) { await createFolder('My Previews'); fs = await getFolders(); }
    const def = fs[0].id;
    const all = await getAllPreviews();
    const orphans = all.filter(p => p.folderId == null);
    if (orphans.length) {
      if (!useFallback) {
        try {
          const db = await openDB();
          const tx = db.transaction('previews', 'readwrite');
          const st = tx.objectStore('previews');
          orphans.forEach(p => {
            const rec = Object.assign({}, p, { folderId: def });
            st.put(rec);
          });
          await txDone(tx);
        } catch (e) {}
      } else {
        const raw = lsGet(LS_PREVIEWS, []);
        raw.forEach(p => { if (p.folderId == null) p.folderId = def; });
        lsSet(LS_PREVIEWS, raw);
      }
    }
    return def;
  }

  return {
    init,
    getFolders,
    getFolder,
    createFolder,
    getAllPreviews,
    getPreviewsByFolder,
    getPreview,
    savePreview,
    updatePreview,
    deletePreview,
    deleteFolder
  };
})();
