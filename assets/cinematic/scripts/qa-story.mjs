import assert from 'node:assert/strict';
import { serializeQaReport } from './qa-report.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile, mkdir, writeFile } from 'node:fs/promises';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.browser-tools');
const { chromium } = await import('playwright');
const manifest = JSON.parse(await readFile('presentation.json', 'utf8'));
const directory = path.resolve('qa-playback');
await mkdir(directory, { recursive: true });
const report = { status: 'running', visited: [], errors: [], frames: [], checks: [] };
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', recordVideo: { dir: path.join(directory, 'video'), size: { width: 1280, height: 720 } } });
await context.setOffline(true);
const page = await context.newPage();
page.on('pageerror', error => report.errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
const url = pathToFileURL(path.resolve('dist/presentation.html')).href;
const command = (name, ...args) => page.evaluate(({ name, args }) => window.__CINEDECK__[name](...args), { name, args });
const snapshot = () => page.evaluate(() => window.__CINEDECK__.snapshot());
try {
  await page.goto(url); await page.waitForFunction(() => Boolean(window.__CINEDECK__));
  report.browser = browser.version(); report.gpu = (await snapshot()).renderer.gpu;
  await command('quality', 'balanced');
  await page.getByRole('button', { name: '自动播放', exact: true }).click();
  const start = Date.now();
  const captured = new Set();
  let finished = false;
  while (Date.now() - start < 120000 && !finished) {
    const state = await snapshot();
    const key = `${state.sceneIndex}:${state.beatIndex}`;
    const anchor = manifest.scenes[state.sceneIndex].beats[state.beatIndex].atMs;
    if (state.transition === null && state.timeMs === anchor && !captured.has(key)) {
      captured.add(key); report.visited.push(key);
      const name = `playback-${state.sceneIndex + 1}-${state.beatIndex + 1}.png`;
      await page.screenshot({ path: path.join(directory, name) }); report.frames.push(name);
    }
    finished = state.finished;
    if (!finished) await page.waitForTimeout(150);
  }
  report.elapsedSeconds = (Date.now() - start) / 1000;
  assert.equal(finished, true, 'Real-time cinema playback did not finish');
  assert.equal(report.visited.length, manifest.scenes.reduce((sum, scene) => sum + scene.beats.length, 0));
  report.checks.push('Real-time cinema playback visits every beat and finishes');
  const experiment = manifest.scenes.findIndex(scene => scene.visual === 'interference');
  const observation = manifest.scenes.findIndex(scene => scene.visual === 'sensor');
  async function received(phase) {
    await command('go', experiment, manifest.scenes[experiment].beats.length - 1);
    await command('parameter', phase, 'phase');
    await command('go', observation, manifest.scenes[observation].beats.length - 1);
    return (await snapshot()).renderer.positionChecksum;
  }
  await command('step', 0);
  const emitter = manifest.scenes.findIndex(scene=>scene.visual==='emitter');
  const split = manifest.scenes.findIndex(scene=>scene.visual==='prism');
  async function imageAt(scene,ms) {
    await command('seek',scene,ms);
    return command('captureCanvas');
  }
  for (const [index,t] of [[emitter,1150],[split,1120]]) {
    const middle = await imageAt(index,t);
    const end = await imageAt(index,manifest.scenes[index].beats.at(-1).atMs);
    assert.ok(middle !== end, 'Stopped scene did not change');
    assert.ok(middle === await imageAt(index,t), 'Seek did not reproduce the original frame');
  }
  report.checks.push('Emitter and spectrum reproduce identical canvas pixels after reverse seeking');
  await command('go',emitter,0);
  await page.mouse.click(510,430);
  await command('step',1800);
  assert.equal((await snapshot()).beatIndex,1);
  report.checks.push('Clicking the stage advances one explanation');
  assert.notEqual(await received(0), await received(3.14));
  report.checks.push('The chosen phase changes the subsequent 3D observation');
  await page.goto(`${url}?fallback=1`); await page.waitForFunction(() => Boolean(window.__CINEDECK__));
  await command('step', 0);
  await received(0);
  const bright = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
  await received(3.14);
  const dark = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
  assert.notEqual(bright, dark);
  report.checks.push('The chosen phase changes the subsequent fallback image');
  assert.deepEqual(report.errors, []);
  report.status = 'passed';
} catch (error) {
  report.status = 'failed'; report.failure = error?.stack ?? String(error); process.exitCode = 1;
} finally {
  report.video = path.relative(directory, await page.video().path()).split(path.sep).join('/');
  await context.close(); await browser.close();
  await writeFile(path.join(directory, 'playback-report.json'), serializeQaReport(report));
  console.log(`${report.status}: real-time narrative verification. See qa-playback/playback-report.json`);
}
