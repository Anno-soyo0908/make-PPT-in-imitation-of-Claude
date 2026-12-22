import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sampleTrack, sampleCamera, seededRandom } from '../assets/starter/src/engine/timeline.js';
import { QualityController } from '../assets/starter/src/engine/quality.js';
import { loadEmbeddedGLB, disposeTree } from '../assets/starter/src/engine/assets.js';
import { DeckState } from '../assets/starter/src/state.js';
import { validateManifest } from '../scripts/validate-manifest.mjs';
import { sampleInterference, relativeIntensity } from '../assets/starter/src/engine/optics.js';

const manifest = JSON.parse(await readFile(new URL('../assets/cinematic/presentation.json', import.meta.url), 'utf8'));

test('interference amplitude and phase change the actual wave model', () => {
  const first = sampleInterference(0.4, 0.2, 0, 0.5);
  const doubled = sampleInterference(0.4, 0.2, 0, 1);
  assert.equal(doubled.sum, first.sum * 2);
  assert.ok(Math.abs(sampleInterference(0.4, 0.2, Math.PI, 0.5).sum) < 1e-12);
  assert.equal(relativeIntensity(0), 1);
  assert.ok(relativeIntensity(Math.PI) < 1e-20);
});

test('camera endpoints and quaternion tracks restore deterministically', () => {
  const keys = manifest.scenes[0].camera;
  const first = sampleCamera(keys, 0);
  sampleCamera(keys, 3000);
  assert.deepEqual(sampleCamera(keys, 0), first);
  assert.deepEqual(sampleCamera(keys, 99999).position, keys.at(-1).position);
  const q = sampleTrack([{ atMs: 0, value: [0,0,0,1] }, { atMs: 1000, value: [0,1,0,0] }], 500, 'quaternion');
  assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-10);
});

test('seeded procedural samples reproduce and seeds differ', () => {
  const a = seededRandom(42), b = seededRandom(42), c = seededRandom(43);
  const first = Array.from({ length: 20 }, a);
  assert.deepEqual(first, Array.from({ length: 20 }, b));
  assert.notDeepEqual(first, Array.from({ length: 20 }, c));
});

test('quality uses sustained samples and respects manual control', () => {
  const changes = [];
  const quality = new QualityController(level => changes.push(level));
  for (let i = 0; i < 119; i++) quality.observe(45);
  assert.equal(quality.level, 'balanced');
  quality.observe(45); assert.equal(quality.level, 'low');
  quality.set('high');
  for (let i = 0; i < 400; i++) quality.observe(100);
  assert.equal(quality.level, 'high'); assert.deepEqual(changes, ['low', 'high']);
});

test('multiple exploration parameters restore as a single snapshot', () => {
  const state = new DeckState(manifest);
  state.go(3, 2, true); state.mode('explore');
  state.parameter(1.5, 'phase'); state.parameter(0.8, 'amplitude');
  state.mode('speaker', false);
  assert.deepEqual(state.params[3], { phase: 0, amplitude: 0.5 });
  state.parameter(-3.14, 'phase'); state.reset();
  assert.deepEqual(state.params[3], { phase: 0, amplitude: 0.5 });
});

test('parameter upper bounds preserve step alignment and fine precision', () => {
  const data = structuredClone(manifest);
  data.scenes[3].parameters[0] = { id: 'phase', min: 0, max: 1, step: 0.3, default: 0 };
  const state = new DeckState(data);
  state.go(3, 0, true); state.parameter(1, 'phase');
  assert.equal(state.params[3].phase, 0.9);
  data.scenes[3].parameters[0].step = 1e-10;
  state.parameter(2e-10, 'phase');
  assert.equal(state.params[3].phase, 2e-10);
});

test('cinematic camera and parameter schema rejects invalid inputs', () => {
  assert.doesNotThrow(() => validateManifest(manifest));
  const invalid = structuredClone(manifest);
  invalid.scenes[0].camera[1].fov = NaN;
  invalid.scenes[3].parameters[1].id = 'phase';
  assert.throws(() => validateManifest(invalid), /fov/);
  invalid.customTransitions = 5;
  assert.throws(() => validateManifest(invalid), /customTransitions/);
});

test('embedded GLB loads without external IO and obeys cancellation', async () => {
  const file = await readFile(new URL('../assets/cinematic/assets/detector.glb', import.meta.url));
  const data = `data:model/gltf-binary;base64,${file.toString('base64')}`;
  const loaded = await loadEmbeddedGLB(data);
  assert.equal(loaded.scene.children[0].name, 'detector-crystal');
  disposeTree(loaded.scene);
  const abort = new AbortController(); abort.abort();
  await assert.rejects(loadEmbeddedGLB(data, { signal: abort.signal }));
  await assert.rejects(loadEmbeddedGLB('https://example.com/model.glb'), /embedded/);
});
