import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCompositor } from './compositor.js';
import { applyCamera, sampleCamera, smooth } from './timeline.js';
import { QualityController } from './quality.js';
import { compileLens, resolveLens } from './lens.js';
import { OrbitView } from './orbit-view.js';

export function createCinematicStage({ canvas, manifest, factories, onStatus, onContext, fallbackFactory, customTransitions = {} }) {
  if (new URL(location.href).searchParams.has('fallback')) return fallbackFactory();
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!context) return fallbackFactory();
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const debugInfo = context.getExtension('WEBGL_debug_renderer_info');
  const gpu = debugInfo ? context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : 'unavailable';
  let compositor = createCompositor(renderer, customTransitions);
  const environmentScene = new RoomEnvironment();
  let pmrem = new THREE.PMREMGenerator(renderer);
  let environment = pmrem.fromScene(environmentScene, 0.04);
  environmentScene.dispose();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  const abort = new AbortController();
  const orbitEnabled = Boolean(manifest.interaction?.orbit);
  const orbit = new OrbitView();
  let pointer, dragging = false;
  if (orbitEnabled) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointer) return;
      pointer = { id:event.pointerId, x:event.clientX, y:event.clientY, lastX:event.clientX, lastY:event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }, { signal:abort.signal });
    canvas.addEventListener('pointermove', event => {
      if (!pointer || pointer.id !== event.pointerId) return;
      if (!dragging && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y) <= 8) return;
      dragging = true; event.preventDefault();
      orbit.drag(event.clientX-pointer.lastX,event.clientY-pointer.lastY,height);
      pointer.lastX=event.clientX;pointer.lastY=event.clientY;
      if (lastFrame) render(lastFrame);
    }, { signal:abort.signal });
    const release = event => {
      if (pointer?.id !== event.pointerId) return;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      pointer=undefined;dragging=false;
    };
    canvas.addEventListener('pointerup',release,{signal:abort.signal});
    canvas.addEventListener('pointercancel',release,{signal:abort.signal});
    canvas.addEventListener('lostpointercapture',release,{signal:abort.signal});
  }
  let width = 1;
  let height = 1;
  let disposed = false;
  let lost = false;
  let frameCount = 0;
  let cpuMs = 0;
  let lastChecksum = '';
  let lastFrame;
  let recoveryCount = 0;
  let frozenRestarts = 0;
  let frozenAnchor;
  let lastAnchor;
  let lastGrade;
  let fromGrade;
  let morphSource, appearanceSource;
  let morphCamera;
  let lastShot, lastLens, landmarks = [];
  const lenses = manifest.scenes.map(scene => compileLens(scene.lens));
  let morphTransitions = 0;
  const scenes = new Map();
  const quality = new QualityController(() => resize(width, height));

  function getScene(index) {
    if (!scenes.has(index)) {
      const definition = manifest.scenes[index];
      const factory = factories[definition.visual];
      if (!factory) throw new Error(`Missing scene factory ${definition.visual}`);
      const instance = factory({ definition, presentation: manifest, seed: manifest.seed + index, environment: environment.texture });
      instance.world.environment = environment.texture;
      if (instance.world.fog?.isFog) instance.fogRange = { near: instance.world.fog.near, far: instance.world.fog.far };
      scenes.set(index, instance);
    }
    return scenes.get(index);
  }

  function sample(state, frame, side) {
    const instance = getScene(state.sceneIndex);
    const definition = manifest.scenes[state.sceneIndex];
    const layout = definition.layout ?? 'left';
    const travelling = definition.viewMode === 'look';
    const fit = (definition.fitAspect ?? 0) * height / width;
    const mobileScale = travelling ? 1 : width < 800 ? 2.1 : Math.max(fit, layout === 'center' && height < 680 ? 1.15 : 1);
    if (instance.fogRange) {
      instance.world.fog.near = instance.fogRange.near * mobileScale;
      instance.world.fog.far = instance.fogRange.far * mobileScale;
    }
    const shot = sampleCamera(definition.camera, state.timeMs, definition.cameraPath);
    if (frame.from && !frame.reducedMotion) {
      const transition = manifest.scenes[frame.current.sceneIndex].transition;
      const offset = side === 'from' ? frame.mix : frame.mix - 1;
      const distance = 1 - (transition.push ?? 0) * offset;
      const angle = (transition.arc ?? 0) * offset;
      const delta = shot.position.map((value, axis) => (value - shot.target[axis]) * distance);
      shot.position = [
        shot.target[0] + delta[0] * Math.cos(angle) + delta[2] * Math.sin(angle),
        shot.target[1] + delta[1],
        shot.target[2] - delta[0] * Math.sin(angle) + delta[2] * Math.cos(angle)
      ];
    }
    if (mobileScale !== 1) shot.position = shot.position.map((value, axis) => shot.target[axis] + (value - shot.target[axis]) * mobileScale);
    if (morphSource && frame.from && morphCamera) {
      const t = smooth(frame.mix);
      for (const key of ['position', 'target']) shot[key] = shot[key].map((value, axis) => morphCamera[key][axis] * (1 - t) + value * t);
      shot.fov = morphCamera.fov * (1 - t) + shot.fov * t;
    }
    lastShot = structuredClone(shot);
    applyCamera(camera, orbitEnabled ? (travelling ? orbit.look(shot) : orbit.apply(shot)) : shot, width / height);
    const mobile = width < 800;
    const lens = lenses[state.sceneIndex](state.timeMs, mobile, {
      frame:[mobile ? .5 : layout === 'right' ? .32 : layout === 'left' ? .68 : .5,
        mobile ? .6 : layout === 'center' && height < 680 ? .62 : .5],
      exposure:definition.grade?.exposure ?? 1
    });
    if (morphSource && frame.from && morphCamera?.frame) {
      lens.frame = lens.frame.map((x,i) => THREE.MathUtils.lerp(morphCamera.frame[i], x, smooth(frame.mix)));
    }
    lastShot.frame = [...lens.frame];
    camera.setViewOffset(width, height, (.5-lens.frame[0])*width, (.5-lens.frame[1])*height, width, height);
    const resolved = resolveLens(lens, shot, renderer.getPixelRatio(), camera.near, camera.far, !frame.reducedMotion && quality.level !== 'low');
    const seconds = frame.reducedMotion ? state.timeMs / 1000 : state.timeMs / 1000 + frame.ambientMs / 1000;
    instance.sample({ ...state, seconds, lens:resolved, parametersByScene: frame.parametersByScene, viewport: { width, height }, reducedMotion: frame.reducedMotion, quality: quality.settings,
      appearanceSource: side === 'to' ? appearanceSource : undefined,
      morphSource: side === 'to' ? morphSource : undefined, morphProgress: smooth(frame.mix) });
    if (side === 'to') {
      landmarks = Object.entries(instance.landmarks ?? {}).flatMap(([name,object]) => {
        if (!object.visible || object.material?.opacity === 0) return [];
        const p = object.getWorldPosition(new THREE.Vector3()).project(camera);
        return [{name, x:(1+p.x)/2, y:(1-p.y)/2, clipped:!(Math.abs(p.z)<=1)}];
      });
    }
    const anchor = instance.anchor?.getWorldPosition(new THREE.Vector3());
    let projected;
    if (anchor) {
      anchor.project(camera);
      projected = [(anchor.x + 1) / 2, (anchor.y + 1) / 2, 0.009];
    }
    const checksum = [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov, ...resolved.frame, resolved.focusDistance, resolved.blur, resolved.exposure, ...instance.checksum()].map(value => Number(value).toFixed(5)).join(',');
    compositor.capture(instance.world, camera, side, resolved);
    return { projected, checksum, lens:resolved };
  }

  function render(frame) {
    const previousFrame = lastFrame;
    lastFrame = frame;
    if (disposed || lost) return;
    const start = performance.now();
    renderer.info.reset();
    const gradeFor = index => ({ bloom: 0.6, vignette: 0.22, aperture: 0, focus: 0.99, exposure: 1, ...manifest.scenes[index].grade });
    if (frame.from && frame.transitionId !== previousFrame?.transitionId) {
      const fromInstance = getScene(previousFrame?.current.sceneIndex ?? frame.from.sceneIndex);
      const toInstance = getScene(frame.current.sceneIndex);
      const corresponding = !frame.reducedMotion && (!previousFrame?.from || Boolean(morphSource)) && fromInstance.morphFamily && fromInstance.morphFamily === toInstance.morphFamily && fromInstance.captureMorph && toInstance.captureMorph;
      appearanceSource = corresponding ? fromInstance.captureAppearance?.() : undefined;
      morphSource = corresponding ? fromInstance.captureMorph() : undefined;
      morphCamera = corresponding && lastShot ? structuredClone(lastShot) : undefined;
      if (corresponding) morphTransitions++;
      const interrupted = !corresponding && previousFrame?.from && compositor.freeze();
      if (interrupted) {
        frozenRestarts++;
        frozenAnchor = lastAnchor;
        fromGrade = lastGrade;
      } else {
        compositor.clearFrozen();
        fromGrade = corresponding ? (lastGrade ?? gradeFor(frame.from.sceneIndex)) : gradeFor(frame.from.sceneIndex);
      }
    }
    if (!frame.from) { compositor.clearFrozen(); morphSource = undefined; appearanceSource = undefined; morphCamera = undefined; }
    let source;
    if (frame.from && !morphSource) source = compositor.frozen ? { projected: frozenAnchor } : sample(frame.from, frame, 'from');
    const target = sample(frame.current, frame, 'to');
    lastChecksum = target.checksum;
    lastLens = target.lens;
    if (source?.lens) fromGrade.exposure = source.lens.exposure;
    const anchors = source?.projected && target.projected
      ? { from: source.projected, to: target.projected } : undefined;
    const mix = frame.from ? smooth(frame.mix) : 1;
    const targetGrade = gradeFor(frame.current.sceneIndex);
    targetGrade.exposure = target.lens.exposure;
    const grade = Object.fromEntries(Object.entries(targetGrade).map(([key, value]) => [key, (fromGrade?.[key] ?? value) * (1 - mix) + value * mix]));
    lastGrade = grade;
    lastAnchor = anchors ? anchors.from.map((value, axis) => value * (1 - mix) + anchors.to[axis] * mix) : target.projected;
    compositor.present({
      progress: morphSource ? 1 : mix, type: frame.transitionType ?? 'fade',
      reveal: manifest.scenes[frame.current.sceneIndex].transition.reveal,
      bloom: grade.bloom * quality.settings.bloom,
      vignette: grade.vignette,
      aperture: frame.reducedMotion || target.lens.blur > 0 ? 0 : grade.aperture,
      focus: grade.focus,
      exposure: grade.exposure,
      anchors
    });
    frameCount++;
    cpuMs = performance.now() - start;
  }

  function resize(viewWidth, viewHeight) {
    width = viewWidth; height = viewHeight;
    if (disposed || lost) return;
    const settings = quality.settings;
    const ratio = Math.min(devicePixelRatio || 1, settings.pixelRatio) * settings.resolution;
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    compositor.resize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    renderer.shadowMap.enabled = settings.shadows;
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); lost = true;
    // Dispose old GPU ownership while the context is lost, before Three resets caches.
    scenes.forEach(instance => instance.dispose()); scenes.clear();
    compositor.dispose(); environment.dispose(); pmrem.dispose();
    onContext?.(true); onStatus('图形上下文恢复中…');
  }, { signal: abort.signal });
  canvas.addEventListener('webglcontextrestored', () => {
    if (disposed) return;
    compositor = createCompositor(renderer, customTransitions);
    pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = pmrem.fromScene(room, 0.04); room.dispose();
    scenes.forEach(instance => { instance.world.environment = environment.texture; });
    lost = false; recoveryCount++; resize(width, height);
    onContext?.(false); onStatus('');
    if (lastFrame) render(lastFrame);
  }, { signal: abort.signal });

  return {
    render, resize, handlesTransitions: true,
    orbitEnabled,
    resetView: () => { orbit.reset(); if (lastFrame) render(lastFrame); },
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    observeFrame: delta => quality.observe(delta),
    setQuality: value => quality.set(value),
    diagnostics: () => ({
      backend: 'webgl2', gpu, landmarks, lens:lastLens, quality: quality.level, automaticQuality: quality.automatic,
      scenes: scenes.size, nodes: disposed ? 0 : scenes.size,
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      positionChecksum: lastChecksum, cpuMs, frameCount, contextLost: lost, recoveryCount, frozenSource: compositor.frozen, frozenRestarts, morphTransitions, morphSourceActive: Boolean(morphSource),
      morph: scenes.get(lastFrame?.current.sceneIndex)?.morphDiagnostics?.() ?? null,
      view: { yaw:orbit.yaw, pitch:orbit.pitch, dragging, enabled:orbitEnabled }
    }),
    dispose() {
      if (disposed) return;
      disposed = true; abort.abort();
      scenes.forEach(instance => instance.dispose()); scenes.clear();
      compositor.dispose(); environment.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
