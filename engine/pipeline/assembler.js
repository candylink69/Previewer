window.EngineAssembler = (function () {
  function assemble(clipResults, options) {
    options = options || {};
    const clips = (clipResults || [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => (a.index || 0) - (b.index || 0));

    if (!clips.length) throw new Error('No clip results to assemble');

    const width = options.width || clips[0].width;
    const height = options.height || clips[0].height;
    const muxCodec = options.muxCodec || clips[0].muxCodec || 'V_VP8';
    const fps = options.fps || clips[0].fps || 16;

    let totalDurationMs = 0;
    let totalChunks = 0;
    clips.forEach(c => {
      totalDurationMs += Number(c.durationMs) || 0;
      totalChunks += c.chunks ? c.chunks.length : 0;
    });

    const muxer = window.EngineMuxer.create({
      width,
      height,
      muxCodec,
      fps,
      durationMs: totalDurationMs
    });

    let cumulativeMs = 0;
    let written = 0;

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const chunks = clip.chunks || [];
      for (let j = 0; j < chunks.length; j++) {
        const ch = chunks[j];
        const relMs = (Number(ch.timestampUs) || 0) / 1000;
        const globalMs = cumulativeMs + relMs;
        muxer.addChunk({ data: ch.data }, globalMs, ch.type === 'key');
        written++;
        if (options.onProgress && (written % 5 === 0 || written === totalChunks)) {
          try { options.onProgress(written, totalChunks); } catch (e) {}
        }
      }
      cumulativeMs += Number(clip.durationMs) || 0;
    }

    return muxer.finalize(totalDurationMs);
  }

  return { assemble };
})();
