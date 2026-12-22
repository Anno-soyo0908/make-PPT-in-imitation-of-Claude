import { createDeck } from './runtime.js';
import { createArt, prepareArt } from './art.js';
import { validateManifest } from '../scripts/validate-manifest.mjs';

const abort = new AbortController();
addEventListener('pagehide', () => abort.abort(), { once: true });
async function start() {
  try {
    const manifest = validateManifest(JSON.parse(document.querySelector('#manifest').textContent));
    document.querySelector('#app').textContent = '正在准备光的旅程…';
    await prepareArt({ signal: abort.signal });
    abort.signal.throwIfAborted();
    document.querySelector('#app').replaceChildren();
    createDeck(manifest, createArt);
  } catch (error) {
    if (!abort.signal.aborted) {
      document.querySelector('#app').textContent = `演示无法启动。${error.message}`;
      console.error(error);
    }
  }
}
start();
