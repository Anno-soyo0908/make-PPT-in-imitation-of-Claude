import { Quaternion, Vector3 } from 'three';

export const clamp01 = value => Math.max(0, Math.min(1, value));
export const smooth = value => { const t = clamp01(value); return t * t * (3 - 2 * t); };
export const ease = {
  linear: value => value,
  smooth,
  cinematic: value => { const t = clamp01(value); return t * t * t * (t * (t * 6 - 15) + 10); }
};

export function sampleTrack(keys, timeMs, interpolation = 'linear') {
  if (!keys?.length) throw new Error('A track needs at least one key');
  if (timeMs <= keys[0].atMs) return structuredClone(keys[0].value);
  const last = keys[keys.length - 1];
  if (timeMs >= last.atMs) return structuredClone(last.value);
  const end = keys.findIndex(key => key.atMs > timeMs);
  const a = keys[end - 1];
  const b = keys[end];
  const progress = (ease[b.ease ?? 'smooth'] ?? ease.smooth)((timeMs - a.atMs) / (b.atMs - a.atMs));
  if (interpolation === 'step') return structuredClone(a.value);
  if (interpolation === 'quaternion') return new Quaternion().fromArray(a.value).slerp(new Quaternion().fromArray(b.value), progress).toArray();
  if (Array.isArray(a.value)) return a.value.map((value, i) => value + (b.value[i] - value) * progress);
  return a.value + (b.value - a.value) * progress;
}

function sampleSpline(keys, timeMs, property) {
  if (timeMs <= keys[0].atMs) return structuredClone(keys[0][property]);
  if (timeMs >= keys.at(-1).atMs) return structuredClone(keys.at(-1)[property]);
  const end = keys.findIndex(key => key.atMs > timeMs);
  const start = end - 1;
  const duration = keys[end].atMs - keys[start].atMs;
  const t = (timeMs - keys[start].atMs) / duration;
  const array = Array.isArray(keys[start][property]);
  const values = key => array ? key[property] : [key[property]];
  const tangent = index => {
    if (index === 0 || index === keys.length - 1) return values(keys[index]).map(() => 0);
    const before = keys[index - 1];
    const after = keys[index + 1];
    return values(after).map((value, axis) => (value - values(before)[axis]) / (after.atMs - before.atMs));
  };
  const a = values(keys[start]);
  const b = values(keys[end]);
  const velocityA = tangent(start);
  const velocityB = tangent(end);
  const result = a.map((value, axis) =>
    (2 * t ** 3 - 3 * t ** 2 + 1) * value +
    (t ** 3 - 2 * t ** 2 + t) * duration * velocityA[axis] +
    (-2 * t ** 3 + 3 * t ** 2) * b[axis] +
    (t ** 3 - t ** 2) * duration * velocityB[axis]
  );
  return array ? result : result[0];
}

export function sampleCamera(keys, timeMs, path = 'segments') {
  if (path === 'spline') return {
    position: sampleSpline(keys, timeMs, 'position'),
    target: sampleSpline(keys, timeMs, 'target'),
    fov: Math.max(5.1, Math.min(149.9, sampleSpline(keys, timeMs, 'fov')))
  };
  const track = property => keys.map(key => ({ atMs: key.atMs, value: key[property], ease: key.ease }));
  return { position: sampleTrack(track('position'), timeMs), target: sampleTrack(track('target'), timeMs), fov: sampleTrack(track('fov'), timeMs) };
}

export function applyCamera(camera, shot, aspect) {
  camera.position.fromArray(shot.position);
  camera.lookAt(new Vector3().fromArray(shot.target));
  camera.updateMatrixWorld(true);
  camera.fov = shot.fov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
