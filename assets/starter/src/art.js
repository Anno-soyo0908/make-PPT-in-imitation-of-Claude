import * as THREE from 'three';

const COUNT = 64;
const smooth = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function randomGenerator(seed) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}

export function createArt({ canvas, manifest, onStatus }) {
  const random = randomGenerator(manifest.seed);
  const scattered = Array.from({ length: COUNT }, () => [(random() - 0.5) * 4.2, (random() - 0.5) * 3.8, (random() - 0.5) * 3.8]);
  const grid = Array.from({ length: COUNT }, (_, i) => [((i % 8) - 3.5) * 0.48, (Math.floor(i / 8) - 3.5) * 0.48, 0]);
  const lattice = Array.from({ length: COUNT }, (_, i) => [((i % 4) - 1.5) * 0.9, ((Math.floor(i / 4) % 4) - 1.5) * 0.9, (Math.floor(i / 16) - 1.5) * 0.9]);
  let width = 1;
  let height = 1;
  let disposed = false;
  let connectionCount = 0;
  let positionChecksum = '';
  let renderer;
  let fallback;
  let scene;
  let camera;
  let nodes;
  let edges;
  let geometry;
  let material;
  let edgeGeometry;
  let edgeMaterial;
  let context;
  const matrix = new THREE.Matrix4();
  const maxEdges = COUNT * (COUNT - 1) / 2;
  const edgePositions = new Float32Array(maxEdges * 6);
  const instanceColor = new THREE.Color();
  try {
    if (new URL(location.href).searchParams.has('fallback')) throw new Error('Requested 2D fallback');
    context = canvas.getContext('webgl2', { alpha: true, antialias: false });
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: false });
    renderer.setClearColor(0xf4f1ea, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, 9);
    geometry = new THREE.SphereGeometry(0.055, 12, 8);
    material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    nodes = new THREE.InstancedMesh(geometry, material, COUNT);
    for (let i = 0; i < COUNT; i++) nodes.setColorAt(i, instanceColor.set(i % 7 === 0 ? 0xc65b3a : 0x293c3c));
    edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3).setUsage(THREE.DynamicDrawUsage));
    edgeGeometry.setDrawRange(0, 0);
    edgeMaterial = new THREE.LineBasicMaterial({ color: 0x657b75, transparent: true, opacity: 0.33 });
    edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
    edges.frustumCulled = false;
    nodes.frustumCulled = false;
    scene.add(nodes, edges);
  } catch {
    renderer?.dispose();
    fallback = canvas.getContext('2d');
    if (!fallback) throw new Error('图形上下文不可用');
    onStatus('当前使用二维兼容画面，节拍和连接规则仍可操作。');
  }

  function positions(state, ambientMs, reducedMotion) {
    const id = manifest.scenes[state.sceneIndex].id;
    const time = state.timeMs;
    let values;
    if (id === 'points') {
      const spread = smooth(time / 1400);
      const order = smooth((time - 1400) / 1400);
      values = scattered.map((point, index) => point.map((value, axis) => lerp(value * spread * 0.7, grid[index][axis], order)));
    } else if (id === 'structure') {
      const loosen = smooth((time - 1500) / 1500);
      values = lattice.map((point, index) => point.map((value, axis) => lerp(value, scattered[index][axis], loosen)));
    } else values = scattered.map(point => [...point]);
    const angle = id === 'points' ? 0 : 0.25 + smooth(time / 1500) * 0.45 + (reducedMotion ? 0 : Math.sin(ambientMs / 7000) * 0.1);
    return values.map(([x, y, z]) => [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)]);
  }

  function render(frame) {
    if (disposed) return;
    let points = positions(frame.current, frame.ambientMs, frame.reducedMotion);
    const mix = smooth(frame.mix);
    if (frame.from) {
      const previous = positions(frame.from, frame.ambientMs, frame.reducedMotion);
      points = points.map((point, i) => point.map((value, axis) => lerp(previous[i][axis], value, mix)));
    }
    const sceneId = manifest.scenes[frame.current.sceneIndex].id;
    const threshold = frame.current.params.distance ?? (sceneId === 'structure' ? 1.05 : 0);
    const reveal = sceneId === 'connections' ? 0.55 + smooth(frame.current.timeMs / 1300) * 0.45 : 1;
    connectionCount = 0;
    const lines = [];
    for (let i = 0; i < COUNT; i++) {
      for (let j = i + 1; j < COUNT; j++) {
        const distance = Math.hypot(...points[i].map((value, axis) => value - points[j][axis]));
        if (distance < threshold * reveal) {
          lines.push([i, j]);
          edgePositions.set([...points[i], ...points[j]], connectionCount * 6);
          connectionCount++;
        }
      }
    }
    positionChecksum = `${points.flat().reduce((sum, value, i) => sum + value * (i + 1), 0).toFixed(6)}:${connectionCount}`;
    if (renderer) {
      points.forEach(([x, y, z], i) => { matrix.makeTranslation(x, y, z); nodes.setMatrixAt(i, matrix); });
      nodes.instanceMatrix.needsUpdate = true;
      edgeGeometry.attributes.position.needsUpdate = true;
      edgeGeometry.setDrawRange(0, connectionCount * 2);
      renderer.render(scene, camera);
    } else {
      fallback.clearRect(0, 0, width, height);
      const scale = Math.min(width, height) / 5.5;
      const project = point => [width / 2 + point[0] * scale, height / 2 - point[1] * scale];
      fallback.lineWidth = 1;
      fallback.strokeStyle = 'rgba(70,100,90,0.32)';
      fallback.beginPath();
      for (const [i, j] of lines) { fallback.moveTo(...project(points[i])); fallback.lineTo(...project(points[j])); }
      fallback.stroke();
      points.forEach((point, i) => {
        fallback.beginPath(); fallback.arc(...project(point), 3.5, 0, Math.PI * 2);
        fallback.fillStyle = i % 7 === 0 ? '#c65b3a' : '#293c3c'; fallback.fill();
      });
    }
    const status = document.querySelector('.status');
    if (status && sceneId === 'connections') status.textContent = `${COUNT} 个节点 · ${connectionCount} 条连接${fallback ? ' · 二维兼容模式' : ''}`;
    else if (status) status.textContent = fallback ? '二维兼容模式' : '';
  }

  return {
    render,
    resize(viewWidth, viewHeight, pixelRatio) {
      const mobile = viewWidth < 800;
      width = mobile ? viewWidth : viewWidth * 0.58;
      height = mobile ? Math.max(190, viewHeight * 0.35) : viewHeight * 0.64;
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      if (renderer) { renderer.setPixelRatio(pixelRatio); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
      else { canvas.width = Math.round(width * pixelRatio); canvas.height = Math.round(height * pixelRatio); fallback.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0); }
    },
    diagnostics() {
      return { backend: renderer ? 'webgl2' : 'canvas2d', nodes: disposed ? 0 : COUNT, connections: connectionCount, positionChecksum, geometries: disposed ? 0 : renderer?.info.memory.geometries ?? 0, drawCalls: renderer?.info.render.calls ?? 0 };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      geometry?.dispose(); material?.dispose(); edgeGeometry?.dispose(); edgeMaterial?.dispose();
      renderer?.dispose(); renderer?.forceContextLoss();
    }
  };
}
