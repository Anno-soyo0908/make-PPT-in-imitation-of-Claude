import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DeckState } from '../assets/starter/src/state.js';
import { validateManifest } from '../scripts/validate-manifest.mjs';

const manifest = JSON.parse(await readFile(new URL('../assets/starter/presentation.json', import.meta.url), 'utf8'));

test('manifest rejects broken times, ids and ranges', () => {
  const invalid = structuredClone(manifest);
  invalid.scenes[1].id = invalid.scenes[0].id;
  invalid.scenes[0].beats[1].atMs = -1;
  invalid.scenes[2].parameter.default = 9;
  assert.throws(() => validateManifest(invalid), /unique/);
  assert.doesNotThrow(() => validateManifest(manifest));
  assert.throws(() => validateManifest(null), /schemaVersion/);
});

test('beat navigation rebuilds target state and cumulative commands preserve target', () => {
  const state = new DeckState(manifest);
  state.next(); state.tick(1400);
  assert.equal(state.timeMs, 1400);
  state.next(); state.tick(1400);
  state.previous();
  assert.equal(state.timeMs, 1400);
  for (let i = 0; i < 20; i++) state.next();
  assert.equal(state.sceneIndex, 2);
  assert.equal(state.beatIndex, 2);
  state.reset();
  assert.equal(state.beatIndex, 0);
  assert.equal(state.transition, null);
});

test('pause reasons compose and exploration can restore or retain parameters', () => {
  const state = new DeckState(manifest);
  state.go(2, 1, true);
  state.pause(true); state.pause(true, 'hidden'); state.pause(false);
  state.tick(1000);
  assert.equal(state.ambientMs, 0);
  state.pause(false, 'hidden'); state.tick(100);
  assert.equal(state.ambientMs, 100);
  state.mode('explore'); state.parameter(1.65); state.mode('speaker', false);
  assert.equal(state.params[2].distance, 0.85);
  state.mode('explore'); state.parameter(1.65); state.mode('speaker', true);
  assert.equal(state.params[2].distance, 1.65);
  state.parameter(999);
  assert.equal(state.params[2].distance, 1.8);
});

test('cinema reaches completion and transitions freeze during pause', () => {
  const state = new DeckState(manifest);
  state.go(1, 0);
  state.tick(300); state.pause(true); state.tick(1000);
  assert.equal(state.transition.elapsedMs, 300);
  state.pause(false); state.mode('cinema');
  for (let i = 0; i < 1000 && !state.finished; i++) state.tick(100);
  assert.equal(state.finished, true);
  assert.equal(state.modeName, 'speaker');
});
