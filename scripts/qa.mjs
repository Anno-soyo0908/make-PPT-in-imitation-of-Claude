import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serializeQaReport } from './qa-report.mjs';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve('.browser-tools');
const { chromium } = await import('playwright');
const manifest = JSON.parse(await readFile('presentation.json', 'utf8'));
const directory = path.resolve(process.env.QA_REPORT_DIR || 'qa');
await mkdir(directory, { recursive: true });
const report = {
  status: 'running', createdAt: new Date().toISOString(), checks: [], errors: [], networkAttempts: [], warnings: [],
  environment: {}, performance: null,
  limitations: ['Visual review is recorded separately.', 'Frame timing on this machine is a measurement, not a hardware-independent guarantee.']
};
const url = pathToFileURL(path.resolve('dist/presentation.html')).href;
const parameters = scene => scene.parameters ?? (scene.parameter ? [scene.parameter] : []);
let browser;
let context;
let page;
const snapshot = () => page.evaluate(() => window.__CINEDECK__.snapshot());
const command = (name, ...args) => page.evaluate(({ name, args }) => window.__CINEDECK__[name](...args), { name, args });
const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const capture = name => page.screenshot({ path: path.join(directory, name), fullPage: true });

async function check(name, action, enabled = true) {
  if (process.env.QA_FILTER && !new RegExp(process.env.QA_FILTER).test(name)) { report.checks.push({ name, status: 'not-executed' }); return; }
  if (!enabled) { report.checks.push({ name, status: 'not-applicable' }); return; }
  try { await action(); report.checks.push({ name, status: 'passed' }); }
  catch (error) { report.checks.push({ name, status: 'failed', detail: error.message }); throw error; }
}

async function open(address = url) {
  await page.goto(address);
  await page.waitForFunction(() => Boolean(window.__CINEDECK__), { timeout: 30000 });
  const entry = page.getByRole('button', { name: '进入演示', exact: true });
  if (await entry.isVisible()) { await entry.click(); await command('mode', 'speaker'); await command('go', 0, 0); }
  await command('step', 0);
  await command('quality', 'balanced');
}

