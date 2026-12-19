window.EngineCanvasWorker = (function () {
  function create(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(w));
    canvas.height = Math.max(2, Math.round(h));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }
    return { canvas, ctx, width: canvas.width, height: canvas.height };
  }

  function drawCover(ctx, video, cw, ch) {
    if (!ctx || !video) return;
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (!vw || !vh || video.readyState < 2) return;

    const vAspect = vw / vh;
    const cAspect = cw / ch;
    let sx = 0, sy = 0, sw = vw, sh = vh;

    if (vAspect > cAspect) {
      sw = vh * cAspect;
      sx = (vw - sw) / 2;
    } else if (vAspect < cAspect) {
      sh = vw / cAspect;
      sy = (vh - sh) / 2;
    }

    try {
      ctx.globalAlpha = 1;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, cw, ch);
    } catch (e) {}
  }

  function frameDataUrl(canvas, quality) {
    try { return canvas.toDataURL('image/jpeg', quality == null ? 0.72 : quality); }
    catch (e) { return ''; }
  }

  return { create, drawCover, frameDataUrl };
})();
