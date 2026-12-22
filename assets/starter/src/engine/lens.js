import { sampleTrack } from './timeline.js';

// A screen position is measured right/down, relative to the full canvas.
// Compile sparse tracks once. Missing channels keep the legacy scene defaults.
export function compileLens(keys = []) {
  const tracks = {};
  for (const key of keys) {
    for (const name of ['frame', 'mobileFrame', 'focusOffset', 'blur', 'exposure']) {
      if (key[name] !== undefined) (tracks[name] ??= []).push({ atMs:key.atMs, value:key[name], ease:key.ease });
    }
  }
  return (timeMs, mobile, defaults) => {
    const read = (name, fallback) => tracks[name] ? sampleTrack(tracks[name], timeMs) : fallback;
    return {
      frame: read(mobile ? 'mobileFrame' : 'frame', defaults.frame),
      exposure: read('exposure', defaults.exposure),
      focusOffset: read('focusOffset', 0),
      blur: read('blur', 0)
    };
  };
}

export function resolveLens(lens, shot, scale, near, far, enabled) {
  const distance = Math.hypot(...shot.position.map((v,i) => v-shot.target[i]));
  return { ...lens, focusDistance:Math.min(far, Math.max(near, distance + lens.focusOffset)),
    blur:enabled ? lens.blur * Math.min(1.5,scale) : 0 };
}
