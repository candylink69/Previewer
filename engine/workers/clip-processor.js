window.EngineClipProcessor = {
  processClip(params) { return window.EngineChunkWorker.processClip(params); },
  drawCover(ctx, video, cw, ch) { return window.EngineCanvasWorker.drawCover(ctx, video, cw, ch); },
  seek(video, t, baseUrl) { return window.EngineDecodeWorker.seek(video, t, baseUrl); }
};