try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: process.env.GPU_MODE === 'hardware' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  report.environment = { browser: browser.version(), platform: process.platform, requestedGraphics: process.env.GPU_MODE === 'hardware' ? 'browser default' : 'SwiftShader software WebGL', views: [[1920,1080],[1366,768],[1024,768],[960,600],[390,844]] };
  context = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block',
    recordVideo: { dir: path.join(directory, 'video'), size: { width: 1280, height: 720 } } });
  await context.setOffline(true);
  await context.route(/^https?:/, route => { report.networkAttempts.push(route.request().url()); return route.abort(); });
  page = await context.newPage();
  page.on('request', request => { if (/^(https?|wss?):/.test(request.url())) report.networkAttempts.push(request.url()); });
  page.on('websocket', socket => report.networkAttempts.push(socket.url()));
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') report.errors.push(message.text());
    if (message.type() === 'warning') report.warnings.push(message.text());
  });
  await open();
  report.environment.gpu = (await snapshot()).renderer.gpu ?? 'not reported';
  report.environment.renderer = (await snapshot()).renderer.backend;
  report.environment.selection = process.env.QA_FILTER || 'all';
  const advanced = (await snapshot()).renderer.frozenRestarts !== undefined;
  await check('every beat and deterministic state restoration', async () => {
    for (let s = 0; s < manifest.scenes.length; s++) {
      for (let b = 0; b < manifest.scenes[s].beats.length; b++) {
        await command('go', s, b);
        const first = await snapshot();
        assert.equal(first.sceneIndex, s); assert.equal(first.beatIndex, b);
        await command('go', 0, 0); await command('go', s, b);
        assert.equal((await snapshot()).renderer.positionChecksum, first.renderer.positionChecksum);
        await capture(`scene-${s + 1}-beat-${b + 1}.png`);
      }
    }
  });
  await check('normal keyboard buttons and overview', async () => {
    await command('go', 0, 0);
    await page.keyboard.press('ArrowRight');
    if (manifest.scenes[0].beats.length > 1) assert.equal((await snapshot()).beatIndex, 1);
    await page.getByRole('button', { name: '上一节', exact: true }).click();
    assert.equal((await snapshot()).beatIndex, 0);
    await page.getByRole('button', { name: '总览', exact: true }).click();
    await page.locator('dialog button').nth(manifest.scenes.length - 1).click();
    assert.equal((await snapshot()).sceneIndex, manifest.scenes.length - 1);
  });
  await check('fullscreen and escape', async () => {
    await page.getByRole('button', { name: '全屏', exact: true }).click();
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    await page.evaluate(() => document.exitFullscreen());
    await page.getByRole('button', { name: '总览', exact: true }).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog').evaluate(node => node.open), false);
  });
  await check('all transition types endpoints and intermediate samples', async () => {
    for (let s = 1; s < manifest.scenes.length; s++) {
      await command('go', s - 1, manifest.scenes[s - 1].beats.length - 1); await command('next');
      const duration = manifest.scenes[s].transition.durationMs;
      for (let quarter = 0; quarter <= 4; quarter++) {
        if (quarter) await command('step', duration / 4);
        await capture(`transition-${s}-${quarter * 25}.png`);
      }
      assert.equal((await snapshot()).transition, null);
    }
  }, manifest.scenes.length > 1);
  await check('interrupted transitions preserve the displayed canvas', async () => {
    await command('go', 0, manifest.scenes[0].beats.length - 1);
    await command('next'); await command('step', manifest.scenes[1].transition.durationMs * 0.45);
    const before = await command('captureCanvas');
    await command('next');
    const interruptedRenderer = (await snapshot()).renderer;
    assert.ok(interruptedRenderer.frozenSource || interruptedRenderer.morphSourceActive);
    const after = await command('captureCanvas');
    await writeFile(path.join(directory, 'interruption-before.png'), Buffer.from(before.split(',')[1], 'base64'));
    await writeFile(path.join(directory, 'interruption-after.png'), Buffer.from(after.split(',')[1], 'base64'));
    report.continuity = await page.evaluate(async images => {
      async function pixels(data) {
        const image = new Image(); image.src = data; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      }
      const [first, second] = await Promise.all(images.map(pixels));
      let sum = 0, maximum = 0, changedChannels = 0;
      for (let i = 0; i < first.length; i++) {
        const difference = Math.abs(first[i] - second[i]); sum += difference;
        maximum = Math.max(maximum, difference); if (difference > 8) changedChannels++;
      }
      return { meanChannelError: sum / first.length, maximumChannelError: maximum, changedChannelFraction: changedChannels / first.length };
    }, [before, after]);
    assert.ok(report.continuity.meanChannelError < 0.2, JSON.stringify(report.continuity));
    assert.ok(report.continuity.maximumChannelError <= 8, JSON.stringify(report.continuity));
    assert.ok(await page.locator('.copy-ghost').count() <= 1);
    await command('step', 5000);
  }, advanced && manifest.scenes.length > 1);
  await check('beat copy reveals and restores during normal navigation', async () => {
    const index = manifest.scenes.findIndex(scene => scene.beats[1]?.copy?.title);
    const scene = manifest.scenes[index];
    await command('go', index, 0);
    const first = await page.locator('.content h1').textContent();
    await command('next'); await command('step', 50);
    assert.equal(await page.locator('.content h1').textContent(), first);
    await command('step', scene.beats[1].atMs);
    assert.equal(await page.locator('.content h1').textContent(), scene.beats[1].copy.title);
    await command('previous'); assert.equal(await page.locator('.content h1').textContent(), first);
  }, manifest.scenes.some(scene => scene.beats[1]?.copy?.title));
  await check('pause freezes camera particles content and transition', async () => {
    await command('go', 0, 0);
    if (manifest.scenes.length > 1) { await command('go', 0, manifest.scenes[0].beats.length - 1); await command('next'); }
    await command('step', 200); await command('pause', true);
    const before = await snapshot(); await command('step', 1000);
    const after = await snapshot();
    assert.equal(after.ambientMs, before.ambientMs);
    assert.equal(after.timeMs, before.timeMs);
    assert.equal(after.renderer.positionChecksum, before.renderer.positionChecksum);
    assert.deepEqual(after.transition, before.transition);
    await command('pause', false); await command('step', 5000);
  });
  await check('all interactive parameters preserve restore and affect sampled state', async () => {
    for (let s = 0; s < manifest.scenes.length; s++) {
      const scene = manifest.scenes[s];
      if (!parameters(scene).length) continue;
      await command('go', s, scene.beats.length - 1);
      for (const parameter of parameters(scene)) {
        await command('reset'); await command('go', s, scene.beats.length - 1);
        await command('mode', 'explore');
        const before = await snapshot();
        const field = page.locator(`input[data-parameter-id="${parameter.id}"]`).filter({ visible: true });
        await field.focus(); await page.keyboard.press(parameter.default === parameter.max ? 'Home' : 'End');
        assert.equal((await snapshot()).params[parameter.id], Number(await field.inputValue()));
        assert.notEqual((await snapshot()).renderer.positionChecksum, before.renderer.positionChecksum);
        await command('mode', 'speaker', false);
        assert.equal((await snapshot()).params[parameter.id], parameter.default);
        await command('mode', 'explore'); await command('parameter', parameter.min, parameter.id); await command('mode', 'speaker', true);
        assert.equal((await snapshot()).params[parameter.id], parameter.min);
      }
      await command('reset');
    }
  }, manifest.scenes.some(scene => parameters(scene).length));
  await check('rapid navigation and cinema completion', async () => {
    await page.setViewportSize({ width: 640, height: 480 }); await settle(); await command('quality', 'low');
    await command('go', 0, 0);
    const totalBeats = manifest.scenes.reduce((sum, scene) => sum + scene.beats.length, 0);
    await page.evaluate(count => { for (let i = 0; i < count; i++) window.__CINEDECK__.next(); }, totalBeats + 5);
    assert.equal((await snapshot()).sceneIndex, manifest.scenes.length - 1);
    await command('go', 0, 0); await command('mode', 'cinema');
    await page.evaluate(() => { for (let i = 0; i < 1000 && !window.__CINEDECK__.snapshot().finished; i++) window.__CINEDECK__.step(500); });
    assert.equal((await snapshot()).finished, true);
  });
  await check('resource counts stay stable after 50 complete cycles', async () => {
    for (let s = 0; s < manifest.scenes.length; s++) await command('go', s, 0);
    const before = (await snapshot()).renderer;
    await page.evaluate(count => {
      for (let i = 0; i < 50; i++) for (let s = 0; s < count; s++) window.__CINEDECK__.go(s, 0);
    }, manifest.scenes.length);
    const after = (await snapshot()).renderer;
    assert.equal(after.geometries, before.geometries); assert.equal(after.textures, before.textures);
  });
  await check('quality selection and WebGL context loss recovery', async () => {
    if (manifest.interaction?.controls === 'compact') await command('quality', 'high');
    else await page.getByLabel('画质', { exact: true }).selectOption('high');
    assert.equal((await snapshot()).renderer.quality, 'high');
    await command('quality', 'low');
    const parameterScene = manifest.scenes.findIndex(scene => parameters(scene).length);
    await command('go', Math.max(0, parameterScene), 0);
    const before = await snapshot(); await command('contextLoss');
    await page.waitForFunction(() => window.__CINEDECK__.snapshot().renderer.contextLost);
    assert.match(await page.locator('.status').textContent(), /恢复/);
    await command('step', 1000); assert.equal((await snapshot()).ambientMs, before.ambientMs);
    await command('contextRestore');
    await page.waitForFunction(() => window.__CINEDECK__.snapshot().renderer.recoveryCount > 0);
    assert.equal((await snapshot()).renderer.positionChecksum, before.renderer.positionChecksum);
    assert.equal((await snapshot()).pauseReasons.includes('context'), false);
    await capture('context-restored.png');
  }, advanced);
  await check('user-unlocked sound mute and pause', async () => {
    await page.getByRole('button', { name: '开启声音', exact: true }).click();
    await page.waitForFunction(() => window.__CINEDECK__.snapshot().audio?.state === 'running');
    assert.equal((await snapshot()).audio.muted, false);
    await command('pause', true);
    await page.waitForFunction(() => window.__CINEDECK__.snapshot().audio.gain < 0.001);
    await command('pause', false);
    await page.getByRole('button', { name: '静音', exact: true }).click();
    assert.equal((await snapshot()).audio.muted, true);
  }, Boolean(manifest.audio));
  await check('cinema controls recede and return on interaction', async () => {
    await command('go', 0, 0);
    await page.evaluate(() => document.activeElement?.blur());
    await command('mode', 'cinema');
    await page.waitForFunction(() => document.querySelector('#app').dataset.quiet === 'true');
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.footer')).opacity) < 0.05);
    await page.mouse.move(25, 25);
    await page.waitForFunction(() => document.querySelector('#app').dataset.quiet === 'false');
    await command('mode', 'speaker');
  }, advanced);
  await check('parameter interaction pauses cinema until explicit continuation', async () => {
    const index = manifest.scenes.findIndex(scene => parameters(scene).length);
    await command('go', index, manifest.scenes[index].beats.length - 1);
    await command('mode', 'cinema');
    const input = page.locator('input[type=range]').filter({ visible: true }).first();
    await input.focus(); await page.keyboard.press(Number(await input.inputValue()) === Number(await input.getAttribute('max')) ? 'Home' : 'End');
    assert.equal((await snapshot()).mode, 'explore');
    const before = (await snapshot()).timeMs;
    await command('step', 5000); assert.equal((await snapshot()).timeMs, before);
    await page.getByRole('button', { name: '保留参数继续', exact: true }).click();
    assert.equal((await snapshot()).mode, 'cinema');
    await command('mode', 'speaker'); await command('reset');
  }, !manifest.interaction?.manual && manifest.scenes.some(scene => parameters(scene).length));
  await check('all scenes readable across supported viewports', async () => {
    await command('quality', 'balanced');
    for (const [width, height] of report.environment.views) {
      await page.setViewportSize({ width, height }); await settle();
      for (let s = 0; s < manifest.scenes.length; s++) {
        await command('go', s, manifest.scenes[s].beats.length - 1);
        await capture(`viewport-${width}-scene-${s + 1}.png`);
        const overflow = await page.evaluate(() => {
          const issues = [];
          for (const node of document.querySelectorAll('h1,.description,.beat-text,.footer button,.parameter-box,.seek-capsule,.step-capsule')) {
            if (!node.getClientRects().length) continue;
            const bounds = node.getBoundingClientRect();
            if (bounds.left < -1 || bounds.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 2) issues.push(node.textContent);
          }
          if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('document horizontal overflow');
          for (const text of document.querySelectorAll('.eyebrow,h1,.description,.beat-text')) {
            if (!text.getClientRects().length) continue;
            const a = text.getBoundingClientRect();
            for (const panel of document.querySelectorAll('.parameter-box,.footer,.status,.seek-capsule,.step-capsule')) {
              if (!panel.getClientRects().length) continue;
              const b = panel.getBoundingClientRect();
              if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) issues.push(`${text.className || text.tagName} overlaps ${panel.className}`);
            }
          }
          const panels=[...document.querySelectorAll('.parameter-box,.footer,.seek-capsule,.step-capsule')].filter(node=>node.getClientRects().length);
          for(let i=0;i<panels.length;i++)for(let j=i+1;j<panels.length;j++) {
            const a=panels[i].getBoundingClientRect(),b=panels[j].getBoundingClientRect();
            if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)issues.push(`${panels[i].className} overlaps ${panels[j].className}`);
          }
          return issues;
        });
        assert.deepEqual(overflow, []);
      }
    }
  });
  await check('frame timing measurement', async () => {
    await page.setViewportSize({ width: 1366, height: 768 }); await settle(); await command('quality', 'balanced');
    const wave = manifest.scenes.findIndex(scene => scene.visual === 'wave');
    await command('go', Math.max(0, wave), 0);
    report.performance = await page.evaluate(() => new Promise(resolve => {
      const intervals = []; let previous;
      function frame(time) {
        if (previous !== undefined) intervals.push(time - previous);
        previous = time;
        if (intervals.length < 30) requestAnimationFrame(frame);
        else { intervals.sort((a,b) => a-b); resolve({ samples: intervals.length, medianFrameMs: intervals[15], p95FrameMs: intervals[28], quality: window.__CINEDECK__.snapshot().renderer.quality }); }
      }
      requestAnimationFrame(frame);
    }));
  });
  await check('reduced motion and full 2D fallback traversal', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); await open(`${url}?fallback=1`);
    assert.equal((await snapshot()).renderer.backend, 'canvas2d');
    for (let s = 0; s < manifest.scenes.length; s++) {
      await command('go', s, manifest.scenes[s].beats.length - 1); await capture(`fallback-scene-${s + 1}.png`);
    }
    if (manifest.scenes.length > 1) {
      await command('go', 0, manifest.scenes[0].beats.length - 1); await command('next');
      assert.equal((await snapshot()).transition?.type, 'fade'); await command('step', 120);
      assert.equal((await snapshot()).transition, null);
    }
  });
  await check('fallback parameters visibly change the rendered canvas', async () => {
    await open(`${url}?fallback=1`);
    for (let s = 0; s < manifest.scenes.length; s++) {
      for (const parameter of parameters(manifest.scenes[s])) {
        await command('go', s, manifest.scenes[s].beats.length - 1);
        await command('parameter', parameter.min, parameter.id);
        const before = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
        await command('parameter', parameter.max, parameter.id);
        const after = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
        assert.notEqual(after, before, `${manifest.scenes[s].id}.${parameter.id} has no visual effect in fallback`);
      }
    }
  }, manifest.scenes.some(scene => parameters(scene).length));
  await check('zero runtime shader errors and external network requests', async () => {
    assert.deepEqual(report.errors, []); assert.deepEqual(report.networkAttempts, []);
    assert.deepEqual(report.warnings.filter(message => /INVALID_OPERATION|has been removed|shader error/i.test(message)), []);
  });
  await check('idempotent release', async () => {
    await command('dispose'); await command('dispose'); assert.equal((await snapshot()).renderer.nodes, 0);
  });
  report.status = 'passed';
} catch (error) {
  report.status = 'failed'; report.failure = error?.stack ?? String(error); process.exitCode = 1;
} finally {
  await context?.close(); await browser?.close();
  await writeFile(path.join(directory, 'qa-report.json'), serializeQaReport(report));
  const passed = report.checks.filter(item => item.status === 'passed').length;
  const skipped = report.checks.filter(item => ['not-executed', 'not-applicable'].includes(item.status)).length;
  console.log(`${report.status}: ${passed} passed, ${skipped} skipped. See ${path.join(directory, 'qa-report.json')}`);
}
