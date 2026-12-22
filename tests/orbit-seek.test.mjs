import test from 'node:test';
import assert from 'node:assert/strict';
import { OrbitView } from '../assets/starter/src/engine/orbit-view.js';
import { DeckState } from '../assets/starter/src/state.js';
const shot={position:[6,3,9],target:[0,1,0],fov:38};
test('orbit changes angle while preserving authored target, distance and lens',()=>{
  const orbit=new OrbitView();assert.deepEqual(orbit.apply(shot),shot);
  orbit.drag(220,60,768);const result=orbit.apply(shot);
  assert.notDeepEqual(result.position,shot.position);assert.deepEqual(result.target,shot.target);assert.equal(result.fov,38);
  const radius=p=>Math.hypot(...p.position.map((v,i)=>v-p.target[i]));assert.ok(Math.abs(radius(result)-radius(shot))<1e-10);
  assert.deepEqual(shot.position,[6,3,9]);orbit.reset();assert.deepEqual(orbit.apply(shot),shot);
});
test('orbit bounds extreme drags and rejects invalid dimensions',()=>{
  const orbit=new OrbitView();orbit.drag(1e6,1e6,100);assert.ok(orbit.yaw>=-Math.PI&&orbit.yaw<=Math.PI);assert.ok(orbit.pitch<=.85);
  const result=orbit.apply(shot);assert.ok(result.position.every(Number.isFinite));assert.ok(result.position[1]>result.target[1]);
  const saved=orbit.yaw;orbit.drag(NaN,1,20);orbit.drag(1,1,0);assert.equal(orbit.yaw,saved);
});
const manifest={interaction:{manual:true},scenes:[{transition:{type:'fade',durationMs:100},beats:[{atMs:0,holdMs:1},{atMs:1000,holdMs:1},{atMs:2000,holdMs:1}]}]};
test('arbitrary scene seeks hold exactly and the next click finishes the current interval',()=>{
  const state=new DeckState(manifest);state.seek(0,350);const saved=state.snapshot();state.tick(50000);assert.deepEqual(state.snapshot(),saved);
  state.next();assert.equal(state.beatIndex,1);state.tick(650);assert.equal(state.timeMs,1000);const held=state.snapshot();state.tick(5000);assert.deepEqual(state.snapshot(),held);
  state.next();assert.equal(state.beatIndex,2);state.tick(1000);assert.equal(state.timeMs,2000);
});
test('capsule navigation escapes a scrub hold and resets invalid seek ranges safely',()=>{
  const state=new DeckState(manifest);state.seek(0,900);state.go(0,0,true);assert.equal(state.reasons.has('scrub'),false);
  state.seek(0,99999);assert.equal(state.timeMs,2000);state.seek(0,-1);assert.equal(state.timeMs,0);
  assert.throws(()=>state.seek(0,NaN));assert.throws(()=>state.seek(9,0));
});
