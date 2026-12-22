export function createAudioScore(config) {
  let context;
  let master;
  let voices = [];
  let muted = true;
  let disposed = false;
  let lastFrame;
  let lastPaused = true;
  function sync(frame, paused) {
    lastFrame = frame; lastPaused = paused;
    if (!context || disposed) return;
    const index = frame.current.sceneIndex;
    const base = config.frequencies[index % config.frequencies.length];
    voices.forEach(({ oscillator }, i) => oscillator.frequency.setTargetAtTime(base * [1, 1.5, 2][i], context.currentTime, 0.08));
    const gain = muted || paused ? 0 : (config.volume ?? 0.035);
    master.gain.setTargetAtTime(gain, context.currentTime, 0.035);
  }
  return {
    async toggle() {
      if (disposed) return;
      if (!context) {
        context = new AudioContext();
        master = context.createGain(); master.gain.value = 0; master.connect(context.destination);
        voices = [0, 1, 2].map((_, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain(); gain.gain.value = 1 / (index + 3);
          oscillator.type = 'sine'; oscillator.connect(gain); gain.connect(master); oscillator.start();
          return { oscillator, gain };
        });
      }
      if (context.state === 'suspended') await context.resume();
      if (disposed) return;
      muted = !muted;
      if (lastFrame) sync(lastFrame, lastPaused);
    },
    sync,
    diagnostics: () => ({ enabled: Boolean(context), muted, state: context?.state ?? 'locked', gain: master?.gain.value ?? 0, voices: voices.length }),
    async dispose() {
      if (disposed) return;
      disposed = true;
      voices.forEach(({ oscillator, gain }) => { oscillator.stop(); oscillator.disconnect(); gain.disconnect(); });
      voices = []; master?.disconnect();
      if (context && context.state !== 'closed') await context.close();
    }
  };
}
