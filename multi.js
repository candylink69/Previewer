window.MultiUI = (function () {
  const $ = id => document.getElementById(id);
  const M = () => window.App.multi;

  function createJob(file) {
    return {
      id: 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      file,
      name: file.name,
      size: file.size,
      meta: null,
      settings: {
        skipStart: 2,
        skipEnd: 2,
        numClips: 10,
        clipDur: 1.5,
        quality: 30,
        speed: 1,
        format: 'webm',
        targetSizeMB: 0
      },
      status: 'loading',
      error: null,
      statusMessage: 'Loading video info...',
      progress: 0,
      processing: false,
      blob: null,
      filename: '',
      objectUrl: null,
      result: null,
      postFormat: 'webm',
      postSpeed: 1,
      postTarget: 0,
      postLoop: true
    };
  }

  function formatOptions(selected) {
    const f = selected || 'webm';
    return `
      <option value="webm"${f === 'webm' ? ' selected' : ''}>WebM (VP8/VP9)</option>
      <option value="mp4"${f === 'mp4' ? ' selected' : ''}>MP4 (H.264)</option>
      <option value="gif"${f === 'gif' ? ' selected' : ''}>GIF (Loop)</option>
    `;
  }

  function cardHTML(job) {
    const s = job.settings;
    const dur = job.meta ? EngineTime.fmtTime(job.meta.duration) : '...';
    const res = job.meta ? `${job.meta.width}×${job.meta.height}` : '...';

    return `
    <div class="multi-job" data-job-id="${job.id}">
      <div class="job-header">
        <div class="job-title">${App.escapeHtml(job.name)}</div>
        <button class="job-remove" data-action="remove">✕</button>
      </div>

      <div class="job-meta">
        <span class="meta-pill">Duration: <b data-meta="dur">${dur}</b></span>
        <span class="meta-pill">Size: <b>${App.fmtSize(job.size)}</b></span>
        <span class="meta-pill">Resolution: <b data-meta="res">${res}</b></span>
      </div>

      <div class="job-settings grid-2">
        <div class="field">
          <label>Start Skip (min)</label>
          <input type="number" data-field="skipStart" value="${s.skipStart}" min="0" step="0.5">
        </div>
        <div class="field">
          <label>End Skip (min)</label>
          <input type="number" data-field="skipEnd" value="${s.skipEnd}" min="0" step="0.5">
        </div>
        <div class="field">
          <label>Number of Clips</label>
          <input type="number" data-field="numClips" value="${s.numClips}" min="1" max="60">
        </div>
        <div class="field">
          <label>Clip Length (sec)</label>
          <input type="number" data-field="clipDur" value="${s.clipDur}" min="0.5" max="10" step="0.5">
        </div>
      </div>

      <div class="grid-2" style="margin-top:8px">
        <div class="field">
          <label>Output Format</label>
          <select data-field="format">${formatOptions(s.format)}</select>
        </div>
        <div class="field">
          <label>Target Size (MB, optional)</label>
          <input type="number" data-field="targetSizeMB" value="${s.targetSizeMB ? s.targetSizeMB : ''}" min="0" step="0.1" placeholder="Auto">
        </div>
      </div>

      <div class="quality-field">
        <label>Quality <span class="quality-label" data-quality-label></span></label>
        <input type="range" data-field="quality" min="1" max="100" value="${s.quality}">
      </div>

      <div class="quality-field">
        <label>Speed <span class="quality-label" data-speed-label></span></label>
        <input type="range" data-field="speed" min="0.25" max="3" step="0.25" value="${s.speed}">
      </div>

      <div class="summary-box" data-summary>Loading video info...</div>

      <button class="btn btn-primary job-generate" data-action="generate" disabled>⚡ Generate This Preview</button>

      <div class="progress-wrap" data-progress-wrap style="display:none">
        <div class="progress-bar-bg"><div class="progress-fill" data-progress-fill></div></div>
        <div class="status-text" data-status></div>
      </div>

      <div class="job-output" data-output style="display:none">
        <video class="video-preview" data-output-video controls playsinline preload="auto"></video>
        <div class="stats-grid">
          <div class="stat-box"><div class="val" data-out-size>—</div><div class="lbl">File Size</div></div>
          <div class="stat-box"><div class="val" data-out-dur>—</div><div class="lbl">Duration</div></div>
          <div class="stat-box"><div class="val" data-out-res>—</div><div class="lbl">Resolution</div></div>
        </div>

        <div class="post-options">
          <div class="post-title">Export / Convert Output</div>
          <div class="grid-2">
            <div class="field">
              <label>Format</label>
              <select data-post-field="format">${formatOptions(job.postFormat)}</select>
            </div>
            <div class="field">
              <label>Target Size (MB, optional)</label>
              <input type="number" data-post-field="targetSizeMB" min="0" step="0.1" placeholder="Auto">
            </div>
          </div>
          <div class="quality-field">
            <label>Extra Speed <span class="quality-label" data-post-speed-label>1.0x</span></label>
            <input type="range" data-post-field="speed" min="0.25" max="3" step="0.25" value="1">
          </div>
          <label class="check-row"><input type="checkbox" data-post-field="loop" checked> Loop preview</label>
          <button class="btn btn-secondary" data-action="apply-out">Apply / Convert Output</button>
          <div class="status-text" data-post-status></div>
        </div>

        <button class="btn btn-primary" data-action="save-lib">💾 Save to Library</button>
        <div class="btn-row">
          <button class="btn btn-secondary" data-action="download">⬇ Download</button>
          <button class="btn btn-secondary" data-action="share">📤 Share</button>
        </div>
      </div>
    </div>`;
  }

  function syncPostControls(job) {
    const card = document.querySelector(`.multi-job[data-job-id="${job.id}"]`);
    if (!card) return;
    const fmtSel = card.querySelector('[data-post-field="format"]');
    const targetInp = card.querySelector('[data-post-field="targetSizeMB"]');
    const speedInp = card.querySelector('[data-post-field="speed"]');
    const speedLbl = card.querySelector('[data-post-speed-label]');
    const loopChk = card.querySelector('[data-post-field="loop"]');
    const postStatus = card.querySelector('[data-post-status]');

    if (fmtSel) fmtSel.value = job.postFormat || 'webm';
    if (targetInp) targetInp.value = job.postTarget ? job.postTarget : '';
    if (speedInp) speedInp.value = String(job.postSpeed || 1);
    if (speedLbl) speedLbl.textContent = `${Number(job.postSpeed || 1).toFixed(2).replace(/\.00$/, '.0')}x`;
    if (loopChk) loopChk.checked = job.postLoop !== false;
    if (postStatus) { postStatus.className = 'status-text'; postStatus.textContent = ''; }

    const vid = card.querySelector('[data-output-video]');
    if (vid) vid.loop = job.postLoop !== false;
  }

  function updateCard(job) {
    const card = document.querySelector(`.multi-job[data-job-id="${job.id}"]`);
    if (!card) return;

    const durEl = card.querySelector('[data-meta="dur"]');
    const resEl = card.querySelector('[data-meta="res"]');
    if (durEl) durEl.textContent = job.meta ? EngineTime.fmtTime(job.meta.duration) : (job.status === 'error' ? 'Error' : '...');
    if (resEl) resEl.textContent = job.meta ? `${job.meta.width}×${job.meta.height}` : '...';

    const s = job.settings;
    const q = Number(s.quality) || 30;
    const dims = job.meta ? { w: job.meta.width, h: job.meta.height } : { w: 1280, h: 720 };

    let start = 0, end = 0, usable = 0, validDur = false, outDur = 0;
    const L = Math.max(0.5, Number(s.clipDur) || 0);
    const N = Math.max(1, Math.min(60, Math.round(Number(s.numClips) || 10)));

    if (job.meta) {
      const dur = job.meta.duration;
      start = (Number(s.skipStart) || 0) * 60;
      end = Math.max(0, dur - (Number(s.skipEnd) || 0) * 60);
      usable = end - start;
      validDur = usable > L + 0.5;
      outDur = validDur ? (N * L) / Math.max(0.25, Number(s.speed) || 1) : 0;
    }

    const format = s.format || 'webm';
    const est = format === 'gif'
      ? window.EngineQuality.resolveGif(dims.w, dims.h, s.targetSizeMB, outDur)
      : window.EngineQuality.resolve(q, dims.w, dims.h, {
          format,
          targetSizeMB: s.targetSizeMB,
          durationSec: outDur
        });

    const ql = card.querySelector('[data-quality-label]');
    if (ql) {
      if (format === 'gif') {
        ql.textContent = `GIF · ${est.cw}×${est.ch} · ${est.fps} fps` + (s.targetSizeMB ? ` · ~${s.targetSizeMB} MB` : '');
      } else {
        const estMB = outDur ? ` · ~${(est.bitrate * outDur / 8 / 1048576).toFixed(2)} MB` : '';
        ql.textContent = `${q}% · ${est.cw}×${est.ch} · ~${Math.round(est.bitrate / 1000)} kbps · ${est.fps} fps${estMB}`;
      }
    }

    const sl = card.querySelector('[data-speed-label]');
    if (sl) sl.textContent = `${Number(s.speed || 1).toFixed(2).replace(/\.00$/, '.0')}x`;

    const sum = card.querySelector('[data-summary]');
    if (sum) {
      if (!job.meta) {
        sum.textContent = job.status === 'error' ? ('❌ ' + (job.error || 'Load failed')) : 'Loading video info...';
      } else if (!validDur) {
        sum.innerHTML = '<b class="bad">Invalid range:</b> Skip values too large for this video.';
      } else {
        const sizeEst = s.targetSizeMB
          ? ` · Target ${s.targetSizeMB} MB`
          : (format !== 'gif' ? ` · ~${(est.bitrate * outDur / 8 / 1048576).toFixed(2)} MB` : '');
        sum.innerHTML =
          `Range: <b>${EngineTime.fmtTime(start)} – ${EngineTime.fmtTime(end)}</b> (${EngineTime.fmtTime(usable)} usable)<br>` +
          `Output: <b>${outDur.toFixed(1)}s</b> (${N} × ${L}s @ ${s.speed}x) · ${est.cw}×${est.ch} · ${format.toUpperCase()}${sizeEst}`;
      }
    }

    const genBtn = card.querySelector('[data-action="generate"]');
    if (genBtn) {
      genBtn.disabled = !job.meta || job.processing || M().processingAll;
      genBtn.textContent = job.processing ? '⏳ Generating...' : '⚡ Generate This Preview';
    }

    card.querySelectorAll('input[data-field], select[data-field]').forEach(inp => {
      inp.disabled = job.processing || M().processingAll;
    });

    const wrap = card.querySelector('[data-progress-wrap]');
    const fill = card.querySelector('[data-progress-fill]');
    const status = card.querySelector('[data-status]');
    if (wrap) wrap.style.display = (job.processing || (job.progress || 0) > 0) ? 'block' : 'none';
    if (fill) fill.style.width = Math.min(100, job.progress || 0).toFixed(1) + '%';
    if (status) {
      status.textContent = job.statusMessage || '';
      status.className = 'status-text' + ((job.statusMessage || '').startsWith('❌') ? ' err' : '');
    }

    const out = card.querySelector('[data-output]');
    if (out) out.style.display = job.blob ? 'block' : 'none';

    if (job.blob) {
      const vid = card.querySelector('[data-output-video]');
      if (vid) {
        if (job.result && job.result.poster) {
          if (vid.poster !== job.result.poster) vid.poster = job.result.poster;
        } else {
          vid.removeAttribute('poster');
        }
        if (job.objectUrl && vid.getAttribute('src') !== job.objectUrl) {
          vid.src = job.objectUrl;
          vid.load();
        }
        vid.loop = job.postLoop !== false;
      }

      const os = card.querySelector('[data-out-size]');
      const od = card.querySelector('[data-out-dur]');
      const or = card.querySelector('[data-out-res]');
      if (os) os.textContent = App.fmtSize(job.blob.size);
      if (od) od.textContent = job.result ? job.result.duration.toFixed(1) + 's' : '—';
      if (or) or.textContent = job.result ? `${job.result.width}×${job.result.height}` : '—';

      card.querySelectorAll('[data-output] button').forEach(b => {
        b.disabled = job.processing || M().processingAll;
      });
    }
  }

  async function applyJobOutput(job) {
    if (!job || !job.blob || job.processing) return;
    const card = document.querySelector(`.multi-job[data-job-id="${job.id}"]`);
    if (!card) return;
    const btn = card.querySelector('[data-action="apply-out"]');
    const status = card.querySelector('[data-post-status]');

    job.processing = true;
    if (btn) btn.disabled = true;
    if (status) { status.className = 'status-text'; status.textContent = 'Converting output...'; }

    try {
      const res = await window.PreviewerEngine.reencodeBlob(job.blob, {
        format: job.postFormat || 'webm',
        speed: job.postSpeed || 1,
        targetSizeMB: job.postTarget || 0,
        quality: job.settings.quality,
        sourceName: job.filename
      }, ({ percent, message }) => {
        if (status) status.textContent = message || ('Converting ' + Math.round(percent || 0) + '%');
      });

      if (job.objectUrl) { try { URL.revokeObjectURL(job.objectUrl); } catch (e) {} }
      job.result = res;
      job.blob = res.blob;
      job.filename = res.filename;
      job.objectUrl = URL.createObjectURL(res.blob);
      job.postFormat = res.format || job.postFormat;
      job.postSpeed = 1;
      job.postTarget = 0;
      job.processing = false;
      job.statusMessage = '✅ Converted: ' + (res.format || '').toUpperCase();

      updateCard(job);
      syncPostControls(job);
      if (status) {
        status.className = 'status-text';
        status.textContent = '✅ Converted · ' + App.fmtSize(res.blob.size);
      }
      App.toast('Output converted: ' + (res.format || '').toUpperCase(), 'success');
    } catch (err) {
      console.error(err);
      job.processing = false;
      if (status) { status.className = 'status-text err'; status.textContent = '❌ ' + (err.message || 'Convert failed'); }
      App.toast('Convert failed: ' + (err.message || 'Unknown'), 'error');
    } finally {
      job.processing = false;
      updateCard(job);
      updateButtons();
    }
  }

  function bindCard(job) {
    const card = document.querySelector(`.multi-job[data-job-id="${job.id}"]`);
    if (!card) return;

    function readField(inp) {
      if (inp.tagName === 'SELECT') return inp.value;
      const v = inp.valueAsNumber;
      return isNaN(v) ? 0 : v;
    }

    card.querySelectorAll('input[data-field], select[data-field]').forEach(inp => {
      const field = inp.dataset.field;
      const handler = () => {
        job.settings[field] = readField(inp);
        updateCard(job);
      };
      inp.addEventListener('input', handler);
      inp.addEventListener('change', handler);
    });

    card.querySelectorAll('input[data-post-field], select[data-post-field]').forEach(inp => {
      const field = inp.dataset.postField;
      const handler = () => {
        if (field === 'loop') job.postLoop = !!inp.checked;
        else if (field === 'speed') {
          job.postSpeed = isNaN(inp.valueAsNumber) ? 1 : inp.valueAsNumber;
          const lbl = card.querySelector('[data-post-speed-label]');
          if (lbl) lbl.textContent = `${Number(job.postSpeed).toFixed(2).replace(/\.00$/, '.0')}x`;
        } else if (field === 'targetSizeMB') {
          job.postTarget = isNaN(inp.valueAsNumber) ? 0 : inp.valueAsNumber;
        } else if (field === 'format') {
          job.postFormat = inp.value;
        }
        if (field === 'loop') {
          const vid = card.querySelector('[data-output-video]');
          if (vid) vid.loop = job.postLoop !== false;
        }
      };
      inp.addEventListener('input', handler);
      inp.addEventListener('change', handler);
    });

    const removeBtn = card.querySelector('[data-action="remove"]');
    if (removeBtn) removeBtn.addEventListener('click', () => removeJob(job));

    const genBtn = card.querySelector('[data-action="generate"]');
    if (genBtn) genBtn.addEventListener('click', () => processJob(job));

    const applyBtn = card.querySelector('[data-action="apply-out"]');
    if (applyBtn) applyBtn.addEventListener('click', () => applyJobOutput(job));

    const saveBtn = card.querySelector('[data-action="save-lib"]');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        if (!job.blob) return;
        App.openFolderModal('save', async (folderId) => {
          await window.EngineDB.savePreview(folderId, job.filename, job.blob, {
            duration: job.meta ? job.meta.duration : 0,
            previewDur: job.result ? job.result.duration : 0,
            clips: job.result ? job.result.clips : job.settings.numClips,
            clipLen: job.settings.clipDur,
            speed: job.result ? job.result.speed : job.settings.speed,
            quality: job.settings.quality,
            format: job.result ? job.result.format : job.settings.format,
            width: job.result ? job.result.width : 0,
            height: job.result ? job.result.height : 0,
            poster: job.result ? job.result.poster : ''
          });
          App.toast('Saved to library: ' + job.filename, 'success');
        });
      });
    }

    const dlBtn = card.querySelector('[data-action="download"]');
    if (dlBtn) {
      dlBtn.addEventListener('click', async () => {
        if (!job.blob) return;
        dlBtn.disabled = true;
        await App.downloadBlob(job.blob, job.filename);
        dlBtn.disabled = false;
      });
    }

    const shareBtn = card.querySelector('[data-action="share"]');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        if (!job.blob) return;
        if (!App.tryShare(job.blob, job.filename)) App.toast('Share not supported. Use Download.', 'error');
      });
    }

    updateCard(job);
  }

  function renderJobs() {
    const cont = $('mJobsList');
    if (!cont) return;
    if (!M().jobs.length) {
      cont.innerHTML = '<div class="empty-text">No videos selected. Tap "Add Videos" above (max 10).</div>';
      updateInfo(); updateButtons(); return;
    }
    cont.innerHTML = M().jobs.map(cardHTML).join('');
    M().jobs.forEach(bindCard);
    updateInfo(); updateButtons();
  }

  function updateInfo() {
    const el = $('mFileInfo');
    if (!el) return;
    if (!M().jobs.length) { el.style.display = 'none'; el.textContent = ''; }
    else { el.style.display = 'block'; el.textContent = `${M().jobs.length} / 10 videos selected`; }
  }

  function updateButtons() {
    const gen = $('mGenerateAllBtn'), clr = $('mClearAllBtn');
    const has = M().jobs.length > 0;
    const anyProcessing = M().processingAll || M().jobs.some(j => j.processing);
    const ready = M().jobs.filter(j => j.meta && !j.processing).length;
    if (gen) gen.disabled = !has || M().processingAll || ready === 0;
    if (clr) clr.disabled = !has || anyProcessing;
  }

  async function addFiles(list) {
    const files = Array.from(list || []);
    if (!files.length) return;
    const remaining = 10 - M().jobs.length;
    if (remaining <= 0) { App.toast('Maximum 10 videos allowed.', 'error'); return; }
    const accepted = files.slice(0, remaining);
    if (files.length > remaining) App.toast(`Only ${remaining} added (max 10 total).`, 'error');
    const jobs = accepted.map(createJob);
    M().jobs.push(...jobs);
    renderJobs();

    for (const job of jobs) {
      try {
        const meta = await window.PreviewerEngine.loadMetadata(job.file);
        if (!M().jobs.includes(job)) continue;
        job.meta = meta;
        job.status = 'ready';
        job.statusMessage = 'Ready to generate';
        job.error = null;
        updateCard(job);
      } catch (err) {
        if (!M().jobs.includes(job)) continue;
        job.meta = null;
        job.status = 'error';
        job.error = err.message;
        job.statusMessage = '❌ ' + err.message;
        updateCard(job);
      }
    }
    updateInfo(); updateButtons();
  }

  function removeJob(job) {
    if (M().processingAll || job.processing) { App.toast('Wait for processing to finish.', 'error'); return; }
    if (job.objectUrl) { try { URL.revokeObjectURL(job.objectUrl); } catch (e) {} }
    M().jobs = M().jobs.filter(j => j.id !== job.id);
    renderJobs();
  }

  async function processJob(job) {
    if (!job || job.processing || !job.meta) return;
    job.processing = true;
    job.progress = 1;
    job.statusMessage = 'Preparing...';
    updateCard(job);

    try {
      const res = await window.PreviewerEngine.generate(job.file, job.settings, ({ percent, message }) => {
        job.progress = percent || 0;
        job.statusMessage = message || 'Processing...';
        updateCard(job);
      });

      if (job.objectUrl) { try { URL.revokeObjectURL(job.objectUrl); } catch (e) {} }
      job.result = res;
      job.blob = res.blob;
      job.filename = res.filename;
      job.objectUrl = URL.createObjectURL(res.blob);
      job.progress = 100;
      job.statusMessage = '✅ Preview generated!';
      job.postFormat = res.format || job.settings.format || 'webm';
      job.postSpeed = 1;
      job.postTarget = 0;
      job.postLoop = true;
      job.processing = false;

      updateCard(job);
      syncPostControls(job);
    } catch (err) {
      console.error(err);
      job.processing = false;
      job.progress = 0;
      job.statusMessage = '❌ ' + (err.message || 'Generation failed');
      updateCard(job);
      App.toast('Failed: ' + job.name, 'error');
    } finally {
      updateButtons();
    }
  }

  async function generateAll() {
    if (M().processingAll || !M().jobs.length) return;
    const list = M().jobs.filter(j => j.meta && !j.processing);
    if (!list.length) { App.toast('No ready videos to process.', 'error'); return; }
    M().processingAll = true;
    updateButtons();
    M().jobs.forEach(updateCard);
    const bs = $('mBatchStatus');
    if (bs) bs.textContent = 'Batch started...';
    await App.requestWakeLock();
    for (let i = 0; i < list.length; i++) {
      const job = list[i];
      if (bs) bs.textContent = `Processing ${i + 1}/${list.length}: ${job.name}`;
      await processJob(job);
    }
    M().processingAll = false;
    if (bs) bs.textContent = 'Batch complete.';
    App.releaseWakeLock();
    renderJobs();
  }

  function clearAll() {
    if (M().processingAll || M().jobs.some(j => j.processing)) { App.toast('Wait for processing to finish.', 'error'); return; }
    M().jobs.forEach(j => { if (j.objectUrl) try { URL.revokeObjectURL(j.objectUrl); } catch (e) {} });
    M().jobs = [];
    if ($('mBatchStatus')) $('mBatchStatus').textContent = '';
    renderJobs();
  }

  function init() {
    const fileInput = $('mFileInput');
    if (fileInput) {
      fileInput.addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    }
    const genAll = $('mGenerateAllBtn');
    const clrAll = $('mClearAllBtn');
    if (genAll) genAll.addEventListener('click', generateAll);
    if (clrAll) clrAll.addEventListener('click', clearAll);
    renderJobs();
  }

  return { init, renderJobs, updateInfo, updateButtons };
})();
