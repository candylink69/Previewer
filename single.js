window.SingleUI = (function () {
  const $ = id => document.getElementById(id);
  const S = () => window.App.single;

  function settings() {
    return {
      skipStart: parseFloat($('sSkipStart').value) || 0,
      skipEnd: parseFloat($('sSkipEnd').value) || 0,
      numClips: parseInt($('sNumClips').value, 10) || 10,
      clipDur: parseFloat($('sClipDur').value) || 2,
      quality: parseInt($('sQuality').value, 10) || 30,
      speed: parseFloat($('sSpeed').value) || 1
    };
  }

  function updateSummary() {
    const s = settings();
    const st = S();

    const qLabel = $('sQualityLabel');
    const sLabel = $('sSpeedLabel');
    const sum = $('sSummary');

    const dims = st.meta ? { w: st.meta.width, h: st.meta.height } : { w: 1280, h: 720 };
    const est = window.EngineQuality.resolve(s.quality, dims.w, dims.h);

    if (qLabel) {
      qLabel.textContent = `${s.quality}% · ${est.cw}×${est.ch} · ~${Math.round(est.bitrate / 1000)} kbps · ${est.fps} fps`;
    }
    if (sLabel) {
      sLabel.textContent = `${Number(s.speed).toFixed(2).replace(/\.00$/, '.0')}x`;
    }

    if (!sum) return;

    if (!st.meta) {
      sum.textContent = 'Select a video to calculate preview range.';
      return;
    }

    const dur = st.meta.duration;
    const start = s.skipStart * 60;
    const end = Math.max(0, dur - s.skipEnd * 60);
    const usable = end - start;
    const L = Math.max(0.5, s.clipDur);

    if (usable <= L + 0.5) {
      sum.innerHTML = '<b class="bad">Invalid range:</b> Skip values too large for this video.';
      return;
    }

    const N = Math.max(1, Math.min(60, Math.round(s.numClips)));
    const outDur = (N * L) / Math.max(0.25, s.speed);

    sum.innerHTML =
      `Range: <b>${EngineTime.fmtTime(start)} – ${EngineTime.fmtTime(end)}</b> (${EngineTime.fmtTime(usable)} usable)<br>` +
      `Output: <b>${outDur.toFixed(1)}s</b> (${N} × ${L}s @ ${s.speed}x) · ${est.cw}×${est.ch}, No Audio`;
  }

  async function onFileChange(e) {
    const f = e.target.files && e.target.files[0];
    if (!f || S().processing) return;

    const st = S();
    const token = ++st.loadToken;

    st.file = f;
    st.meta = null;
    st.blob = null;
    st.result = null;
    st.filename = '';

    $('sGenerateBtn').disabled = true;
    $('sOutputCard').style.display = 'none';
    $('sProgressWrap').style.display = 'none';
    $('sFileInfo').style.display = 'block';
    $('sFileName').textContent = 'Loading metadata...';

    try {
      const meta = await window.PreviewerEngine.loadMetadata(f);
      if (token !== st.loadToken) return;

      st.meta = meta;
      $('sFileName').textContent = f.name;
      $('sFileDur').textContent = EngineTime.fmtTime(meta.duration);
      $('sFileSize').textContent = App.fmtSize(f.size);
      $('sFileRes').textContent = `${meta.width}×${meta.height}`;

      $('sGenerateBtn').disabled = false;
      $('sProgressWrap').style.display = 'block';
      $('sProgressFill').style.width = '0%';
      $('sStatusText').className = 'status-text';
      $('sStatusText').textContent = 'Video ready. Adjust settings and tap Generate.';
      updateSummary();
    } catch (err) {
      if (token !== st.loadToken) return;
      st.meta = null;
      $('sFileName').textContent = '❌ ' + err.message;
      $('sGenerateBtn').disabled = true;
      updateSummary();
    }
  }

  async function generate() {
    const st = S();
    if (!st.file || st.processing) return;

    st.processing = true;
    $('sGenerateBtn').disabled = true;
    $('sOutputCard').style.display = 'none';
    $('sProgressWrap').style.display = 'block';
    $('sProgressFill').style.width = '1%';
    $('sStatusText').className = 'status-text';
    $('sStatusText').textContent = 'Preparing preview engine...';

    await App.requestWakeLock();

    try {
      const res = await window.PreviewerEngine.generate(st.file, settings(), ({ percent, message }) => {
        $('sProgressFill').style.width = Math.min(100, percent || 0).toFixed(1) + '%';
        if (message) $('sStatusText').textContent = message;
      });

      if (st.objectUrl) {
        try { URL.revokeObjectURL(st.objectUrl); } catch (e) {}
      }

      st.result = res;
      st.blob = res.blob;
      st.filename = res.filename;
      st.objectUrl = URL.createObjectURL(res.blob);

      const vid = $('sPreviewVideo');
      if (vid) {
        if (res.poster) vid.poster = res.poster;
        else vid.removeAttribute('poster');
        vid.src = st.objectUrl;
        vid.load();
      }

      $('sOutSize').textContent = App.fmtSize(res.blob.size);
      $('sOutDur').textContent = res.duration.toFixed(1) + 's';
      $('sOutRes').textContent = `${res.width}×${res.height}`;

      $('sOutputCard').style.display = 'block';
      $('sProgressFill').style.width = '100%';
      $('sStatusText').textContent = '✅ Preview generated successfully!';
      $('sOutputCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      console.error(err);
      $('sStatusText').className = 'status-text err';
      $('sStatusText').textContent = '❌ ' + (err.message || 'Generation failed');
    } finally {
      st.processing = false;
      $('sGenerateBtn').disabled = !st.file || !st.meta;
      App.releaseWakeLock();
    }
  }

  function init() {
    const fileInput = $('sFileInput');
    if (fileInput) {
      fileInput.addEventListener('change', e => {
        onFileChange(e);
        e.target.value = '';
      });
    }

    ['sSkipStart', 'sSkipEnd', 'sNumClips', 'sClipDur', 'sQuality', 'sSpeed'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('input', updateSummary);
    });

    const genBtn = $('sGenerateBtn');
    if (genBtn) genBtn.addEventListener('click', generate);

    const saveBtn = $('sSaveLibBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const st = S();
        if (!st.blob) return;
        App.openFolderModal('save', async (folderId) => {
          const s = settings();
          await window.EngineDB.savePreview(folderId, st.filename, st.blob, {
            duration: st.meta ? st.meta.duration : 0,
            previewDur: st.result ? st.result.duration : 0,
            clips: st.result ? st.result.clips : s.numClips,
            clipLen: s.clipDur,
            speed: s.speed,
            quality: s.quality,
            width: st.result ? st.result.width : 0,
            height: st.result ? st.result.height : 0
          });
          App.toast('Saved to library: ' + st.filename, 'success');
        });
      });
    }

    const dlBtn = $('sDownloadBtn');
    if (dlBtn) {
      dlBtn.addEventListener('click', async () => {
        const st = S();
        if (!st.blob) return;
        const btn = $('sDownloadBtn');
        btn.disabled = true;
        await App.downloadBlob(st.blob, st.filename);
        btn.disabled = false;
      });
    }

    const shareBtn = $('sShareBtn');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        const st = S();
        if (!st.blob) return;
        if (!App.tryShare(st.blob, st.filename)) {
          App.toast('Share not supported. Use Download.', 'error');
        }
      });
    }

    const regenBtn = $('sRegenBtn');
    if (regenBtn) {
      regenBtn.addEventListener('click', () => {
        $('sOutputCard').style.display = 'none';
        $('sStatusText').className = 'status-text';
        $('sStatusText').textContent = 'Adjust settings above and tap Generate again.';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    updateSummary();
  }

  return { init, updateSummary };
})();
