import test from 'node:test';
import assert from 'node:assert/strict';
import { clickSamples } from '../assets/starter/src/engine/click-sound.js';
import { DeckState } from '../assets/starter/src/state.js';
test('click feedback is a short finite decaying audible signal',()=>{
  for(const rate of [44100,48000]) {
    const samples=clickSamples(rate);assert.equal(samples.length,Math.ceil(rate*.055));
    assert.ok(samples.every(Number.isFinite));assert.equal(samples[0],0);assert.equal(samples.at(-1),0);
    const energy=samples.reduce((sum,x)=>sum+x*x,0)/samples.length;assert.ok(energy>1e-5&&energy<.01);
    assert.ok(Math.max(...samples.slice(0,rate*.01))>Math.max(...samples.slice(rate*.04)));
  }
});
test('manual navigation waits at each anchor instead of advancing or idling the clock',()=>{
  const manifest={interaction:{manual:true},scenes:[{id:'one',transition:{type:'fade',durationMs:100},beats:[{id:'a',atMs:0,holdMs:1},{id:'b',atMs:1000,holdMs:1}]}]};
  const state=new DeckState(manifest);state.tick(10000);assert.equal(state.timeMs,0);assert.equal(state.ambientMs,0);
  state.next();state.tick(500);assert.equal(state.timeMs,500);state.tick(500);assert.equal(state.timeMs,1000);
  const saved=state.snapshot();state.tick(30000);assert.deepEqual(state.snapshot(),saved);assert.equal(state.finished,false);
});
