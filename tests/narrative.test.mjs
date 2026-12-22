import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sampleCamera, applyCamera } from '../assets/starter/src/engine/timeline.js';
import { PerspectiveCamera, Vector3 } from 'three';
import { sampleNarrative } from '../assets/starter/src/narrative.js';
import { DeckState } from '../assets/starter/src/state.js';

const manifest = JSON.parse(await readFile(new URL('../assets/cinematic/presentation.json', import.meta.url), 'utf8'));

test('camera matrices are current before projecting cross-scene anchors', () => {
  const camera = new PerspectiveCamera();
  for (const position of [[6, 2, 8], [-4, 5, -3], [0.4, 1.7, 10]]) {
    const target = [0, -0.8, 0];
    applyCamera(camera, { position, target, fov: 42 }, 1.6);
    const projected = new Vector3(...target).project(camera);
    assert.ok(Math.abs(projected.x) < 1e-10);
    assert.ok(Math.abs(projected.y) < 1e-10);
  }
});

test('spline camera retains velocity across unevenly spaced interior keys', () => {
  const keys = manifest.scenes[0].camera;
  const time = keys[1].atMs;
  const before = sampleCamera(keys, time - 1, 'spline').position;
  const at = sampleCamera(keys, time, 'spline').position;
  const after = sampleCamera(keys, time + 1, 'spline').position;
  const left = at.map((value, axis) => value - before[axis]);
  const right = after.map((value, axis) => value - at[axis]);
  assert.ok(Math.hypot(...left) > 0.0001);
  left.forEach((value, axis) => assert.ok(Math.abs(value - right[axis]) < 0.00001));
  assert.deepEqual(sampleCamera(keys, 0, 'spline').position, keys[0].position);
  assert.deepEqual(sampleCamera(keys, 99999, 'spline').position, keys.at(-1).position);
});

test('copy reveals with the requested beat and restores on a backward seek', () => {
  const scene = manifest.scenes[0];
  const first = sampleNarrative(scene, 0, 0);
  const second = sampleNarrative(scene, scene.beats[1].atMs, 1);
  assert.notEqual(first.title, second.title);
  assert.equal(second.progress, 1);
  assert.equal(sampleNarrative(scene, 99999, 0).title, first.title);
  assert.deepEqual(sampleNarrative(scene, 0, 0), first);
});

test('navigation inside an incoming scene retains an interruptible transition', () => {
  const state = new DeckState(manifest);
  state.go(0, 2, true); state.next(); state.tick(500);
  const firstId = state.transition.id;
  state.next();
  assert.equal(state.sceneIndex, 1);
  assert.equal(state.beatIndex, 1);
  assert.ok(state.transition.id > firstId);
  assert.equal(state.timeMs, manifest.scenes[1].beats[1].atMs);
});

test('cross-scene parameters are cloned for sampling and survive navigation', () => {
  const state = new DeckState(manifest);
  state.go(3, 2, true); state.parameter(3.14, 'phase'); state.go(4, 2, true);
  const frame = state.frame();
  assert.equal(frame.parametersByScene[3].phase, 3.14);
  frame.parametersByScene[3].phase = 0;
  assert.equal(state.params[3].phase, 3.14);
});

test('exploration remembers cinema for a user-controlled return', () => {
  const state = new DeckState(manifest);
  state.mode('cinema'); state.mode('explore');
  assert.equal(state.exploration.resumeMode, 'cinema');
  state.tick(5000); assert.equal(state.timeMs, 0);
  state.mode(state.exploration.resumeMode);
  assert.equal(state.modeName, 'cinema'); assert.equal(state.reasons.has('explore'), false);
});
