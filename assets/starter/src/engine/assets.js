import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function decodeDataUrl(url) {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(url);
  if (!match) throw new Error('Expected an embedded base64 data URL');
  const text = atob(match[2]);
  return Uint8Array.from(text, character => character.charCodeAt(0)).buffer;
}

export function disposeTree(root) {
  const resources = new Set();
  root.traverse(object => {
    if (object.isInstancedMesh) resources.add(object);
    if (object.isLight) object.dispose?.();
    if (object.geometry) resources.add(object.geometry);
    for (const material of [].concat(object.material ?? [])) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  resources.forEach(resource => resource.dispose());
}

export async function loadEmbeddedGLB(dataUrl, { signal } = {}) {
  signal?.throwIfAborted();
  const buffer = decodeDataUrl(dataUrl);
  const view = new DataView(buffer);
  if (view.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error('Expected a binary glTF file');
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
  for (const item of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (item.uri && !item.uri.startsWith('data:')) throw new Error('GLB contains an external resource');
  }
  if (json.extensionsRequired?.some(name => /draco|basisu|meshopt/i.test(name))) throw new Error('Compressed GLB needs a separately bundled decoder');
  const result = await new GLTFLoader().parseAsync(buffer, '');
  if (signal?.aborted) { disposeTree(result.scene); signal.throwIfAborted(); }
  return result;
}
