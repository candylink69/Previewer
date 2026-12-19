window.LibraryUI = (function () {
  const $ = id => document.getElementById(id);
  const L = () => window.App.library;

  async function load() {
    try {
      const folders = await window.EngineDB.getFolders();
      L().folders = folders;
      if (App.defaultFolderId == null && folders.length) App.defaultFolderId = folders[0].id;
      const all = await window.EngineDB.getAllPreviews();
      if (L().currentFolderId != null && !folders.some(f => f.id === L().currentFolderId)) {
        L().currentFolderId = null;
      }

      const fv = $('libFoldersView');
      const pv = $('libPreviewsView');
      const back = $('libBackToFoldersBtn');
      const crumb = $('libBreadcrumb');

      if (L().currentFolderId == null) {
        renderFolders(folders, all);
        if (fv) fv.classList.remove('hidden');
        if (pv) pv.classList.add('hidden');
        if (back) back.style.display = 'none';
        if (crumb) crumb.textContent = 'All Folders';
      } else {
        const folder = folders.find(f => f.id === L().currentFolderId);
        const previews = all
          .filter(p => p.folderId === L().currentFolderId)
          .sort((a, b) => (b.time || 0) - (a.time || 0));
        renderPreviews(previews);
        if (fv) fv.classList.add('hidden');
        if (pv) pv.classList.remove('hidden');
        if (back) back.style.display = 'inline-block';
        if (crumb) crumb.textContent = folder ? folder.name : 'Folder';
      }
    } catch (e) {
      console.error(e);
      App.toast('Library load error: ' + e.message, 'error');
    }
  }

  function renderFolders(folders, all) {
    const cont = $('libFoldersList');
    if (!cont) return;
    if (!folders.length) { cont.innerHTML = '<div class="empty-text">No folders yet.</div>'; return; }
    const counts = {};
    (all || []).forEach(p => { counts[p.folderId] = (counts[p.folderId] || 0) + 1; });

    cont.innerHTML = folders.map(f => {
      const count = counts[f.id] || 0;
      const isDef = f.id === App.defaultFolderId;
      return `
      <div class="folder-item" data-folder-id="${f.id}">
        <div class="folder-icon">📁</div>
        <div class="folder-info">
          <div class="folder-name">${App.escapeHtml(f.name)}</div>
          <div class="folder-meta">${count} preview${count === 1 ? '' : 's'}</div>
        </div>
        <div class="folder-actions">
          <button class="mini-btn open" data-action="open">Open</button>
          ${isDef ? '' : '<button class="mini-btn del" data-action="delete-folder">Delete</button>'}
        </div>
      </div>`;
    }).join('');

    cont.querySelectorAll('.folder-item').forEach(item => {
      const fid = Number(item.dataset.folderId);
      const openBtn = item.querySelector('[data-action="open"]');
      if (openBtn) {
        openBtn.addEventListener('click', () => {
          App.navigateTo('library', { folderId: fid });
        });
      }
      const delBtn = item.querySelector('[data-action="delete-folder"]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const folder = folders.find(f => f.id === fid);
          if (!window.confirm(`Delete folder "${folder ? folder.name : ''}" and all its previews?`)) return;
          try {
            await window.EngineDB.deleteFolder(fid);
            App.toast('Folder deleted', 'success');
            if (L().currentFolderId === fid) L().currentFolderId = null;
            load();
          } catch (e) { App.toast('Delete failed: ' + e.message, 'error'); }
        });
      }
    });
  }

  function renderPreviews(previews) {
    const cont = $('libPreviewsList');
    if (!cont) return;
    if (!previews || !previews.length) {
      cont.innerHTML = '<div class="empty-text">This folder is empty. Generate a preview and tap Save to Library.</div>';
      return;
    }

    cont.innerHTML = previews.map(p => {
      const meta = p.meta || {};
      const dur = meta.previewDur || meta.duration || 0;
      const res = (meta.width && meta.height) ? `${meta.width}×${meta.height}` : '';
      const fmt = (meta.format || '').toUpperCase();
      return `
      <div class="preview-item" data-preview-id="${p.id}">
        <div class="preview-info">
          <div class="preview-name">${App.escapeHtml(p.name)}</div>
          <div class="preview-meta">${App.fmtSize(p.size)} · ${EngineTime.fmtTime(dur)}${res ? ' · ' + res : ''}${fmt ? ' · ' + fmt : ''}</div>
        </div>
        <div class="preview-actions">
          <button class="mini-btn open" data-action="play">Edit</button>
          <button class="mini-btn save" data-action="download">⬇</button>
          <button class="mini-btn del" data-action="delete">Delete</button>
        </div>
      </div>`;
    }).join('');

    cont.querySelectorAll('.preview-item').forEach(item => {
      const pid = Number(item.dataset.previewId);
      const playBtn = item.querySelector('[data-action="play"]');
      if (playBtn) {
        playBtn.addEventListener('click', async () => {
          const preview = await window.EngineDB.getPreview(pid);
          if (preview) App.openVideoModal(preview);
        });
      }
      const dlBtn = item.querySelector('[data-action="download"]');
      if (dlBtn) {
        dlBtn.addEventListener('click', async () => {
          const preview = await window.EngineDB.getPreview(pid);
          if (!preview) return;
          dlBtn.disabled = true;
          await App.downloadBlob(preview.blob, preview.name);
          dlBtn.disabled = false;
        });
      }
      const delBtn = item.querySelector('[data-action="delete"]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (!window.confirm('Delete this preview?')) return;
          try {
            await window.EngineDB.deletePreview(pid);
            App.toast('Preview deleted', 'success');
            load();
          } catch (e) { App.toast('Delete failed: ' + e.message, 'error'); }
        });
      }
    });
  }

  function updateModalPreview(updated) {
    App.libraryModal.modalPreview = updated;
    if (App.libraryModal.videoObjectUrl) {
      try { URL.revokeObjectURL(App.libraryModal.videoObjectUrl); } catch (e) {}
    }
    App.libraryModal.videoObjectUrl = URL.createObjectURL(updated.blob);
    const p = $('videoModalPlayer');
    if (p) {
      if (updated.meta && updated.meta.poster) p.poster = updated.meta.poster;
      else p.removeAttribute('poster');
      p.loop = $('vmLoop') ? $('vmLoop').checked : true;
      p.src = App.libraryModal.videoObjectUrl;
      p.load();
    }
    const title = $('videoModalTitle');
    if (title) title.textContent = updated.name || 'Preview';
  }

  async function convertModal(saveAsNew) {
    const preview = App.libraryModal.modalPreview;
    if (!preview) return;
    const applyBtn = $('vmApplyBtn');
    const saveNewBtn = $('vmSaveAsNewBtn');
    const status = $('vmStatus');

    const format = $('vmFormat') ? $('vmFormat').value : 'webm';
    const speed = $('vmSpeed') ? (parseFloat($('vmSpeed').value) || 1) : 1;
    const targetSizeMB = $('vmTargetSizeMB') ? (parseFloat($('vmTargetSizeMB').value) || 0) : 0;

    if (applyBtn) applyBtn.disabled = true;
    if (saveNewBtn) saveNewBtn.disabled = true;
    if (status) { status.className = 'status-text'; status.textContent = 'Converting...'; }

    try {
      const res = await window.PreviewerEngine.reencodeBlob(preview.blob, {
        format,
        speed,
        targetSizeMB,
        quality: (preview.meta && preview.meta.quality) ? preview.meta.quality : 65,
        sourceName: preview.name
      }, ({ percent, message }) => {
        if (status) status.textContent = message || ('Converting ' + Math.round(percent || 0) + '%');
      });

      const newMeta = Object.assign({}, preview.meta || {}, {
        previewDur: res.duration,
        duration: (preview.meta && preview.meta.duration) ? preview.meta.duration : res.duration,
        speed: res.speed,
        format: res.format,
        width: res.width,
        height: res.height,
        quality: res.quality && res.quality.quality ? res.quality.quality : (preview.meta && preview.meta.quality),
        poster: res.poster || ''
      });

      const updated = Object.assign({}, preview, {
        blob: res.blob,
        name: res.filename,
        size: res.blob.size,
        meta: newMeta,
        time: Date.now()
      });

      if (saveAsNew) {
        const newId = await window.EngineDB.savePreview(preview.folderId, updated.name, updated.blob, updated.meta);
        updated.id = newId;
        App.toast('Saved as new preview', 'success');
      } else {
        await window.EngineDB.updatePreview(preview.id, {
          blob: updated.blob,
          name: updated.name,
          size: updated.size,
          meta: updated.meta,
          time: updated.time
        });
        App.toast('Preview updated', 'success');
      }

      updateModalPreview(updated);
      if ($('vmFormat')) $('vmFormat').value = res.format || format;
      if ($('vmSpeed')) $('vmSpeed').value = '1';
      if ($('vmSpeedLabel')) $('vmSpeedLabel').textContent = '1.0x';
      if ($('vmTargetSizeMB')) $('vmTargetSizeMB').value = '';
      if (status) { status.className = 'status-text'; status.textContent = '✅ ' + (res.format || '').toUpperCase() + ' · ' + App.fmtSize(res.blob.size); }
      load();
    } catch (err) {
      console.error(err);
      if (status) { status.className = 'status-text err'; status.textContent = '❌ ' + (err.message || 'Convert failed'); }
      App.toast('Convert failed: ' + (err.message || 'Unknown'), 'error');
    } finally {
      if (applyBtn) applyBtn.disabled = false;
      if (saveNewBtn) saveNewBtn.disabled = false;
    }
  }

  function init() {
    const topBack = $('libTopBackBtn');
    if (topBack) topBack.addEventListener('click', () => App.internalBack());

    const backToFolders = $('libBackToFoldersBtn');
    if (backToFolders) backToFolders.addEventListener('click', () => App.internalBack());

    const newFolder = $('libNewFolderBtn');
    if (newFolder) newFolder.addEventListener('click', () => App.openFolderModal('create', null));

    const vmLoop = $('vmLoop');
    if (vmLoop) {
      vmLoop.addEventListener('change', () => {
        const p = $('videoModalPlayer');
        if (p) p.loop = vmLoop.checked;
      });
    }

    const vmSpeed = $('vmSpeed');
    const vmSpeedLabel = $('vmSpeedLabel');
    if (vmSpeed && vmSpeedLabel) {
      vmSpeed.addEventListener('input', () => {
        const v = parseFloat(vmSpeed.value) || 1;
        vmSpeedLabel.textContent = `${v.toFixed(2).replace(/\.00$/, '.0')}x`;
      });
    }

    const vmApply = $('vmApplyBtn');
    if (vmApply) vmApply.addEventListener('click', () => convertModal(false));

    const vmSaveNew = $('vmSaveAsNewBtn');
    if (vmSaveNew) vmSaveNew.addEventListener('click', () => convertModal(true));
  }

  return { init, load };
})();
