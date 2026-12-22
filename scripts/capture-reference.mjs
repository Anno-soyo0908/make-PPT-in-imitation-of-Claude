import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = require('playwright');

const [input, output = 'reference-review'] = process.argv.slice(2);
if (!input) throw new Error('Usage: node capture-reference.mjs <local-video> [output-directory]');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(pathToFileURL(path.resolve(input)).href);
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  const duration = await page.locator('video').evaluate(video => { video.pause(); return video.duration; });
  for (const fraction of [0.04, 0.2, 0.38, 0.55, 0.73, 0.91]) {
    await page.locator('video').evaluate((video, time) => new Promise(resolve => {
      video.addEventListener('seeked', resolve, { once: true }); video.currentTime = time;
    }), duration * fraction);
    await page.screenshot({ path: path.join(output, `reference-${Math.round(duration * fraction)}s.png`) });
  }
  console.log(`Captured 6 reference frames. Duration ${duration.toFixed(2)} seconds.`);
} finally { await browser.close(); }
