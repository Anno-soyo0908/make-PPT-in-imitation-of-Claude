import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const manifest=JSON.parse(await readFile('presentation.json','utf8'));
const out='qa-framing';
await mkdir(out,{recursive:true});
const report={samples:[],issues:[],errors:[]};
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
const url=pathToFileURL('dist/presentation.html').href;
try {
  const page=await browser.newPage({offline:true, reducedMotion:'no-preference', serviceWorkers:'block'});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});
  const open=async()=>{
    await page.goto(url); await page.waitForFunction(()=>window.__CINEDECK__);
    await page.evaluate(()=>{const d=window.__CINEDECK__;if(document.querySelector('.entry-screen:not([hidden])')) d.start();d.step(0);d.quality('balanced')});
  };
  await open();
  const backend=await page.evaluate(()=>window.__CINEDECK__.snapshot().renderer.backend);
  assert.equal(backend,'webgl2','Framing review requires WebGL 2');
  for(const [width,height] of [[1366,768],[1024,768],[960,600],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    for(const [i,scene] of manifest.scenes.entries()) {
      const times=new Set(scene.beats.map(b=>b.atMs));
      for(const k of [...(scene.lens??[]),...(scene.camera??[])]) if(k.atMs<=scene.beats.at(-1).atMs) times.add(k.atMs);
      for(const [index,beat] of scene.beats.slice(1).entries()) {
        const prev=scene.beats[index];
        times.add(Math.round((beat.atMs+prev.atMs)/2));
      }
      for(const t of [...times].sort((a,b)=>a-b)) {
        const state=await page.evaluate(([i,t])=>{
          const d=window.__CINEDECK__;d.seek(i,t);
          const {landmarks=[],lens}=d.snapshot().renderer;
          const rect=document.querySelector('canvas.art').getBoundingClientRect();
          const issues=[];
          const panels=document.querySelectorAll('.parameter-box,.footer,.status,.seek-capsule,.step-capsule');
          const blocks=[...panels].flatMap(el=>[...el.getClientRects()]);
          if(Number(getComputedStyle(document.querySelector('.content')).opacity)>.25) {
            for(const el of document.querySelectorAll('.content>*')) {
              const range=document.createRange();range.selectNodeContents(el);
              blocks.push(...range.getClientRects());
            }
          }
          for(const p of landmarks) {
            if(p.clipped || !(p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1)) issues.push(p.name+' outside camera');
            const x=rect.left+p.x*rect.width,y=rect.top+p.y*rect.height;
            if(blocks.some(r=>x>=r.left && x<r.right && y>=r.top && y<r.bottom)) issues.push(p.name+' covered by text or controls');
          }
          return {landmarks,lens,issues,layout:document.querySelector('#app').dataset.layout};
        },[i,t]);
        report.samples.push({width,height,i,t,...state});
        if(state.issues.length) {
          const file=width+'-'+i+'-'+t+'.jpg';
          await page.screenshot({path:out+'/'+file,quality:90});
          report.issues.push({file,issues:state.issues});
        }
      }
    }
  }
  const focusScene=manifest.scenes.findIndex(s=>s.lens?.some(k=>k.blur>0));
  if(focusScene>=0) {
    const t=manifest.scenes[focusScene].lens.find(k=>k.blur>0).atMs;
    const checkBlur=async quality=>page.evaluate(([i,t,q])=>{
      const d=window.__CINEDECK__; d.quality(q); d.seek(i,t);return d.snapshot().renderer.lens.blur;
    },[focusScene,t,quality]);
    assert.ok(await checkBlur('balanced')>0);
    assert.equal(await checkBlur('low'),0);
    await page.emulateMedia({reducedMotion:'reduce'});await open();
    assert.equal(await checkBlur('balanced'),0);
    report.blurChecks='passed';
  }
  report.points=report.samples.reduce((n,s)=>n+s.landmarks.length,0);
  console.log(report.samples.length+' views, '+report.points+' projected points, '+report.issues.length+' flagged views. Inspect '+out+'/report.json');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.issues,[]);
} finally {
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));
  await browser.close();
}
