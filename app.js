(function () {
  const $ = id => document.getElementById(id);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  window.App = {
    screens: ['home', 'single', 'multi', 'library'],
    currentScreen: 'home',
    defaultFolderId: null,
    wakeLock: null,
    folderModalState: { mode: null, callback: null },
    libraryModal: { videoObjectUrl: null, modalPreview: null },

    single: { file: null, meta: null, blob: null, filename: '', objectUrl: null, result: null, processing: false, loadToken: 0 },
    multi: { jobs: [], processingAll: false },
    library: { folders: [], currentFolderId: null },

    fmtSize(b) {
      if (b == null || isNaN(b)) return '—';
      return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1024).toFixed(0) + ' KB';
    },
    escapeHtml(s) {
      return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    safeBaseName(n) {
      return String(n || 'video').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'video';
    },
    toast(msg, type = 'info') {
      const cont = $('toastContainer');
      if (!cont) return;
      const el = document.createElement('div');
      el.className = 'toast ' + (type || 'info');
      el.textContent = msg;
      cont.appendChild(el);
      setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 350); }, 3800);
    },
    async requestWakeLock() {
      try {
        if (navigator.wakeLock && navigator.wakeLock.request) {
          this.wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch (e) {}
    },
    releaseWakeLock() {
      try { if (this.wakeLock) this.wakeLock.release(); } catch (e) {}
      this.wakeLock = null;
    },

    async fallbackDownload(blob, filename) {
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(blob);
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); } catch (e) {} }, 15000);
    },

    async downloadBlob(blob, filename) {
      if (!blob) return false;
      try {
        if (window.EnginePhpBridge && window.EnginePhpBridge.saveToGallery) {
          const res = await window.EnginePhpBridge.saveToGallery(blob, filename);
          if (res && res.ok) {
            this.toast('Saved to Gallery: ' + (res.path || filename), 'success');
            return true;
          }
        }
      } catch (err) {
        console.warn('PHP save failed:', err);
      }
      try {
        await this.fallbackDownload(blob, filename);
        this.toast('Download triggered (fallback). Check Downloads.', 'info');
        return true;
      } catch (e2) {
        this.toast('Download failed: ' + (e2.message || 'Unknown'), 'error');
        return false;
      }
    },

    tryShare(blob, filename) {
      try {
        if (!navigator.share) return false;
        const file = new File([blob], filename, { type: blob.type || 'video/webm' });
        if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
        const p = navigator.share({ files: [file], title: filename });
        if (p && p.catch) p.catch(() => {});
        return true;
      } catch (e) { return false; }
    },

    // ---------- Navigation + History ----------
    applyScreen(name) {
      this.currentScreen = name;
      this.screens.forEach(s => {
        const el = $('screen-' + s);
        if (el) el.classList.toggle('active', s === name);
      });
      if (name === 'single' && window.SingleUI) window.SingleUI.updateSummary();
      if (name === 'multi' && window.MultiUI) { window.MultiUI.updateInfo(); window.MultiUI.updateButtons(); }
      if (name === 'library' && window.LibraryUI) window.LibraryUI.load();
      window.scrollTo(0, 0);
    },

    applyState(st) {
      st = st || { screen: 'home' };
      if (st.screen === 'library' && st.folderId != null) {
        this.library.currentFolderId = st.folderId;
      } else if (st.screen === 'library') {
        this.library.currentFolderId = null;
      }
      this.applyScreen(st.screen || 'home');
    },

    navigateTo(name, extra) {
      const state = Object.assign({ screen: name }, extra || {});
      try { history.pushState(state, ''); } catch (e) {}
      this.applyState(state);
    },

    internalBack() {
      if (history.state && history.state.screen && history.state.screen !== 'home') {
        history.back();
        return;
      }
      if (this.currentScreen !== 'home') {
        history.back();
        return;
      }
    },

    // ---------- Folder Modal ----------
    openFolderModal(mode, callback) {
      this.folderModalState = { mode: mode || 'save', callback: callback || null };
      const title = $('folderModalTitle');
      const createBtn = $('folderModalCreate');
      const input = $('newFolderInput');
      const listEl = $('folderModalList');
      const divider = $('folderModalDivider');
      if (title) title.textContent = mode === 'create' ? 'Create New Folder' : 'Save to Library';
      if (createBtn) createBtn.textContent = mode === 'create' ? 'Create Folder' : 'Create & Save';
      if (input) input.value = '';
      if (listEl && divider) {
        listEl.style.display = mode === 'create' ? 'none' : 'flex';
        divider.style.display = mode === 'create' ? 'none' : 'block';
      }
      this.renderFolderModalList();
      const modal = $('folderModal');
      if (modal) modal.classList.remove('hidden');
    },
    closeFolderModal() {
      const modal = $('folderModal');
      if (modal) modal.classList.add('hidden');
      this.folderModalState = { mode: null, callback: null };
    },
    async renderFolderModalList() {
      const listEl = $('folderModalList');
      if (!listEl) return;
      try {
        const folders = await window.EngineDB.getFolders();
        this.library.folders = folders;
        if (!folders.length) { listEl.innerHTML = '<div class="empty-text">No folders yet. Create one below.</div>'; return; }
        listEl.innerHTML = folders.map(f => `<button class="folder-option" data-folder-id="${f.id}">📁 ${this.escapeHtml(f.name)}</button>`).join('');
        listEl.querySelectorAll('[data-folder-id]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const fid = Number(btn.dataset.folderId);
            const cb = this.folderModalState.callback;
            const mode = this.folderModalState.mode;
            this.closeFolderModal();
            if (mode === 'save' && cb) {
              try { await cb(fid); } catch (e) { this.toast('Save failed: ' + e.message, 'error'); }
            }
          });
        });
      } catch (e) {
        listEl.innerHTML = '<div class="empty-text">Error loading folders.</div>';
      }
    },
    async createFolderFromModal() {
      const input = $('newFolderInput');
      const name = (input && input.value || '').trim();
      if (!name) { this.toast('Enter folder name', 'error'); return; }
      try {
        const id = await window.EngineDB.createFolder(name);
        const mode = this.folderModalState.mode;
        const cb = this.folderModalState.callback;
        this.closeFolderModal();
        if (mode === 'save') { if (cb) await cb(id); }
        else {
          this.toast('Folder created: ' + name, 'success');
          if (this.currentScreen === 'library' && window.LibraryUI) window.LibraryUI.load();
        }
      } catch (e) { this.toast('Folder error: ' + e.message, 'error'); }
    },

    // ---------- Video Modal ----------
    detectFormat(name, blob, meta) {
      if (meta && meta.format) return meta.format;
      const n = String(name || '').toLowerCase();
      if (n.endsWith('.gif')) return 'gif';
      if (n.endsWith('.mp4')) return 'mp4';
      if (n.endsWith('.webm')) return 'webm';
      const t = String((blob && blob.type) || '').toLowerCase();
      if (t.includes('gif')) return 'gif';
      if (t.includes('mp4')) return 'mp4';
      return 'webm';
    },

    openVideoModal(preview) {
      if (!preview || !preview.blob) return;
      this.libraryModal.modalPreview = preview;
      if (this.libraryModal.videoObjectUrl) {
        try { URL.revokeObjectURL(this.libraryModal.videoObjectUrl); } catch (e) {}
      }
      this.libraryModal.videoObjectUrl = URL.createObjectURL(preview.blob);

      const title = $('videoModalTitle');
      const player = $('videoModalPlayer');
      if (title) title.textContent = preview.name || 'Preview';
      if (player) {
        if (preview.meta && preview.meta.poster) player.poster = preview.meta.poster;
        else player.removeAttribute('poster');
        player.loop = true;
        player.src = this.libraryModal.videoObjectUrl;
        player.load();
      }

      const fmt = this.detectFormat(preview.name, preview.blob, preview.meta);
      if ($('vmFormat')) $('vmFormat').value = fmt;
      if ($('vmSpeed')) $('vmSpeed').value = '1';
      if ($('vmSpeedLabel')) $('vmSpeedLabel').textContent = '1.0x';
      if ($('vmTargetSizeMB')) $('vmTargetSizeMB').value = '';
      if ($('vmLoop')) $('vmLoop').checked = true;
      if ($('vmStatus')) { $('vmStatus').className = 'status-text'; $('vmStatus').textContent = ''; }

      const modal = $('videoModal');
      if (modal) modal.classList.remove('hidden');
    },

    closeVideoModal() {
      const player = $('videoModalPlayer');
      if (player) {
        try { player.pause(); } catch (e) {}
        try { player.removeAttribute('src'); player.load(); } catch (e) {}
      }
      if (this.libraryModal.videoObjectUrl) {
        try { URL.revokeObjectURL(this.libraryModal.videoObjectUrl); } catch (e) {}
        this.libraryModal.videoObjectUrl = null;
      }
      this.libraryModal.modalPreview = null;
      const modal = $('videoModal');
      if (modal) modal.classList.add('hidden');
    },

    async init() {
      try { history.replaceState({ screen: 'home' }, ''); } catch (e) {}
      window.addEventListener('popstate', (e) => {
        this.applyState(e.state || { screen: 'home' });
      });

      qsa('[data-nav]').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.nav;
          if (target === 'library') this.navigateTo('library');
          else this.navigateTo(target);
        });
      });

      qsa('[data-back="home"]').forEach(btn => {
        btn.addEventListener('click', () => this.internalBack());
      });

      const fCancel = $('folderModalCancel');
      const fCreate = $('folderModalCreate');
      if (fCancel) fCancel.addEventListener('click', () => this.closeFolderModal());
      if (fCreate) fCreate.addEventListener('click', () => this.createFolderFromModal());

      const vClose = $('videoModalClose');
      const vDl = $('videoModalDownload');
      if (vClose) vClose.addEventListener('click', () => this.closeVideoModal());
      if (vDl) {
        vDl.addEventListener('click', async () => {
          if (this.libraryModal.modalPreview) {
            await this.downloadBlob(this.libraryModal.modalPreview.blob, this.libraryModal.modalPreview.name);
          }
        });
      }

      if (window.SingleUI) window.SingleUI.init();
      if (window.MultiUI) window.MultiUI.init();
      if (window.LibraryUI) window.LibraryUI.init();

      try {
        if (window.EngineDB) this.defaultFolderId = await window.EngineDB.init();
      } catch (e) {
        console.error(e);
        this.toast('Storage init error: ' + e.message, 'error');
      }

      if (window.EnginePhpBridge && window.EnginePhpBridge.checkServer) {
        window.EnginePhpBridge.checkServer().then(res => {
          if (!res || !res.ok) console.warn('PHP server not ready:', res);
        }).catch(() => {});
      }

      this.applyScreen('home');
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.App.init());
  } else {
    window.App.init();
  }
})();
