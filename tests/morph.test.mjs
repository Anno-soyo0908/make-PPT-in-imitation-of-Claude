import test from 'node:test';
import assert from 'node:assert/strict';
import { createSurfaceMorph, createMeshMorph, sampleMorphWeights, morphEase } from '../assets/starter/src/engine/morph.js';
import { IcosahedronGeometry, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three';
const make = () => createSurfaceMorph({ segmentsU: 24, segmentsV: 12, poses: {
  flat: (u,v) => [u,0,v], folded: (u,v) => [u,Math.sin(u*12)*.2,v], arch: (u,v) => [u,Math.sin(u*Math.PI),v]
} });
test('surface identity, UV and triangle indices survive complex shape changes', () => {
  const s=make(), indices=s.geometry.index.array.slice(), uv=s.geometry.attributes.uv.array.slice();
  s.apply({ folded:.4, arch:.6 });
  assert.deepEqual(s.geometry.index.array,indices); assert.deepEqual(s.geometry.attributes.uv.array,uv);
  assert.ok(s.geometry.attributes.normal.array.every(Number.isFinite));
  assert.equal(s.count,325); assert.equal(s.geometry.index.count/3,576); s.dispose(); s.dispose();
});
test('seeking is deterministic and all endpoints equal authored vertices', () => {
  const s=make(), keys=[{atMs:0,pose:'flat'},{atMs:1000,pose:'folded'},{atMs:2000,pose:'arch'}];
  s.apply(sampleMorphWeights(keys,420)); const a=s.snapshot();
  s.apply(sampleMorphWeights(keys,1700)); s.apply(sampleMorphWeights(keys,420)); assert.deepEqual(s.snapshot(),a);
  s.apply(sampleMorphWeights(keys,2000)); assert.deepEqual(s.snapshot(),s.targets.arch);
  s.apply(sampleMorphWeights(keys,0)); assert.deepEqual(s.snapshot(),s.targets.flat); s.dispose();
});
test('interruption snapshots preserve the exact visible shape and reach new endpoint', () => {
  const s=make(); s.apply({flat:.45,folded:.55}); const source=s.snapshot();
  s.apply({arch:1},{source,progress:0}); assert.deepEqual(s.snapshot(),source);
  s.apply({arch:1},{source,progress:.4}); const second=s.snapshot();
  s.apply({flat:1},{source:second,progress:0}); assert.deepEqual(s.snapshot(),second);
  s.apply({flat:1},{source:second,progress:1}); assert.deepEqual(s.snapshot(),s.targets.flat); s.dispose();
});
test('invalid poses and weights fail before corrupting a surface', () => {
  const s=make(); assert.throws(()=>s.apply({flat:.4})); assert.throws(()=>s.apply({missing:1}));
  assert.throws(()=>s.apply({flat:1},{source:[1,2,3]})); assert.throws(()=>s.apply({flat:1},{progress:NaN}));
  assert.throws(()=>createSurfaceMorph({poses:{a:()=>[0,NaN,0],b:()=>[0,0,0]}})); s.dispose();
});
test('pose easing has flat endpoint velocities and monotonic interpolation', () => {
  assert.equal(morphEase(0),0); assert.equal(morphEase(1),1);
  assert.ok(morphEase(.0001)/.0001<1e-6); assert.ok((1-morphEase(.9999))/.0001<1e-6);
  for(let i=1;i<=100;i++) assert.ok(morphEase(i/100)>=morphEase((i-1)/100));
});
test('authored complex mesh targets deform independently from the imported geometry', () => {
  const original = new IcosahedronGeometry(1, 2), base = original.attributes.position.array.slice();
  const twisted = base.map((value, index) => index % 3 === 0 ? value + .3 * Math.sin(base[index + 1] * 4) : value);
  const morph = createMeshMorph({geometry:original,targets:{base,twisted}});
  morph.apply({twisted:1}); assert.deepEqual(morph.snapshot(),twisted); assert.deepEqual(original.attributes.position.array,base);
  assert.ok(morph.geometry.attributes.normal.array.every(Number.isFinite)); morph.dispose(); original.dispose();
});
test('interleaved model positions and targets unpack without corrupting other attributes', () => {
  const data = new InterleavedBuffer(new Float32Array([0,0,0,91, 1,0,0,92, 0,1,0,93]),4);
  const attr = new InterleavedBufferAttribute(data,3,0), geometry = new BufferGeometry();geometry.setAttribute('position',attr);
  const target = new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array([0,0,1,51, 1,0,1,52, 0,1,1,53]),4),3,0);
  const morph = createMeshMorph({geometry,targets:{a:attr,b:target}});morph.apply({b:1});
  assert.deepEqual([...morph.snapshot()],[0,0,1,1,0,1,0,1,1]);
  assert.deepEqual([...data.array],[0,0,0,91,1,0,0,92,0,1,0,93]);
  assert.ok(morph.geometry.attributes.normal.array.every(Number.isFinite));morph.dispose();geometry.dispose();
});
