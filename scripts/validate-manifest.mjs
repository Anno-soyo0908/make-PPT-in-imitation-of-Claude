export function validateManifest(data) {
  const errors = [];
  const check = (condition, path, message) => { if (!condition) errors.push(`${path} ${message}`); };
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const time = value => Number.isFinite(value) && value >= 0;
  check(data?.schemaVersion === '1.0', 'schemaVersion', 'must be 1.0');
  check(text(data?.title), 'title', 'is required');
  check(text(data?.subtitle), 'subtitle', 'is required');
  check(Number.isInteger(data?.seed), 'seed', 'must be an integer');
  if (data?.interaction !== undefined) {
    check(data.interaction && typeof data.interaction === 'object' && !Array.isArray(data.interaction), 'interaction', 'must be an object');
    for (const [key, value] of Object.entries(data.interaction ?? {})) check(key === 'scrubLabel' ? text(value) && value.length<=6 : key === 'controls' ? ['compact', 'full'].includes(value) : ['startScreen', 'advanceOnClick', 'manual', 'clickSound', 'orbit', 'scrub'].includes(key) && typeof value === 'boolean', `interaction.${key}`, 'must be a supported interaction option');
  }
  check(Array.isArray(data?.scenes) && data.scenes.length > 0, 'scenes', 'must be nonempty');
  const customTransitions = Array.isArray(data?.customTransitions) ? data.customTransitions : [];
  check(data?.customTransitions === undefined || (Array.isArray(data.customTransitions) && data.customTransitions.every(text)), 'customTransitions', 'must be a list of names');
  const ids = new Set();
  for (const [index, scene] of (Array.isArray(data?.scenes) ? data.scenes : []).entries()) {
    const path = `scenes[${index}]`;
    if (!scene || typeof scene !== 'object') { errors.push(`${path} must be an object`); continue; }
    check(text(scene.id) && !ids.has(scene.id), `${path}.id`, 'must be unique and nonempty');
    ids.add(scene.id);
    check(scene.viewMode === undefined || ['look','orbit'].includes(scene.viewMode), path+'.viewMode','must be look or orbit');
    for (const field of ['title', 'eyebrow', 'description', 'notes']) check(text(scene[field]), `${path}.${field}`, 'is required');
    check(['semantic', 'fade', 'dissolve', 'portal', 'fold', 'match', 'travel', 'occlude', ...customTransitions].includes(scene.transition?.type), `${path}.transition.type`, 'must reference a supported transition');
    check(time(scene.transition?.durationMs), `${path}.transition.durationMs`, 'must be finite and nonnegative');
    check(scene.transition?.reveal === undefined || ['iris', 'sweep'].includes(scene.transition.reveal), `${path}.transition.reveal`, 'must be iris or sweep');
    for (const field of ['push', 'arc']) {
      const value = scene.transition?.[field];
      check(value === undefined || (Number.isFinite(value) && Math.abs(value) <= 0.5), `${path}.transition.${field}`, 'must be finite and within -0.5 to 0.5');
    }
    check(Array.isArray(scene.beats) && scene.beats.length > 0, `${path}.beats`, 'must be nonempty');
    const beatIds = new Set();
    let previousTime = -1;
    for (const [beatIndex, beat] of (Array.isArray(scene.beats) ? scene.beats : []).entries()) {
      const beatPath = `${path}.beats[${beatIndex}]`;
      if (!beat || typeof beat !== 'object') { errors.push(`${beatPath} must be an object`); continue; }
      check(text(beat.id) && !beatIds.has(beat.id), `${beatPath}.id`, 'must be unique and nonempty');
      beatIds.add(beat.id);
      check(text(beat.label) && text(beat.text), beatPath, 'needs label and text');
      check(time(beat.atMs) && beat.atMs > previousTime && (beatIndex > 0 || beat.atMs === 0), `${beatPath}.atMs`, 'must start at zero and strictly increase');
      if (beat.passThrough !== undefined) {
        check(typeof beat.passThrough === 'boolean' && (!beat.passThrough || (beatIndex > 0 && beatIndex < scene.beats.length - 1)), beatPath+'.passThrough', 'only interior cues may pass through');
      }
      check(time(beat.holdMs), `${beatPath}.holdMs`, 'must be finite and nonnegative');
      if (beat.layout !== undefined) check(text(beat.layout), beatPath+'.layout', 'must be a CSS layout name');
      if (beat.copy !== undefined) {
        check(beat.copy && typeof beat.copy === 'object' && !Array.isArray(beat.copy), `${beatPath}.copy`, 'must be an object');
        for (const [field, value] of Object.entries(beat.copy ?? {})) check(['title', 'description', 'eyebrow'].includes(field) && text(value), `${beatPath}.copy.${field}`, 'must be a supported nonempty text field');
      }
      if (beat.revealAtMs !== undefined) check(time(beat.revealAtMs) && beat.revealAtMs >= Math.max(0, previousTime) && beat.revealAtMs <= beat.atMs, `${beatPath}.revealAtMs`, 'must lie between the preceding and current beat anchors');
      previousTime = beat.atMs;
    }
    const parameters = scene.parameters ?? (scene.parameter ? [scene.parameter] : []);
    if (scene.parameterRevealMs !== undefined) check(time(scene.parameterRevealMs) && scene.parameterRevealMs <= (scene.beats?.at(-1)?.atMs ?? 0), `${path}.parameterRevealMs`, 'must lie within the scene timeline');
    check(Array.isArray(parameters), `${path}.parameters`, 'must be an array');
    const parameterIds = new Set();
    for (const p of Array.isArray(parameters) ? parameters : []) {
      if (!p || typeof p !== 'object') { errors.push(`${path}.parameter must be an object`); continue; }
      check(!parameterIds.has(p.id), `${path}.parameter.id`, 'must be unique');
      parameterIds.add(p.id);
      check(text(p.id) && text(p.label) && typeof p.unit === 'string', `${path}.parameter`, 'needs id, label and unit');
      check([p.min, p.max, p.step, p.default].every(Number.isFinite) && p.min < p.max && p.step > 0 && p.default >= p.min && p.default <= p.max, `${path}.parameter`, 'has invalid range');
      const steps = (p.default - p.min) / p.step;
      check(Math.abs(steps - Math.round(steps)) < 1e-7, `${path}.parameter.default`, 'must align with step');
    }
    if (scene.fitAspect !== undefined) check(Number.isFinite(scene.fitAspect) && scene.fitAspect>0, path+'.fitAspect','must be a positive aspect ratio');
    if (scene.lens !== undefined) {
      check(Array.isArray(scene.lens) && scene.lens.length > 0 && scene.camera, path+'.lens', 'requires keys and a camera');
      let prior = -1;
      for (const key of Array.isArray(scene.lens) ? scene.lens : []) {
        check(time(key?.atMs) && key.atMs > prior && key.atMs <= (scene.beats?.at(-1)?.atMs ?? 0), path+'.lens.atMs', 'must increase within the scene');
        prior = key?.atMs;
        check(Object.keys(key ?? {}).some(k => !['atMs','ease'].includes(k)), path+'.lens', 'requires a channel');
        for (const [k,v] of Object.entries(key ?? {})) {
          const valid = k === 'atMs' || (k === 'ease' && ['linear','smooth','cinematic'].includes(v))
            || (['frame','mobileFrame'].includes(k) && Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0 && n <= 1))
            || (Number.isFinite(v) && (k === 'focusOffset' || (k === 'blur' && v >= 0 && v <= 12) || (k === 'exposure' && v > 0)));
          check(valid, path+'.lens.'+k, 'invalid lens channel');
        }
      }
    }
    if (scene.camera) {
      check(scene.cameraPath === undefined || ['segments', 'spline'].includes(scene.cameraPath), `${path}.cameraPath`, 'must be segments or spline');
      check(Array.isArray(scene.camera) && scene.camera.length > 0, `${path}.camera`, 'must be nonempty');
      let previous = -1;
      for (const shot of Array.isArray(scene.camera) ? scene.camera : []) {
        check(time(shot?.atMs) && shot.atMs > previous && (previous >= 0 || shot.atMs === 0), `${path}.camera.atMs`, 'must start at zero and strictly increase');
        previous = shot?.atMs;
        for (const key of ['position', 'target']) check(Array.isArray(shot?.[key]) && shot[key].length === 3 && shot[key].every(Number.isFinite), `${path}.camera.${key}`, 'needs three finite numbers');
        check(Number.isFinite(shot?.fov) && shot.fov > 5 && shot.fov < 150, `${path}.camera.fov`, 'must be between 5 and 150');
        check(!shot?.ease || ['linear', 'smooth', 'cinematic'].includes(shot.ease), `${path}.camera.ease`, 'is unsupported');
      }
    }
    if (scene.grade) {
      for (const [name, value] of Object.entries(scene.grade)) check(Number.isFinite(value) && value >= 0, `${path}.grade.${name}`, 'must be finite and nonnegative');
    }
  }
  if (data?.audio) {
    check(Array.isArray(data.audio.frequencies) && data.audio.frequencies.length > 0 && data.audio.frequencies.every(value => Number.isFinite(value) && value > 20 && value < 20000), 'audio.frequencies', 'needs audible finite frequencies');
    check(data.audio.volume === undefined || (Number.isFinite(data.audio.volume) && data.audio.volume >= 0 && data.audio.volume <= 0.2), 'audio.volume', 'must be between zero and 0.2');
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return data;
}
