// Legacy bridge: old PreviewerDB API -> new EngineDB
window.PreviewerDB = (function () {
  function engine() {
    if (!window.EngineDB) throw new Error('EngineDB not loaded');
    return window.EngineDB;
  }

  return {
    init() { return engine().init(); },
    getFolders() { return engine().getFolders(); },
    async getFolder(id) {
      if (typeof engine().getFolder === 'function') {
        return engine().getFolder(id);
      }
      const folders = await engine().getFolders();
      return folders.find(f => f.id === id) || null;
    },
    createFolder(name) { return engine().createFolder(name); },
    getAllPreviews() { return engine().getAllPreviews(); },
    getPreviewsByFolder(folderId) { return engine().getPreviewsByFolder(folderId); },
    getPreview(id) { return engine().getPreview(id); },
    savePreview(folderId, name, blob, meta) {
      return engine().savePreview(folderId, name, blob, meta);
    },
    deletePreview(id) { return engine().deletePreview(id); },
    deleteFolder(id) { return engine().deleteFolder(id); }
  };
})();
