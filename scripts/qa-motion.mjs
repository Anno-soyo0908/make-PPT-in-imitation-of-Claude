import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const manifest=JSON.parse(await readFile('presentation.json','utf8'));
const output='qa-motion';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||process.env.CHROME_CHANNEL||'chrome'});
try {
 const p=await browser.newPage({offline:true,viewport:{width:1280,height:720}});
 const errors=[], frames=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort()});
 await p.goto(pathToFileURL('dist/presentation.html').href);
 await p.waitForFunction(()=>window.__CINEDECK__);
 await p.evaluate(()=>{const d=window.__CINEDECK__;if(document.querySelector('.entry-screen:not([hidden])')) d.start();d.step(0);d.quality('balanced')});
 for(const [i,scene] of manifest.scenes.entries()){
   const times=new Set([0]);
   scene.beats.slice(1).forEach((beat,j)=>{
     const start=scene.beats[j].atMs;
     for(const f of [.25,.5,.75,1])times.add(Math.round(start+(beat.atMs-start)*f));
   });
   const last=scene.beats.at(-1).atMs;
   for(const key of [...(scene.lens??[]),...(scene.camera??[])]) if(key.atMs<=last) times.add(key.atMs);
   const checkpoints=[...times].sort((a,b)=>a-b);
   const seek=t=>p.evaluate(([i,t])=>{
     const d=window.__CINEDECK__;d.seek(i,t);
     const s=d.snapshot();
     return {actual:s.timeMs,index:s.sceneIndex,lens:s.renderer.lens,layout:document.querySelector("#app").dataset.layout,checksum:s.renderer.positionChecksum};
   },[i,t]);
   for(const t of checkpoints){
     const sample=await seek(t);
     assert.equal(sample.actual,t);assert.equal(sample.index,i);
     const file='scene-'+i+'-'+String(t).padStart(7,'0')+'.jpg';
     await p.screenshot({path:output+'/'+file,quality:88,animations:'disabled'});
     frames.push({file,t,i,...sample});
     if(errors.length)throw Error(errors.join('\n'));
   }
   const original=frames.find(f=>f.i===i&&f.t===checkpoints[Math.floor(checkpoints.length/2)]);
   await seek(last);const replay=await seek(original.t);
   if(original.checksum!=null)assert.equal(replay.checksum,original.checksum,'Nonrepeatable scene at '+original.file);
 }
 await writeFile(output+'/frames.json',JSON.stringify({frames,errors},null,2));
 await writeFile(output+'/index.html','<!doctype html><meta charset=utf-8><title>Motion review</title><style>body{background:#08141b;color:white;display:grid;grid-template-columns:repeat(3,1fr);font:14px monospace}figure{margin:8px}img{width:100%}</style>'+frames.map(f=>'<figure><img src="'+f.file+'"><figcaption>'+(f.i+1)+' / '+f.t+' ms</figcaption></figure>').join(''));
 assert.deepEqual(errors,[]);
 console.log(frames.length+' samples. Inspect qa-motion/index.html and watch real playback separately.');
} finally {await browser.close()}
