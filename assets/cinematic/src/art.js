import * as THREE from 'three';
import { createCinematicStage } from './engine/stage.js';
import { emitter, prism } from './bench.js';
import { practical, response, brushedMetal } from './engine/practicals.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createWaveMaterial } from './engine/materials.js';
import { createParticleField } from './engine/particles.js';
import { disposeTree, loadEmbeddedGLB } from './engine/assets.js';
import { smooth } from './engine/timeline.js';
import detectorUrl from '../assets/detector.glb';
import { createLightFallback } from './fallback.js';
import { sampleInterference, relativeIntensity as calculateIntensity } from './engine/optics.js';

let detectorModel;
export async function prepareArt(options) {
  detectorModel = await loadEmbeddedGLB(detectorUrl, options);
}

function world(color) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(color);
  scene.fog = new THREE.Fog(color, 12, 32);
  const key = new THREE.SpotLight('#ffe5b3', 110, 30, 0.6, 0.7, 1.5);
  key.position.set(-4, 7, 5); key.castShadow = true;
  key.shadow.mapSize.set(512, 512); key.shadow.bias = -0.001;
  const fill = new THREE.PointLight('#74ccd0', 23, 20, 1.6); fill.position.set(4, 1, -3);
  scene.add(key, fill, new THREE.HemisphereLight('#e3e8e5', '#26333b', 1.3));
  return scene;
}

function mesh(geometry, material, scene, position = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.fromArray(position); object.castShadow = true; object.receiveShadow = true;
  scene.add(object); return object;
}

function floor(scene, color, y = -2) {
  const object = mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.18 }), scene, [0, y, 0]);
  object.rotation.x = -Math.PI / 2;
}

function complete(scene, anchor, sample, checksum, features, landmarks = {}) {
  return { world: scene, anchor, sample, checksum, features, landmarks, dispose() { disposeTree(scene); } };
}

function curveLabel(text, color) {
  const canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#081725dd'; context.beginPath(); context.roundRect(0, 0, 192, 64, 12); context.fill();
  context.font = '500 36px "Segoe UI", sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle';
  context.fillStyle = color; context.fillText(text, 96, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set(0.85, 0.28, 1); return sprite;
}

function wave({ seed }) {
  const scene = world('#031d27');
  const material = createWaveMaterial();
  const surface = mesh(new THREE.PlaneGeometry(10, 8, 200, 180), material, scene, [0, -0.6, 0]);
  material.uniforms.uSection.value = 0;
  const anchor = mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe9bb' }), scene);
  const particles = createParticleField({ seed, color: '#80cbd1' }); scene.add(particles.object);
  return complete(scene, anchor, frame => {
    material.uniforms.uTime.value = frame.seconds;
    material.uniforms.uAmplitude.value = 0.22 + smooth(frame.timeMs / 4200) * 0.16;
    material.uniforms.uSection.value = response(frame.timeMs,2700,4100);
    const h = (Math.sin(-frame.seconds*1.2)+Math.sin(frame.seconds*.8))*material.uniforms.uAmplitude.value;
    anchor.position.set(0, -.6+h, 0);
    particles.sample(frame.seconds * 1000, 0.5, 0.15); particles.setCount(frame.quality.particles);
  }, () => [material.uniforms.uTime.value, material.uniforms.uAmplitude.value, surface.position.y], ['custom-shader', 'wave-field', 'particles'],{probe:anchor});
}

function interference() {
  const scene = world('#10132d');
  const curves = [];
  const bands = [];
  const labels = [];
  const count = 220;
  for (const color of ['#70d3d3', '#f0ba79', '#f8efdd']) {
    const positions = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true })); line.frustumCulled = false;
    scene.add(line); curves.push(line);
    const label = curveLabel(['A', 'B', 'A + B'][labels.length], color);
    label.position.set(-3.58, [1.2, 0, -1.55][labels.length], 0); scene.add(label); labels.push(label);
    const bandGeometry = new THREE.BufferGeometry();
    bandGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    bandGeometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    const indices = [];
    for (let i = 0; i < count - 1; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    bandGeometry.setIndex(indices);
    const band = mesh(bandGeometry, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12, metalness: 0.45, roughness: 0.25, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }), scene);
    band.frustumCulled = false; band.castShadow = false; bands.push(band);
  }
  const anchor = mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: '#f7c77c' }), scene);
  let relativeIntensity = 1;
  return complete(scene, anchor, frame => {
    const phase = frame.params.phase ?? 0;
    const amplitude = frame.params.amplitude ?? 0.5;
    relativeIntensity = calculateIntensity(phase);
    curves.forEach((line, index) => {
      const values = line.geometry.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1) - 0.5) * 6;
        const wave = sampleInterference(x, frame.seconds, phase, amplitude);
        values[i * 3] = x;
        values[i * 3 + 1] = [wave.first + 1.2, wave.second, wave.sum - 1.55][index];
        values[i * 3 + 2] = 0;
        const slopeA = amplitude * 2.5 * Math.cos(x * 2.5 - frame.seconds);
        const slopeB = amplitude * 2.5 * Math.cos(x * 2.5 - frame.seconds + phase);
        const slope = [slopeA, slopeB, slopeA + slopeB][index];
        const normalLength = Math.hypot(slope, 1);
        for (let side = 0; side < 2; side++) {
          const offset = i * 6 + side * 3;
          bands[index].geometry.attributes.position.array.set([x, values[i * 3 + 1], side === 0 ? -0.15 : 0.15], offset);
          bands[index].geometry.attributes.normal.array.set([-slope / normalLength, 1 / normalLength, 0], offset);
        }
      }
      line.geometry.attributes.position.needsUpdate = true;
      const reveal = index === 2 ? smooth((frame.timeMs - 800) / 1000) : 1;
      line.material.opacity = reveal;
      labels[index].material.opacity = reveal;
      labels[index].scale.set(frame.viewport.width < 800 ? 1.2 : 0.85, frame.viewport.width < 800 ? 0.4 : 0.28, 1);
      bands[index].material.opacity = reveal * 0.65;
      bands[index].geometry.attributes.position.needsUpdate = true;
      bands[index].geometry.attributes.normal.needsUpdate = true;
    });
    anchor.position.set(-3, 1.2 + amplitude * Math.sin(-7.5 - frame.seconds), 0);
  }, () => [relativeIntensity, curves[2].geometry.attributes.position.array[1]], ['custom-shader', 'interference', 'interactive-parameters'],{A:labels[0],B:labels[1],sum:labels[2]});
}

