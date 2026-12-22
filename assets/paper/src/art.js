import { createSweep, attachDraftReveal } from './engine/sweep.js';
const fold = createSweep({startMs:0,endMs:5200,spread:.68});
import * as THREE from 'three';
import { createCinematicStage } from './engine/stage.js';
import { createSurfaceMorph, sampleMorphWeights, morphEase } from './engine/morph.js';
import { disposeTree } from './engine/assets.js';
import { seededRandom } from './engine/timeline.js';
import { createSurfaceFinish, createContactShade } from './engine/surface-finish.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clay = '#bc3827', ink = '#302b26';
const poses = {
  sheet: (u, v) => [(u - .5) * 7.6, .45, (v - .5) * 5.2],
  pleat: (u, v) => [(u - .5) * 6.6, .45 + .46 * (1 - Math.abs(((u * 12) % 1) * 2 - 1)), (v - .5) * 5.2],
  vault: (u, v) => [3.8 * Math.sin((u - .5) * 2.2), .45 + 3.1 * (Math.cos((u - .5) * 2.2) - Math.cos(1.1)) + .1 * Math.sin(u * Math.PI * 24), (v - .5) * 5.2],
  canopy: (u, v) => [(u - .5) * 7.2, .45 + 2.5 * Math.sin(u * Math.PI) * (.65 + .35 * Math.cos((v - .5) * Math.PI * 2)) + .38 * Math.sin(v * Math.PI * 3) * Math.sin(u * Math.PI * 2) + .09 * Math.sin(u * Math.PI * 24), (v - .5) * 5.8]
};

