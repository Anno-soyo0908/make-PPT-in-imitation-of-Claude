import test from 'node:test';
import assert from 'node:assert/strict';
import {createSweep,attachDraftReveal} from '../assets/starter/src/engine/sweep.js';
import {MeshPhysicalMaterial} from 'three';

const forward=createSweep({startMs:100,endMs:1100});
test('sweep pins endpoints and has independent local ages',()=>{
  for(const u of [0,.2,.5,.8,1]){
    assert.equal(forward(0).at(u),0);
    assert.equal(forward(1300).at(u),1);
  }
  assert.deepEqual([0,.5,1].map(x=>forward(600).at(x)),[1,.5,0]);
  assert.equal(forward(600).front,.5);
});
test('reverse, seek and reduced motion are history independent',()=>{
 const back=createSweep({startMs:100,endMs:1100,reverse:true});
 for(const t of [775,420,1100,100,775]){
   assert.equal(back(t).at(.25),forward(t).at(.75));
   assert.equal(forward(t,true).at(0),forward(t,true).at(1));
   assert.ok(Math.abs(back(t).front+forward(t).front-1)<1e-9);
 }
});
test('invalid phase, dimensions and positions fail early',()=>{
 for(const spread of [-1,1,NaN])assert.throws(()=>createSweep({startMs:0,endMs:1,spread}));
 assert.throws(()=>forward(NaN));assert.throws(()=>forward(1).at(NaN));
 assert.throws(()=>attachDraftReveal(new MeshPhysicalMaterial(),{columns:0,rows:1}));
});
test('shader preserves existing hooks and shares state across recompile',()=>{
 const m=new MeshPhysicalMaterial();
 m.onBeforeCompile=s=>s.prior=true;
 const update=attachDraftReveal(m,{columns:24,rows:16});
 const compile=()=>{const shader={uniforms:{},vertexShader:'#include <uv_vertex>',fragmentShader:'#include <color_fragment>'};m.onBeforeCompile(shader);return shader};
 const first=compile();update(.4,.9);const second=compile();
 assert.ok(first.prior);assert.equal(second.uniforms.cdFront.value,.4);
 update(.6,0);assert.equal(first.uniforms.cdStrength.value,0);
 assert.equal(second.uniforms.cdFront.value,.6);m.dispose();
});

import { OrbitView } from '../assets/starter/src/engine/orbit-view.js';
test('look keeps the camera on a moving path above and below a boundary',()=>{
  const o=new OrbitView();
  for(const y of [2,0,-7]){
    const base={position:[1,y,-2],target:[0,y+2,-10],fov:60};
    o.drag(100,45,700);
    const changed=o.look(base);
    assert.deepEqual(changed.position,base.position);
    assert.notDeepEqual(changed.target,base.target);
    const radius=shot=>Math.hypot(...shot.position.map((x,i)=>x-shot.target[i]));
    assert.ok(Math.abs(radius(changed)-radius(base))<1e-9);
    o.reset();assert.deepEqual(o.look(base),base);
  }
});