function sensor({ presentation }) {
  const scene = world('#07131e');
  scene.environmentIntensity=.48;
  floor(scene, '#0b1924', -2.1);
  const geometry = new RoundedBoxGeometry(.323,.1,.323,2,.006);
  const material = new THREE.MeshStandardMaterial({ color: 'white', metalness: .45, roughness: .39 });
  const cells = new THREE.InstancedMesh(geometry, material, 144);
  cells.castShadow = true; cells.receiveShadow = true; scene.add(cells);
  mesh(new RoundedBoxGeometry(4.98,.3,4.98,4,.08), brushedMetal('#26435b',73), scene, [0, -1.67, 0]);
  const pins = new THREE.InstancedMesh(new THREE.BoxGeometry(.074,.09,.86),brushedMetal('#c99149',21),96);
  const pin = new THREE.Object3D();
  for(let i=0;i<96;i++) {
    const a = Math.floor(i/24)*Math.PI/2;
    pin.position.set((i%24-11.5)*.19,-1.69,2.86).applyAxisAngle(new THREE.Vector3(0,1,0),a);
    pin.rotation.y=a;pin.updateMatrix();pins.setMatrixAt(i,pin.matrix);
  }
  scene.add(pins);
  const signal = practical(scene,[0,1,0],{color:'#ffb442',power:1.2,range:5,diameter:2.2,opacity:.47});
  const detector = detectorModel.scene.clone(true);
  detector.position.set(0, 0.55, 0); detector.scale.setScalar(0.45); scene.add(detector);
  const arrival = mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe4a1' }), scene);
  const anchor = new THREE.Object3D(); anchor.position.set(0, -0.8, 0); scene.add(anchor);
  const instance = new THREE.Object3D(); const color = new THREE.Color();
  let signature = 0;
  const experimentIndex = presentation.scenes.findIndex(definition => definition.visual === 'interference');
  return complete(scene, anchor, frame => {
    const reveal = response(frame.timeMs,520,2300);
    const phase = frame.parametersByScene?.[experimentIndex]?.phase ?? 0;
    const receivedIntensity = calculateIntensity(phase);
    const energy = reveal*receivedIntensity;
    signal.set(energy);
    signal.light.position.y=-.65+energy*1.95;
    detector.position.y=1.87-1.02*response(frame.timeMs,0,600);
    signature = 0;
    for (let i = 0; i < 144; i++) {
      const x = (i % 12 - 5.5) * 0.38;
      const z = (Math.floor(i / 12) - 5.5) * 0.38;
      const strength = Math.exp(-(x * x + z * z) / 2) * reveal * receivedIntensity;
      const height = 0.15 + strength * 1.9;
      instance.position.set(x,-1.45+height/2,z);
      instance.scale.set(1,height*10,1);instance.updateMatrix();
      cells.setMatrixAt(i, instance.matrix);
      color.setRGB(.053+strength*1.62,.19+strength*.53,.24-strength*.13); cells.setColorAt(i, color);
      signature += height;
    }
    cells.instanceMatrix.needsUpdate = true; cells.instanceColor.needsUpdate = true;
    arrival.position.set(0, 2.4 - response(frame.timeMs,0,580)*3.6, 0); arrival.visible=frame.timeMs<580;

  }, () => [signature, arrival.position.y, signal.light.intensity], ['instancing', 'physical-materials', 'semantic-anchor', 'embedded-glb'],{array:anchor});
}

export function createArt({ canvas, manifest, onStatus, onContext }) {
  const stage = createCinematicStage({ canvas, manifest, onStatus, onContext,
    factories: { emitter, prism, wave, interference, sensor },
    fallbackFactory: () => createLightFallback(canvas, manifest, onStatus)
  });
  const render = stage.render;
  stage.render = frame => {
    render(frame);
    if (stage.diagnostics().contextLost) return;
    if (manifest.scenes[frame.current.sceneIndex].visual === 'interference' && stage.diagnostics().backend === 'webgl2') {
      const phase = frame.current.params.phase ?? 0;
      onStatus(frame.current.timeMs >= 1800 ? `相对强度 ${calculateIntensity(phase).toFixed(3)} · 理想同频等幅模型` : '');
    } else if (manifest.scenes[frame.current.sceneIndex].visual === 'sensor' && stage.diagnostics().backend === 'webgl2') {
      const experimentIndex = manifest.scenes.findIndex(scene => scene.visual === 'interference');
      const phase = frame.parametersByScene?.[experimentIndex]?.phase ?? 0;
      onStatus(`沿用相位实验 · 归一化接收强度 ${calculateIntensity(phase).toFixed(3)}`);
    } else if (stage.diagnostics().backend === 'webgl2' && !stage.diagnostics().contextLost) onStatus('');
  };
  return stage;
}
