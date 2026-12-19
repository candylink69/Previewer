window.LibraryUI = (function () {
  const $ = id => document.getElementById(id);
  const L = () => window.App.library;

  async function load() {
    try {
      const folders = await window.EngineDB.getFolders();
      L().folders = folders;

      if (App.defaultFolderId == null && folders.length) {
        App.defaultFolderId = folders[0].id;
      }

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

    if (!folders.length) {
      cont.innerHTML = '<div class="empty-text">No folders yet.</div>';
      return;
    }

    const counts = {};
    (all || []).forEach(p => {
      counts[p.folderId] = (counts[p.folderId] || 0) + 1;
    });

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
          L().currentFolderId = fid;
          load();
        });
      }

      const delBtn = item.querySelector('[data-action="delete-folder"]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const folder = folders.find(f => f.id === fid);
          const ok = window.confirm
            ? window.confirm(`Delete folder "${folder ? folder.name : ''}" and all its previews?`)
            : true;
          if (!ok) return;
          try {
            await window.EngineDB.deleteFolder(fid);
            App.toast('Folder deleted', 'success');
            if (L().currentFolderId === fid) L().currentFolderId = null;
            load();
          } catch (e) {
            App.toast('Delete failed: ' + e.message, 'error');
          }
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
      const speed = meta.speed ? `${meta.speed}x` : '';
      return `
      <div class="preview-item" data-preview-id="${p.id}">
        <div class="preview-info">
          <div class="preview-name">${App.escapeHtml(p.name)}</div>
          <div class="preview-meta">${App.fmtSize(p.size)} · ${EngineTime.fmtTime(dur)}${res ? ' · ' + res : ''}${speed ? ' · ' + speed : ''}</div>
        </div>
        <div class="preview-actions">
          <button class="mini-btn open" data-action="play">Play</button>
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
          const ok = window.confirm ? window.confirm('Delete this preview?') : true;
          if (!ok) return;
          try {
            await window.EngineDB.deletePreview(pid);
            App.toast('Preview deleted', 'success');
            load();
          } catch (e) {
            App.toast('Delete failed: ' + e.message, 'error');
          }
        });
      }
    });
  }

  function init() {
    const topBack = $('libTopBackBtn');
    if (topBack) {
      topBack.addEventListener('click', () => {
        if (L().currentFolderId != null) {
          L().currentFolderId = null;
          load();
        } else {
          App.showScreen('home');
        }
      });
    }

    const backToFolders = $('libBackToFoldersBtn');
    if (backToFolders) {
      backToFolders.addEventListener('click', () => {
        L().currentFolderId = null;
        load();
      });
    }

    const newFolder = $('libNewFolderBtn');
    if (newFolder) {
      newFolder.addEventListener('click', () => {
        App.openFolderModal('create', null);
      });
    }
  }

  return { init, load };
})();
