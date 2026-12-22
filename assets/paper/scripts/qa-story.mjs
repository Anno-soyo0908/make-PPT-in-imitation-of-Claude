import assert from 'node:assert/strict';
import { serializeQaReport } from './qa-report.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.browser-tools');
const { chromium } = await import('playwright');
const manifest = JSON.parse(await readFile('presentation.json', 'utf8'));
const directory = path.resolve('qa-playback'); await mkdir(directory, { recursive: true });
const report = { status:'running', visited:[], frames:[], checks:[], errors:[], networkAttempts:[] };
const browser = await chromium.launch({ channel:'chrome', headless:true });
const context = await browser.newContext({ viewport:{width:1366,height:768}, offline:true, serviceWorkers:'block', recordVideo:{dir:path.join(directory,'video'),size:{width:1280,height:720}} });
await context.route(/^https?:/, route => {report.networkAttempts.push(route.request().url());return route.abort();});
const page = await context.newPage(); page.on('pageerror',e=>report.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
const command = (name,...args)=>page.evaluate(({name,args})=>window.__CINEDECK__[name](...args),{name,args});
const snapshot = ()=>page.evaluate(()=>window.__CINEDECK__.snapshot());
try {
  await page.goto(pathToFileURL(path.resolve('dist/presentation.html')).href); await page.waitForFunction(()=>window.__CINEDECK__);
  report.browser=browser.version();report.gpu=(await snapshot()).renderer.gpu;
  await command('quality','balanced');
  const started=Date.now(), captured=new Set();let finished=false;
  while(Date.now()-started<120000&&!finished) {
    const state=await snapshot(), key=`${state.sceneIndex}:${state.beatIndex}`;
    if(!state.transition&&state.timeMs===manifest.scenes[state.sceneIndex].beats[state.beatIndex].atMs&&!captured.has(key)) {
      captured.add(key);report.visited.push(key);const name=`playback-${state.sceneIndex+1}-${state.beatIndex+1}.png`;
      await page.screenshot({path:path.join(directory,name)});report.frames.push(name);
      await page.waitForTimeout(350);
      const held=await snapshot();assert.equal(held.sceneIndex,state.sceneIndex);assert.equal(held.beatIndex,state.beatIndex);assert.equal(held.timeMs,state.timeMs);assert.equal(held.mode,'speaker');
      await page.mouse.click(1030,460);
    }
    finished=state.finished;if(!finished)await page.waitForTimeout(130);
  }
  report.elapsedSeconds=(Date.now()-started)/1000;
  assert.ok(finished);assert.equal(captured.size,9);report.checks.push('All nine beats advance only after actual canvas clicks and hold at anchors');
  await command('step',0);await command('go',2,2);
  await command('parameter',0,'rise');const a=(await snapshot()).renderer.morph.sectionHeight, imageA=await command('captureCanvas');
  await command('parameter',100,'rise');const b=(await snapshot()).renderer.morph.sectionHeight, imageB=await command('captureCanvas');
  assert.ok(b>a+.5);assert.notEqual(imageA,imageB);report.heights={arch:a,canopy:b};report.checks.push('Parameter changes actual surface geometry and pixels');
  await command('go',0,0);const start=(await snapshot()).renderer.positionChecksum;
  await command('go',2,2);await command('go',0,0);assert.equal((await snapshot()).renderer.positionChecksum,start);report.checks.push('Backward seeking restores the same geometry and camera');
  report.morphTransitions=(await snapshot()).renderer.morphTransitions;assert.ok(report.morphTransitions>=2);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.networkAttempts,[]);report.status='passed';
} catch(error) {report.status='failed';report.failure=error?.stack ?? String(error);process.exitCode=1;}
finally {
  report.video = path.relative(directory, await page.video().path()).split(path.sep).join('/');
  await context.close();
  await browser.close();
  await writeFile(path.join(directory, 'playback-report.json'), serializeQaReport(report));
  console.log(report.status, report.elapsedSeconds, report.checks);
}
