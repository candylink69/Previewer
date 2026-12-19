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
      speed: parseFloat($('sSpeed').value) || 1,
      format: $('sFormat') ? $('sFormat').value : 'webm',
      targetSizeMB: $('sTargetSizeMB') ? (parseFloat($('sTargetSizeMB').value) || 0) : 0
    };
  }

  function updateSummary() {
    const s = settings();
    const st = S();
    const dims = st.meta ? { w: st.meta.width, h: st.meta.height } : { w: 1280, h: 720 };

    const start = s.skipStart * 60;
    const dur = st.meta ? st.meta.duration : 0;
    const end = dur ? Math.max(0, dur - s.skipEnd * 60) : 0;
    const usable = dur ? (end - start) : 0;
    const L = Math.max(0.5, s.clipDur);
    const N = Math.max(1, Math.min(60, Math.round(s.numClips)));
    const validDur = dur && usable > L + 0.5;
    const outDur = validDur ? ((N * L) / Math.max(0.25, s.speed)) : 0;

    const est = s.format === 'gif'
      ? window.EngineQuality.resolveGif(dims.w, dims.h, s.targetSizeMB, outDur)
      : window.EngineQuality.resolve(s.quality, dims.w, dims.h, {
          format: s.format,
          targetSizeMB: s.targetSizeMB,
          durationSec: outDur
        });

    const qLabel = $('sQualityLabel');
    if (qLabel) {
      if (s.format === 'gif') {
        qLabel.textContent = `GIF · ${est.cw}×${est.ch} · ${est.fps} fps` + (s.targetSizeMB ? ` · ~${s.targetSizeMB} MB` : '');
      } else {
        const estMB = outDur ? ` · ~${(est.bitrate * outDur / 8 / 1048576).toFixed(2)} MB` : '';
        qLabel.textContent = `${s.quality}% · ${est.cw}×${est.ch} · ~${Math.round(est.bitrate / 1000)} kbps · ${est.fps} fps${estMB}`;
      }
    }

    const sLabel = $('sSpeedLabel');
    if (sLabel) sLabel.textContent = `${Number(s.speed).toFixed(2).replace(/\.00$/, '.0')}x`;

    const sum = $('sSummary');
    if (!sum) return;

    if (!st.meta) {
      sum.textContent = 'Select a video to calculate preview range.';
      return;
    }
    if (!validDur) {
      sum.innerHTML = '<b class="bad">Invalid range:</b> Skip values too large for this video.';
      return;
    }

    const sizeEst = s.targetSizeMB
      ? ` · Target ${s.targetSizeMB} MB`
      : (s.format !== 'gif' ? ` · ~${(est.bitrate * outDur / 8 / 1048576).toFixed(2)} MB` : '');

    sum.innerHTML =
      `Range: <b>${EngineTime.fmtTime(start)} – ${EngineTime.fmtTime(end)}</b> (${EngineTime.fmtTime(usable)} usable)<br>` +
      `Output: <b>${outDur.toFixed(1)}s</b> (${N} × ${L}s @ ${s.speed}x) · ${est.cw}×${est.ch} · ${s.format.toUpperCase()}${sizeEst}`;
  }

  function syncPostControls(res) {
    const fmt = (res && res.format) || (settings().format) || 'webm';
    if ($('sOutFormat')) $('sOutFormat').value = fmt;
    if ($('sOutSpeed')) $('sOutSpeed').value = '1';
    if ($('sOutSpeedLabel')) $('sOutSpeedLabel').textContent = '1.0x';
    if ($('sOutTargetSizeMB')) $('sOutTargetSizeMB').value = '';
    if ($('sOutLoop')) $('sOutLoop').checked = true;
    if ($('sPreviewVideo')) $('sPreviewVideo').loop = true;
    if ($('sOutStatus')) { $('sOutStatus').className = 'status-text'; $('sOutStatus').textContent = ''; }
  }

  async function onFileChange(e) {
    const f = e.target.files && e.target.files[0];
    if (!f || S().processing) return;
    const st = S();
    const token = ++st.loadToken;
    st.file = f; st.meta = null; st.blob = null; st.result = null; st.filename = '';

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

      if (st.objectUrl) { try { URL.revokeObjectURL(st.objectUrl); } catch (e) {} }
      st.result = res;
      st.blob = res.blob;
      st.filename = res.filename;
      st.objectUrl = URL.createObjectURL(res.blob);

      const vid = $('sPreviewVideo');
      if (vid) {
        if (res.poster) vid.poster = res.poster;
        else vid.removeAttribute('poster');
        vid.loop = true;
        vid.src = st.objectUrl;
        vid.load();
      }

      $('sOutSize').textContent = App.fmtSize(res.blob.size);
      $('sOutDur').textContent = res.duration.toFixed(1) + 's';
      $('sOutRes').textContent = `${res.width}×${res.height}`;

      $('sOutputCard').style.display = 'block';
      $('sProgressFill').style.width = '100%';
      $('sStatusText').textContent = '✅ Preview generated successfully!';
      syncPostControls(res);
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

  async function applyOutput() {
    const st = S();
    if (!st.blob) return;
    const btn = $('sApplyOutBtn');
    const status = $('sOutStatus');
    const format = $('sOutFormat').value;
    const speed = parseFloat($('sOutSpeed').value) || 1;
    const targetSizeMB = parseFloat($('sOutTargetSizeMB').value) || 0;

    btn.disabled = true;
    status.className = 'status-text';
    status.textContent = 'Converting output...';

    try {
      const res = await window.PreviewerEngine.reencodeBlob(st.blob, {
        format,
        speed,
        targetSizeMB,
        quality: settings().quality,
        sourceName: st.filename
      }, ({ percent, message }) => {
        status.textContent = message || ('Converting ' + Math.round(percent || 0) + '%');
      });

      if (st.objectUrl) { try { URL.revokeObjectURL(st.objectUrl); } catch (e) {} }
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
        vid.loop = $('sOutLoop') ? $('sOutLoop').checked : true;
      }

      $('sOutSize').textContent = App.fmtSize(res.blob.size);
      $('sOutDur').textContent = res.duration.toFixed(1) + 's';
      $('sOutRes').textContent = `${res.width}×${res.height}`;
      syncPostControls(res);
      status.textContent = '✅ Converted to ' + res.format.toUpperCase() + ' · ' + App.fmtSize(res.blob.size);
      App.toast('Output converted: ' + res.format.toUpperCase(), 'success');
    } catch (err) {
      console.error(err);
      status.className = 'status-text err';
      status.textContent = '❌ ' + (err.message || 'Convert failed');
      App.toast('Convert failed: ' + (err.message || 'Unknown'), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function init() {
    const fileInput = $('sFileInput');
    if (fileInput) {
      fileInput.addEventListener('change', e => { onFileChange(e); e.target.value = ''; });
    }
    ['sSkipStart', 'sSkipEnd', 'sNumClips', 'sClipDur', 'sQuality', 'sSpeed', 'sFormat', 'sTargetSizeMB'].forEach(id => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', updateSummary);
        el.addEventListener('change', updateSummary);
      }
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
            speed: st.result ? st.result.speed : s.speed,
            quality: s.quality,
            format: st.result ? st.result.format : s.format,
            width: st.result ? st.result.width : 0,
            height: st.result ? st.result.height : 0,
            poster: st.result ? st.result.poster : ''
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
        dlBtn.disabled = true;
        await App.downloadBlob(st.blob, st.filename);
        dlBtn.disabled = false;
      });
    }

    const shareBtn = $('sShareBtn');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        const st = S();
        if (!st.blob) return;
        if (!App.tryShare(st.blob, st.filename)) App.toast('Share not supported. Use Download.', 'error');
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

    const outSpeed = $('sOutSpeed');
    const outSpeedLabel = $('sOutSpeedLabel');
    if (outSpeed && outSpeedLabel) {
      outSpeed.addEventListener('input', () => {
        const v = parseFloat(outSpeed.value) || 1;
        outSpeedLabel.textContent = `${v.toFixed(2).replace(/\.00$/, '.0')}x`;
      });
    }

    const outLoop = $('sOutLoop');
    if (outLoop) {
      outLoop.addEventListener('change', () => {
        const vid = $('sPreviewVideo');
        if (vid) vid.loop = outLoop.checked;
      });
    }

    const applyBtn = $('sApplyOutBtn');
    if (applyBtn) applyBtn.addEventListener('click', applyOutput);

    updateSummary();
  }

  return { init, updateSummary };
})();
