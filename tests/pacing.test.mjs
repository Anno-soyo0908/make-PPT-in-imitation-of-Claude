import test from 'node:test';
import assert from 'node:assert/strict';
import {DeckState} from '../assets/starter/src/state.js';
import {validateManifest} from '../scripts/validate-manifest.mjs';
import {readFileSync} from 'node:fs';
const fixture=()=>JSON.parse(readFileSync(new URL('../assets/paper/presentation.json',import.meta.url)));
function make(){
 const m=fixture();
 m.scenes[0].beats=[0,100,200,300,400].map((atMs,i)=>({atMs,passThrough:i===1||i===2}));
 return new DeckState(m);
}
test('one click spans multiple cues with frame remainder and holds both clocks',()=>{
 const d=make();d.next();d.tick(240);assert.equal(d.timeMs,240);assert.equal(d.beatIndex,3);
 d.tick(90);const s=d.snapshot();assert.equal(s.timeMs,300);d.tick(500);assert.deepEqual(d.snapshot(),s);
 d.previous();assert.equal(d.timeMs,0);
});
test('explicit cue and scrub still hold, then resume to the next explanation',()=>{
 const d=make();d.go(0,1,true);d.tick(250);assert.equal(d.timeMs,100);
 d.next();d.tick(230);assert.equal(d.timeMs,300);
 d.seek(0,42);d.tick(260);assert.equal(d.timeMs,42);d.next();d.tick(400);assert.equal(d.timeMs,300);
});
test('only interior cues can pass through',()=>{
 const m=fixture(),b=m.scenes[0].beats;b[1].passThrough=true;validateManifest(m);
 for(const i of [0,2]){b[i].passThrough=true;assert.throws(()=>validateManifest(m),/passThrough/);delete b[i].passThrough}
 b[1].passThrough='yes';assert.throws(()=>validateManifest(m),/passThrough/);
});
