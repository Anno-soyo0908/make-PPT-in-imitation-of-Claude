import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('qa-sweep',{recursive:true});
const b=await chromium.launch({channel:'chrome'});
try {
const p=await b.newPage({viewport:{width:1280,height:720},offline:true});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await p.goto(pathToFileURL('dist/presentation.html').href);
await p.waitForFunction(()=>window.__CINEDECK__);
const sample=async t=>p.evaluate(t=>{
 const d=window.__CINEDECK__; d.seek(0,t);d.captureCanvas();return d.snapshot().renderer.morph.foldSamples;
},t);
for(const t of [0,1300,2600,3900,5200,2600]){
 const a=await sample(t);
 console.log(t,a);
 if(t===2600)assert.deepEqual(a,[1,.5,0]);
 if(t===5200)assert.deepEqual(a,[1,1,1]);
 if(t===0)assert.deepEqual(a,[0,0,0]);
 await p.screenshot({path:'qa-sweep/'+t+'.jpg'});
}
await p.mouse.move(980,360);await p.mouse.down();await p.mouse.move(700,440,{steps:8});await p.mouse.up();
await p.screenshot({path:'qa-sweep/rotate.jpg'});
assert.deepEqual(await p.evaluate(()=>window.__CINEDECK__.snapshot().renderer.morph.foldSamples),[1,.5,0]);
const result=await p.evaluate(()=>{
 const d=window.__CINEDECK__, read=()=>d.snapshot().renderer.morph.appearance;
 d.go(0,1);d.step(0);d.next();d.step(550);
 const before=read();d.next();const start=read();d.step(600);const mid=read();d.step(2400);
 return {before,start,mid,end:read()};
});
console.log(result);
assert.ok(result.before.ink>.5);
assert.deepEqual(result.start,result.before);
assert.ok(result.mid.ink>0 && result.mid.ink<result.start.ink);
assert.equal(result.end.ink,0);
assert.deepEqual(errors,[]);
}finally{await b.close()}
