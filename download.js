// Legacy bridge: old PreviewerDownload API -> EnginePhpBridge + fallback
window.PreviewerDownload = (function () {
  function isWebView() {
    const ua = navigator.userAgent || '';
    return /wv/i.test(ua) || location.protocol === 'file:';
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error || new Error('Read failed'));
      fr.readAsDataURL(blob);
    });
  }

  function triggerAnchor(url, filename, revoke) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'preview.webm';
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { a.remove(); } catch (e) {}
      if (revoke) {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }
    }, 15000);
  }

  async function exportBlob(blob, filename) {
    // 1) PHP bridge (direct to Movies/Previewer)
    try {
      if (window.EnginePhpBridge && window.EnginePhpBridge.saveToGallery) {
        const res = await window.EnginePhpBridge.saveToGallery(blob, filename);
        if (res && res.ok) return { method: 'php', res };
      }
    } catch (e) {}

    // 2) WebView: data URL anchor
    try {
      if (isWebView()) {
        const dataUrl = await blobToDataUrl(blob);
        triggerAnchor(dataUrl, filename, false);
        return { method: 'data-url' };
      }

      // 3) Desktop/normal browser: blob anchor
      const url = URL.createObjectURL(blob);
      triggerAnchor(url, filename, true);
      return { method: 'blob-anchor' };
    } catch (e) {
      return { method: 'failed', error: e.message };
    }
  }

  async function exportViaDataUrl(blob, filename) {
    const dataUrl = await blobToDataUrl(blob);
    triggerAnchor(dataUrl, filename, false);
    return { method: 'data-url' };
  }

  function tryShare(blob, filename) {
    try {
      if (!navigator.share) return false;
      const file = new File([blob], filename, { type: blob.type || 'video/webm' });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
      const p = navigator.share({ files: [file], title: filename });
      if (p && p.catch) p.catch(() => {});
      return true;
    } catch (e) {
      return false;
    }
  }

  return { exportBlob, exportViaDataUrl, tryShare, isWebView };
})();
