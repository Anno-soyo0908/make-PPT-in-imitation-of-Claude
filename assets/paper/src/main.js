import { createDeck } from './runtime.js';
import { createArt } from './art.js';
import { validateManifest } from '../scripts/validate-manifest.mjs';
createDeck(validateManifest(JSON.parse(document.querySelector('#manifest').textContent)), createArt);
