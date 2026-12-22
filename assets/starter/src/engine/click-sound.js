export function clickSamples(sampleRate) {
  const data = new Float32Array(Math.ceil(sampleRate * .055));
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate, attack = Math.min(1, t / .0015);
    data[i] = attack * Math.exp(-t * 110) * (Math.sin(2 * Math.PI * 920 * t) + .25 * Math.sin(2 * Math.PI * 1540 * t)) * .075;
  }
  data[data.length - 1] = 0;
  return data;
}

export function createClickSound() {
  let context, buffer, master, muted = false, disposed = false, played = 0;
  const active = new Set();
  return {
    play() {
      if (muted || disposed) return;
      try {
        if (!context) {
          context = new AudioContext(); master = context.createGain(); master.connect(context.destination);
          const data = clickSamples(context.sampleRate);
          buffer = context.createBuffer(1, data.length, context.sampleRate); buffer.copyToChannel(data, 0);
        }
        if (context.state === 'suspended') void context.resume().catch(() => {});
        if (active.size >= 4) { const oldest = active.values().next().value; oldest.stop(); active.delete(oldest); }
        const source = context.createBufferSource(); source.buffer = buffer; source.connect(master);
        source.onended = () => { active.delete(source); source.disconnect(); };
        active.add(source); source.start(); played++;
      } catch { /* Sound availability must not block navigation. */ }
    },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 1; return muted; },
    diagnostics: () => ({ muted, played, state: context?.state ?? 'locked', active: active.size, samples: buffer?.length ?? 0 }),
    dispose() { if (disposed) return; disposed = true; active.forEach(source => { source.stop(); source.disconnect(); }); active.clear(); master?.disconnect(); void context?.close().catch(() => {}); }
  };
}
