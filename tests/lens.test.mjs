import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera, Vector3} from 'three';
import {compileLens, resolveLens} from '../assets/starter/src/engine/lens.js';
import {applyCamera, sampleCamera} from '../assets/starter/src/engine/timeline.js';
import {brushedMetal, response} from '../assets/starter/src/engine/practicals.js';
import {validateManifest} from '../scripts/validate-manifest.mjs';

const example=()=>JSON.parse(readFileSync(new URL('../assets/cinematic/presentation.json',import.meta.url)));
const defaults={frame:[.68,.5],exposure:1};
test('old scenes retain authored framing and exposure, including narrow layout',()=>{
  const sample=compileLens();
  assert.deepEqual(sample(0,false,defaults),{...defaults,blur:0,focusOffset:0});
  assert.deepEqual(sample(100,true,{...defaults,frame:[.5,.6]}).frame,[.5,.6]);
});
test('sparse focus and desktop tracks can be reversed independently',()=>{
  const sample=compileLens([{atMs:0,frame:[.3,.4],mobileFrame:[.5,.7],focusOffset:-1,blur:5},
    {atMs:500,focusOffset:0},{atMs:1000,frame:[.7,.6],blur:1}]);
  const now=sample(500,false,defaults);
  assert.deepEqual(now,{frame:[.5,.5],exposure:1,focusOffset:0,blur:3});
  assert.deepEqual(sample(1000,true,defaults).frame,[.5,.7]);
  assert.deepEqual(sample(500,false,defaults),now);
  const shot={position:[3,0,4],target:[0,0,0]};
  assert.equal(resolveLens(sample(0,false,defaults),shot,1,.1,80,true).focusDistance,4);
  assert.equal(resolveLens(now,shot,1,.1,80,false).blur,0);
  assert.equal(resolveLens({...now,focusOffset:-8},shot,1,.1,80,true).focusDistance,.1);
});
test('projected target stays at the requested position throughout the example',()=>{
  for(const scene of example().scenes) {
    const sample=compileLens(scene.lens);
    const cam=new PerspectiveCamera();
    for(const [w,h] of [[1920,1080],[390,844]]) for(let t=0;t<=scene.beats.at(-1).atMs;t+=50) {
      const shot=sampleCamera(scene.camera,t,scene.cameraPath);
      const {frame:[x,y]}=sample(t,w<800,defaults);
      applyCamera(cam,shot,w/h); cam.setViewOffset(w,h,(.5-x)*w,(.5-y)*h,w,h);
      const p=new Vector3(...shot.target).project(cam);
      assert.ok(Math.abs((1+p.x)/2-x)<1e-6 && Math.abs((1-p.y)/2-y)<1e-6 && Math.abs(p.z)<1);
    }
  }
});
test('invalid tracks fail before bundling',()=>{
  for(const key of [{frame:[1,2]},{mobileFrame:[.5]},{blur:15},{focusOffset:NaN},{exposure:0},{atMs:98000},{ease:'unknown'},{typo:1}]){
    const m=example(); Object.assign(m.scenes[1].lens[1],key);
    assert.throws(()=>validateManifest(m),/lens/);
  }
});
test('lighting response holds, decays and retraces with no previous-frame dependency',()=>{
  assert.deepEqual([0,10,15,20,25,35,40,15].map(t=>response(t,10,20,30,40)),[0,0,.5,1,1,.5,0,.5]);
  assert.equal(response(100,20,20),1);
  assert.equal(response(19,20,20),0);
});
test('metal microstructure is seeded and uses a shared linear map',()=>{
  const a=brushedMetal('#ddcccc',1), b=brushedMetal('#ddcccc',1), c=brushedMetal('#ddcccc',2);
  assert.equal(a.roughnessMap,a.bumpMap);
  assert.deepEqual(a.bumpMap.image.data,b.bumpMap.image.data);
  assert.notDeepEqual(a.bumpMap.image.data,c.bumpMap.image.data);
  for(const m of [a,b,c]) { m.bumpMap.dispose();m.dispose(); }
});
