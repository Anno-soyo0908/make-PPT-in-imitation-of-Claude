export function sampleNarrative(scene, timeMs, targetBeatIndex) {
  const copy = { title: scene.title, description: scene.description, eyebrow: scene.eyebrow };
  let index = 0;
  let revealAtMs = 0;
  for (let i = 0; i <= targetBeatIndex; i++) {
    const beat = scene.beats[i];
    const previousTime = scene.beats[i - 1]?.atMs ?? 0;
    const reveal = beat.revealAtMs ?? (i === 0 ? 0 : beat.atMs - Math.min(450, (beat.atMs - previousTime) * 0.35));
    if (timeMs < reveal) break;
    Object.assign(copy, beat.copy ?? {});
    index = i; revealAtMs = reveal;
  }
  const beat = scene.beats[index];
  const progress = index === 0 || timeMs >= beat.atMs ? 1 : Math.min(1, (timeMs - revealAtMs) / 350);
  return { ...copy, text: beat.text, beatIndex: index, progress };
}