function box(world, size, position, material, bevel = 0) {
  const object = new THREE.Mesh(bevel ? new RoundedBoxGeometry(...size, 2, bevel) : new THREE.BoxGeometry(...size), material);
  object.position.fromArray(position); object.castShadow = true; object.receiveShadow = true; world.add(object); return object;
}
function label(text, { color = ink, width = 3, size = 38 } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 128;
  const ctx = canvas.getContext('2d'); ctx.font = `500 ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`;
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, 16, 64);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const object = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  object.scale.set(width, width / 8, 1); return object;
}
function person(world, x, z, scale, material) {
  const group = new THREE.Group(); group.position.set(x, .18, z); group.scale.setScalar(scale);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.07, .095, .24, 12), material); body.position.y = .34;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.067, 16, 10), material); head.position.y = .53;
  group.add(body, head);
  for(const sign of [-1,1]) {
    const leg=new THREE.Mesh(new THREE.CylinderGeometry(.029,.034,.24,10),material);leg.position.set(sign*.043,.12,0);group.add(leg);
    const arm=new THREE.Mesh(new THREE.CylinderGeometry(.022,.026,.22,10),material);arm.position.set(sign*.105,.32,0);arm.rotation.z=sign*.12;group.add(arm);
    const foot=new THREE.Mesh(new THREE.BoxGeometry(.055,.035,.09),material);foot.position.set(sign*.043,.017,.02);group.add(foot);
  }
  group.traverse(o => { if (o.isMesh) o.castShadow = true; }); world.add(group); return group;
}
function paperWorld({ definition }) {
  const world = new THREE.Scene(); world.background = new THREE.Color('#e9e3d7'); world.environmentIntensity = .25; world.fog = new THREE.Fog('#e9e3d7', 30, 70);
  const sun = new THREE.DirectionalLight('#fff2d8', 2.4); sun.position.set(-5, 9, 4); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 35 }); sun.shadow.bias = -.0003;
  sun.shadow.normalBias=.025;sun.shadow.radius=2.5;
  world.add(sun, new THREE.HemisphereLight('#bfd1df', '#65523e', .7));
  const limestone = createSurfaceFinish('stone','#b9b4a7',81);
  const plaster = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: .92 });
  const red = new THREE.MeshStandardMaterial({ color: clay, roughness: .7 });
  const joint = new THREE.MeshStandardMaterial({ color: '#a89a82', roughness: .95 });
  const graphite = new THREE.MeshStandardMaterial({ color: ink, roughness: .8 });
  box(world, [90, .2, 90], [0, -.6, 0], limestone);
  box(world, [9.2, .55, 7.5], [0, -.22, 0], plaster, .045);
  box(world, [9.6, .06, 7.9], [0, -.52, 0], graphite, .018);
  const baseShade=createContactShade(12,10,.3);baseShade.position.y=-.494;world.add(baseShade);
  // Open courtyard gallery: distant foliage, window reveals, middle-ground
  // pavilion and a foreground model-making desk establish separate scales.
  box(world, [32, 1.1, .5], [0, 7.8, -10], plaster);
  box(world, [32, 1.1, .7], [0, .1, -10], limestone);
  for (let i = -4; i <= 4; i++) {
    box(world, [.32, 8, .7], [i * 3.4, 3.7, -10], plaster);
    box(world, [.07, .05, 3], [i * 3.4, 7.2, -8.5], graphite);
    box(world, [.035, .015, 22], [i * 3.4, -.49, -5], joint);
  }
  const garden = new THREE.MeshStandardMaterial({ color: '#5d6550', roughness: 1 });
  box(world, [38, .16, 12], [0, -.41, -16], garden);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.1, .17, 4.5, 7), new THREE.MeshStandardMaterial({ color: '#71634b', roughness: 1 }), 13);
  const foliage = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 3), new THREE.MeshStandardMaterial({ color: '#626e4d', roughness: 1 }), 13 * 5 * 80);
  const random = seededRandom(218);
  const transform = new THREE.Object3D(), tint = new THREE.Color();
  for (let i = 0; i < 13; i++) {
    const x = (i - 6) * 2.6, z = -14 - (i % 3) * 2;
    transform.position.set(x, 1.8, z); transform.scale.set(1, 1, 1); transform.updateMatrix(); trunks.setMatrixAt(i, transform.matrix);
    for (let j = 0; j < 5; j++) {
      const cx = x + Math.sin(j * 2.4 + i) * 1.15, cy = 4.3 + Math.cos(j * 1.8 + i) * .8, cz = z + Math.cos(j * 2.4) * 1.1;
      for (let leaf = 0; leaf < 80; leaf++) {
        const angle = random() * Math.PI * 2, vertical = random() * 2 - 1, radius = Math.cbrt(random());
        const ring = Math.sqrt(1 - vertical * vertical) * radius;
        transform.position.set(cx + Math.cos(angle) * ring * 1.4, cy + vertical * radius * 1.7, cz + Math.sin(angle) * ring * 1.3);
        transform.scale.set(.13 + random() * .08, .035, .26 + random() * .1); transform.rotation.set(random() * 2, angle, random()); transform.updateMatrix();
        const index = (i * 5 + j) * 80 + leaf; foliage.setMatrixAt(index, transform.matrix);
        foliage.setColorAt(index, tint.setHSL(.18 + random() * .05, .20 + random() * .14, .28 + random() * .17));
      }
    }
    transform.rotation.set(0, 0, 0);
  }
  trunks.castShadow = true; foliage.castShadow = true; world.add(trunks, foliage);
  const timber = createSurfaceFinish('wood','#805c3b',91);
  box(world, [3.2, .13, 2], [-6.8, .85, 2.8], timber, .025);
  for (const x of [-8.1, -5.5]) for (const z of [2.05, 3.55]) box(world, [.08, 1.3, .08], [x, .15, z], graphite);
  for (let i = 0; i < 6; i++) {
    const page = box(world, [1.4, .012, 1], [-6.9 + i * .035, .93 + i * .018, 2.65], plaster); page.rotation.y = i * .035;
  }
  const ruler = box(world, [2.3, .018, .08], [-6.7, .95, 3.5], red); ruler.rotation.y = -.15;
  for (let i = 0; i < 3; i++) {
    const exhibit = box(world, [1.1, .65 + i * .15, 1.1], [-7 + i * 2.1, -.12 + i * .075, -6.6], plaster);
    const form = new THREE.Mesh(new THREE.TorusGeometry(.31, .035, 8, 32, Math.PI), red);
    form.position.set(exhibit.position.x, .55 + i * .15, -6.6); world.add(form);
  }
  const chapter = label('PAPER / STRUCTURE     —     A CONTINUOUS STUDY', { width: 5.5, size: 32 });
  chapter.position.set(-.5, .16, 3.2); world.add(chapter);
  const surface = createSurfaceMorph({ segmentsU: 144, segmentsV: 64, poses });
  const unscaledTargets={vault:surface.targets.vault.slice(),canopy:surface.targets.canopy.slice()};
  const paper = createSurfaceFinish('paper','#f0e9d8',17);
  paper.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 paperUV;').replace('#include <uv_vertex>', '#include <uv_vertex>\npaperUV=uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 paperUV;').replace('#include <color_fragment>', `#include <color_fragment>
      if(paperUV.y<.008 || paperUV.y>.992) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.13,.075),.85);`);
  };
  const reveal = attachDraftReveal(paper,{columns:24,rows:16});
  const wave = new Float32Array(145);
  if (definition.study===0) surface.targets.wave = surface.targets.sheet.slice();
  const shell = new THREE.Mesh(surface.geometry, paper); shell.castShadow = true; shell.receiveShadow = true; world.add(shell);
  const boundary=[];
  for(let i=0;i<=144;i++)boundary.push(i);
  for(let j=1;j<=64;j++)boundary.push(j*145+144);
  for(let i=143;i>=0;i--)boundary.push(64*145+i);
  for(let j=63;j>=1;j--)boundary.push(j*145);
  const edgeGeometry=new THREE.BufferGeometry(),edgePositions=new Float32Array(boundary.length*6),edgeIndices=[];
  edgeGeometry.setAttribute('position',new THREE.BufferAttribute(edgePositions,3));
  for(let i=0;i<boundary.length;i++){const a=i*2,b=((i+1)%boundary.length)*2;edgeIndices.push(a,a+1,b,a+1,b+1,b);}
  edgeGeometry.setIndex(edgeIndices);
  world.add(new THREE.Mesh(edgeGeometry,new THREE.MeshStandardMaterial({color:'#c9b18e',roughness:.94,side:THREE.DoubleSide})));
  const sectionGeometry = new THREE.BufferGeometry();
  sectionGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(145 * 2 * 3), 3));
  const sectionIndices = [];
  for (let i = 0; i < 144; i++) { const a = i * 2; sectionIndices.push(a, a+1, a+2, a+1, a+3, a+2); }
  sectionGeometry.setIndex(sectionIndices);
  world.add(new THREE.Mesh(sectionGeometry, new THREE.MeshBasicMaterial({ color: clay, side: THREE.DoubleSide })));
  const ribs = [];
  for (let k = 0; k <= 16; k++) {
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(145 * 3), 3));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: k === 8 ? clay : '#9a8060', transparent: true, opacity: k === 8 ? 1 : .23 }));
    world.add(line); ribs.push(line);
  }
  const columns = [];
  for (const u of [0, 1]) for (const v of [.06, .5, .94]) columns.push({ u, v, object: box(world, [.065, .45, .065], [0, 0, 0], graphite) });
  const figures = [person(world, -2, 1.1, 1, red), person(world, .7, 2, .9, graphite), person(world, 3.9, -1.2, 1.1, red)];
  const benches = [-1.4, 1.4].map(x => {
    const seat = new THREE.Group(); world.add(seat);
    for(let slat=0;slat<3;slat++)box(seat,[1.2,.065,.115],[x,.34,.17+slat*.13],timber,.012);
    for (const dx of [-.45, .45]) box(seat, [.05, .23, .28], [x + dx, .2, .3], graphite);
    return seat;
  });
  const section = label('A — A     /     CONTINUOUS SECTION', { color: clay, width: 4.7, size: 29 }); section.position.set(.3, 3.6, -.1); world.add(section);
  const anchor = new THREE.Object3D(); anchor.position.set(0, 1, 0); world.add(anchor);
  let appearance = {front:0,ink:0};
  let lastWeights, lastChecksum = [], lastRise = 1;
  const sample = frame => {
    let weights, front=0, ink=0;
    if (definition.study === 0) {
      const phase = fold(frame.timeMs,frame.reducedMotion);
      const t = phase.progress;
      ink = frame.reducedMotion ? 0 : morphEase(t/.22)*morphEase((1-t)/.22);
      front=phase.front;
      for (let i=0;i<=144;i++) wave[i]=phase.at(i/144);
      const {sheet,pleat,wave:target}=surface.targets;
      // Contract horizontally as a whole so the moving front never reverses vertex order.
      const shrink = morphEase(t);
      for(let i=0;i<target.length;i+=3){
        target[i]=sheet[i]+(pleat[i]-sheet[i])*shrink;
        target[i+1]=sheet[i+1]+(pleat[i+1]-sheet[i+1])*wave[(i/3)%145];
      }
      weights={wave:1};
    }
    else if (definition.study === 1) weights = sampleMorphWeights([{ atMs: 0, pose: 'pleat' }, { atMs: 5800, pose: 'vault' }], frame.timeMs);
    else {
      lastRise = (frame.params?.rise ?? 100) / 100;
      const amount = morphEase(frame.timeMs / 6000);
      weights = { vault: 1 - amount, canopy: amount };
      for(const key of ['vault','canopy'])for(let i=1;i<surface.targets[key].length;i+=3)surface.targets[key][i]=.45+(unscaledTargets[key][i]-.45)*lastRise;
    }
    const source = frame.appearanceSource;
    if (source) {
      const mix = frame.morphProgress;
      if (!ink) front=source.front;
      else if (source.ink) front=source.front+(front-source.front)*mix;
      ink=source.ink+(ink-source.ink)*mix;
    }
    appearance={front,ink};
    reveal(front,ink);
    lastWeights = weights;
    const output = surface.apply(weights, { source: frame.morphSource, progress: frame.morphProgress ?? 1 });
    const normals=surface.geometry.attributes.normal.array;
    boundary.forEach((vertex,i)=>{const k=vertex*3;edgePositions.set([output[k],output[k+1],output[k+2],output[k]-normals[k]*.022,output[k+1]-normals[k+1]*.022,output[k+2]-normals[k+2]*.022],i*6);});
    edgeGeometry.attributes.position.needsUpdate=true;edgeGeometry.computeVertexNormals();edgeGeometry.computeBoundingSphere();
    const strip = sectionGeometry.attributes.position.array;
    for (let i = 0; i <= 144; i++) {
      const index = (32 * 145 + i) * 3;
      strip.set([output[index], output[index+1]+.025, output[index+2]-.026, output[index], output[index+1]+.025, output[index+2]+.026], i*6);
    }
    sectionGeometry.attributes.position.needsUpdate = true; sectionGeometry.computeBoundingSphere();
    for (let k = 0; k <= 16; k++) {
      const array = ribs[k].geometry.attributes.position.array;
      const row = k * 4;
      for (let i = 0; i <= 144; i++) { const index = (row * 145 + i) * 3; array.set([output[index], output[index + 1] + .012, output[index + 2]], i * 3); }
      ribs[k].geometry.attributes.position.needsUpdate = true; ribs[k].geometry.computeBoundingSphere();
    }
    columns.forEach(({ u, v, object }) => {
      const i = (Math.round(v * 64) * 145 + u * 144) * 3, height = Math.max(.01, output[i + 1] - .08);
      object.position.set(output[i], .08 + height / 2, output[i + 2]); object.scale.y = height / .45;
    });
    const occupancy = morphEase((output[(32 * 145 + 72) * 3 + 1] - 1.9) / .3);
    figures.forEach(f => { f.visible = occupancy > .01; f.position.y = .08; });
    benches.forEach(seat => { seat.visible = occupancy > .01; });
    section.visible = true;
    chapter.visible = false;
    section.visible = false;
    lastChecksum = [output[0], output[72 * 3 + 1], output[(32 * 145 + 72) * 3 + 1], lastRise];
  };
  sample({ timeMs: 0, params: {}, morphProgress: 1 });
  return { world, anchor, sample, checksum: () => lastChecksum, morphFamily: 'paper-shell-145x65-v1', captureMorph: () => surface.snapshot(), captureAppearance: () => ({...appearance}),
    morphDiagnostics: () => ({ vertices: surface.count, triangles: surface.geometry.index.count / 3, weights: lastWeights, appearance, foldSamples: definition.study===0 ? [wave[3],wave[72],wave[141]] : null, sectionHeight: lastChecksum[2], rise: lastRise }),
    dispose() { disposeTree(world); } };
}

function fallback(canvas, manifest, onStatus) {
  const ctx = canvas.getContext('2d'); let w = 1, h = 1, checksum = '', disposed = false;
  return { handlesTransitions: false,
    resize(width, height, ratio) { w = width; h = height; canvas.width = w * ratio; canvas.height = h * ratio; ctx.setTransform(ratio, 0, 0, ratio, 0, 0); },
    render(frame) {
      if (disposed) return;
      const s = frame.current, study = manifest.scenes[s.sceneIndex].study, t = morphEase(s.timeMs / (study === 0 ? 5200 : study === 1 ? 5800 : 6000));
      const phase = fold(s.timeMs,frame.reducedMotion);
      const amount = study === 2 ? (s.params.rise ?? 100) / 100 : 1;
      ctx.fillStyle = '#e8dfce'; ctx.fillRect(0, 0, w, h);
      const cx = w < 800 ? w * .5 : w * .7, cy = h * .63, scale = Math.min(w * .1, h * .13);
      ctx.fillStyle = '#cbbda5'; ctx.fillRect(cx - scale * 3.8, cy, scale * 7.6, scale * .4);
      let sum = 0;
      for (let row = 0; row <= 15; row++) {
        ctx.beginPath();
        for (let i = 0; i <= 144; i++) {
          const u = i / 144, v = row / 15, a = poses[study === 0 ? 'sheet' : study === 1 ? 'pleat' : 'vault'](u, v), b = poses[study === 0 ? 'pleat' : study === 1 ? 'vault' : 'canopy'](u, v);
          const p = a.map((value, axis) => value + (b[axis]-value)*(study===0 && axis===1 ? phase.at(u) : t));
          p[1]=.45+(p[1]-.45)*amount;
          const x = cx + (p[0] + p[2] * .36) * scale * .7, y = cy + (p[2] * .25 - p[1]) * scale * .7;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); sum += p[1];
        }
        ctx.strokeStyle = row === 8 ? clay : '#77634d'; ctx.lineWidth = row === 8 ? 2.5 : 1; ctx.stroke();
      }
      checksum = sum.toFixed(5); onStatus('二维剖面模式 · 展示形态关系，不含三维材质与阴影');
    }, diagnostics: () => ({ backend: 'canvas2d', nodes: disposed ? 0 : 1, positionChecksum: checksum }), dispose() { disposed = true; } };
}
export function createArt({ canvas, manifest, onStatus, onContext }) {
  return createCinematicStage({ canvas, manifest, onStatus, onContext, factories: { paper: paperWorld }, fallbackFactory: () => fallback(canvas, manifest, onStatus) });
}
