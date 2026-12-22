import { mkdir, writeFile } from 'node:fs/promises';

// A locally authored tetrahedral detector crystal, with all buffers inside GLB.
const positions = new Float32Array([0, 0.7, 0, -0.6, -0.3, 0.4, 0.6, -0.3, 0.4, 0, -0.3, -0.65]);
const indices = new Uint16Array([0, 2, 1, 0, 3, 2, 0, 1, 3, 1, 2, 3]);
const binary = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
const document = {
  asset: { version: '2.0', generator: 'CineDeck original detector crystal' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'detector-crystal' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  materials: [{ name: 'polished-detector', pbrMetallicRoughness: { baseColorFactor: [0.65, 0.42, 0.15, 1], metallicFactor: 0.85, roughnessFactor: 0.22 } }],
  buffers: [{ byteLength: binary.length }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-0.6, -0.3, -0.65], max: [0.6, 0.7, 0.4] },
    { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' }
  ]
};
const text = Buffer.from(JSON.stringify(document));
const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + json.length + binary.length, 8);
const jsonHeader = Buffer.alloc(8); jsonHeader.writeUInt32LE(json.length, 0); jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(binary.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
await mkdir(new URL('../assets/cinematic/assets/', import.meta.url), { recursive: true });
await writeFile(new URL('../assets/cinematic/assets/detector.glb', import.meta.url), Buffer.concat([header, jsonHeader, json, binHeader, binary]));
console.log('Created original embedded detector.glb');
