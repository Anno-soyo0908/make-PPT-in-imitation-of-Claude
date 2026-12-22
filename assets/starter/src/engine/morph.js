import * as THREE from 'three';

// All poses describe the SAME UV domain. Vertex identity and triangle winding
// survive folding, seeking and interruption. Unrelated meshes need authored
// correspondence first; equal vertex counts alone do not establish it.
export function createSurfaceMorph({ segmentsU = 96, segmentsV = 48, poses }) {
  if (![segmentsU, segmentsV].every(n => Number.isInteger(n) && n >= 1 && n <= 512)) throw new Error('Invalid surface resolution');
  if (!poses || Object.keys(poses).length < 2) throw new Error('At least two corresponding poses are required');
  const count = (segmentsU + 1) * (segmentsV + 1);
  const targets = {};
  for (const [name, pose] of Object.entries(poses)) {
    const positions = new Float32Array(count * 3);
    for (let j = 0; j <= segmentsV; j++) for (let i = 0; i <= segmentsU; i++) {
      const point = pose(i / segmentsU, j / segmentsV);
      if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) throw new Error(`Invalid pose ${name}`);
      positions.set(point, (j * (segmentsU + 1) + i) * 3);
    }
    targets[name] = positions;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(Object.values(targets)[0].slice(), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(count * 2), indices = [];
  for (let j = 0; j <= segmentsV; j++) for (let i = 0; i <= segmentsU; i++) {
    uv.set([i / segmentsU, j / segmentsV], (j * (segmentsU + 1) + i) * 2);
    if (i < segmentsU && j < segmentsV) {
      const a = j * (segmentsU + 1) + i, b = a + segmentsU + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geometry.setIndex(indices);
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  return createMeshMorph({ geometry, targets, copyGeometry: false });
}

// Imported meshes may use this adapter when pose buffers have explicitly
// authored vertex correspondence (for example uncompressed GLB morph targets).
export function createMeshMorph({ geometry: inputGeometry, targets: inputTargets, copyGeometry = true }) {
  if (inputGeometry?.attributes?.position?.itemSize !== 3 || !inputTargets || Object.keys(inputTargets).length < 2) throw new Error('Geometry and corresponding targets required');
  const count = inputGeometry.attributes.position.count;
  const targets = Object.fromEntries(Object.entries(inputTargets).map(([name, value]) => {
    let array;
    if (value?.isBufferAttribute || value?.isInterleavedBufferAttribute) {
      if (value.itemSize !== 3 || value.count !== count) throw new Error(`Invalid corresponding target ${name}`);
      array = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) array.set([value.getX(i), value.getY(i), value.getZ(i)], i * 3);
    } else array = value;
    if (!array || array.length !== count * 3 || !Array.from(array).every(Number.isFinite)) throw new Error(`Invalid corresponding target ${name}`);
    return [name, new Float32Array(array)];
  }));
  const geometry = copyGeometry ? inputGeometry.clone() : inputGeometry;
  const position = inputGeometry.attributes.position;
  const editable = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) editable.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  if (!editable.every(Number.isFinite)) throw new Error('Invalid geometry positions');
  geometry.setAttribute('position', new THREE.BufferAttribute(editable, 3).setUsage(THREE.DynamicDrawUsage));
  let disposed = false;
  return {
    geometry, targets, count,
    snapshot: () => geometry.attributes.position.array.slice(),
    apply(weights, { source, progress = 1 } = {}) {
      if (disposed) throw new Error('Morph surface disposed');
      const entries = Object.entries(weights);
      if (!entries.length || entries.some(([key, weight]) => !targets[key] || !Number.isFinite(weight) || weight < 0)) throw new Error('Invalid morph weights');
      const sum = entries.reduce((total, [, weight]) => total + weight, 0);
      if (Math.abs(sum - 1) > 1e-6) throw new Error('Morph weights must sum to one');
      if (!Number.isFinite(progress) || progress < 0 || progress > 1 || (source && (source.length !== count * 3 || !source.every(Number.isFinite)))) throw new Error('Invalid morph source/progress');
      const output = geometry.attributes.position.array;
      for (let i = 0; i < output.length; i++) {
        let value = 0;
        for (const [key, weight] of entries) value += targets[key][i] * weight;
        output[i] = source ? source[i] * (1 - progress) + value * progress : value;
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals(); geometry.computeBoundingSphere();
      return output;
    },
    dispose() { if (!disposed) { disposed = true; geometry.dispose(); } }
  };
}

// C2 interpolation gives zero velocity and acceleration at authored pose stops.
export function morphEase(t) { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); }

export function sampleMorphWeights(keys, timeMs) {
  if (!Number.isFinite(timeMs)) throw new Error('Morph time must be finite');
  if (!keys.length || keys.some((key, i) => !Number.isFinite(key.atMs) || (i && key.atMs <= keys[i - 1].atMs))) throw new Error('Morph keys must have increasing finite times');
  if (timeMs <= keys[0].atMs) return { [keys[0].pose]: 1 };
  if (timeMs >= keys.at(-1).atMs) return { [keys.at(-1).pose]: 1 };
  const index = keys.findIndex(key => key.atMs > timeMs), a = keys[index - 1], b = keys[index];
  const t = morphEase((timeMs - a.atMs) / (b.atMs - a.atMs));
  if (a.pose === b.pose) return { [a.pose]: 1 };
  return { [a.pose]: 1 - t, [b.pose]: t };
}
