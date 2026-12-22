import { createDeck } from './runtime.js';
import { createArt } from './art.js';
import { validateManifest } from '../scripts/validate-manifest.mjs';

try {
  const manifest = validateManifest(JSON.parse(document.querySelector('#manifest').textContent));
  createDeck(manifest, createArt);
} catch (error) {
  document.querySelector('#app').textContent = `演示无法启动。${error.message}`;
  console.error(error);
}
