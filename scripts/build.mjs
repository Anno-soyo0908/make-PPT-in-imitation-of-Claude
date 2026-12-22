import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { validateManifest } from './validate-manifest.mjs';

const manifest = validateManifest(JSON.parse(await readFile('presentation.json', 'utf8')));
const result = await build({ entryPoints: ['src/main.js'], bundle: true, write: false, format: 'iife', target: 'es2020', minify: true, legalComments: 'inline',
  loader: { '.glb': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl', '.woff2': 'dataurl', '.mp3': 'dataurl', '.ogg': 'dataurl', '.wav': 'dataurl', '.glsl': 'text' }
});
const css = await readFile('src/style.css', 'utf8');
const license = JSON.stringify({
  cinedeck: await readFile('licenses/CineDeck-MIT.txt', 'utf8'),
  three: await readFile('licenses/three-MIT.txt', 'utf8')
}).replace(/</g, '\\u003c');
const json = JSON.stringify(manifest).replace(/</g, '\\u003c');
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const title = manifest.title.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css.replace(/<\/style/gi, '<\\/style')}</style></head><body><main id="app"></main><script id="manifest" type="application/json">${json}</script><script id="third-party-license" type="application/json">${license}</script><script>${js}</script></body></html>`;
await mkdir('dist', { recursive: true });
await writeFile('dist/presentation.html', html);
console.log(`Built dist/presentation.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB)`);
