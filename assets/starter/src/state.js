export class DeckState {
  constructor(manifest, reducedMotion = false) {
    this.manifest = manifest;
    this.reducedMotion = reducedMotion;
    this.sceneIndex = 0;
    this.beatIndex = 0;
    this.timeMs = 0;
    this.ambientMs = 0;
    this.transition = null;
    this.transitionSerial = 0;
    this.modeName = 'speaker';
    this.reasons = new Set();
    this.holdMs = 0;
    this.finished = false;
    this.exploration = null;
    this.params = manifest.scenes.map(scene => Object.fromEntries((scene.parameters ?? (scene.parameter ? [scene.parameter] : [])).map(p => [p.id, p.default])));
  }

  get scene() { return this.manifest.scenes[this.sceneIndex]; }
  get beat() { return this.scene.beats[this.beatIndex]; }

  current() {
    return { sceneIndex: this.sceneIndex, beatIndex: this.beatIndex, timeMs: this.timeMs, params: { ...this.params[this.sceneIndex] } };
  }

  go(sceneIndex, beatIndex, immediate = false) {
    this.pause(false, 'scrub');
    const scene = this.manifest.scenes[sceneIndex];
    if (!scene || !scene.beats[beatIndex]) throw new RangeError('Invalid scene or beat');
    if (this.modeName === 'explore') this.mode('speaker', true);
    const from = this.current();
    const interrupted = Boolean(this.transition);
    const changedScene = sceneIndex !== this.sceneIndex;
    this.sceneIndex = sceneIndex;
    this.beatIndex = beatIndex;
    this.holdMs = 0;
    this.finished = false;
    if (changedScene || immediate || interrupted) this.timeMs = this.beat.atMs;
    if (!changedScene && this.timeMs > this.beat.atMs) this.timeMs = this.beat.atMs;
    const duration = this.reducedMotion ? 120 : scene.transition.durationMs;
    this.transition = (changedScene || interrupted) && !immediate && duration > 0
      ? { id: ++this.transitionSerial, from, elapsedMs: 0, durationMs: duration, type: this.reducedMotion ? 'fade' : scene.transition.type }
      : null;
  }

  next() {
    if (this.reasons.has('scrub')) {
      this.pause(false, 'scrub');
      if (this.transition || this.timeMs < this.beat.atMs) return;
    }
    if (this.beatIndex + 1 < this.scene.beats.length) this.go(this.sceneIndex, this.beatIndex + 1);
    else if (this.sceneIndex + 1 < this.manifest.scenes.length) this.go(this.sceneIndex + 1, 0);
    else { this.finished = true; if (this.modeName === 'cinema') this.modeName = 'speaker'; }
  }

  previous() {
    if (this.beatIndex > 0) {
      let prior = this.beatIndex - 1;
      while (prior > 0 && this.scene.beats[prior].passThrough) prior--;
      this.go(this.sceneIndex, prior, true);
    }
    else if (this.sceneIndex > 0) this.go(this.sceneIndex - 1, this.manifest.scenes[this.sceneIndex - 1].beats.length - 1);
  }

  pause(value, reason = 'user') {
    if (value) this.reasons.add(reason);
    else this.reasons.delete(reason);
  }

  mode(name, keep = true) {
    if (!['speaker', 'cinema', 'explore'].includes(name)) throw new RangeError('Invalid mode');
    if (name === this.modeName) return;
    const previousMode = this.modeName;
    if (this.modeName === 'explore') {
      if (!keep && this.exploration) {
        this.params[this.sceneIndex] = { ...this.exploration.params };
        this.timeMs = this.exploration.timeMs;
      }
      this.pause(false, 'explore');
    }
    this.modeName = name;
    this.holdMs = 0;
    if (name === 'explore') {
      this.timeMs = this.beat.atMs;
      this.transition = null;
      this.exploration = { ...this.current(), resumeMode: previousMode };
      this.pause(true, 'explore');
    } else this.exploration = null;
  }

  parameter(value, id) {
    const parameters = this.scene.parameters ?? (this.scene.parameter ? [this.scene.parameter] : []);
    const p = id ? parameters.find(item => item.id === id) : parameters[0];
    if (!p || !Number.isFinite(value)) return;
    const bounded = Math.max(p.min, Math.min(p.max, value));
    const maxStep = Math.floor((p.max - p.min) / p.step + 1e-8);
    const stepIndex = Math.min(maxStep, Math.round((bounded - p.min) / p.step));
    this.params[this.sceneIndex][p.id] = Number((p.min + stepIndex * p.step).toPrecision(15));
  }

  seek(sceneIndex, timeMs) {
    const scene = this.manifest.scenes[sceneIndex];
    if (!scene || !Number.isFinite(timeMs)) throw new RangeError('Invalid seek');
    const time = Math.max(0, Math.min(scene.beats.at(-1).atMs, timeMs));
    const beat = scene.beats.findIndex(item => item.atMs >= time);
    this.mode('speaker', true); this.go(sceneIndex, beat, true);
    this.timeMs = time; this.ambientMs = 0; this.pause(true, 'scrub');
  }

  reset() {
    if (this.modeName === 'explore') this.mode('speaker');
    for (const p of this.scene.parameters ?? (this.scene.parameter ? [this.scene.parameter] : [])) this.params[this.sceneIndex][p.id] = p.default;
    this.go(this.sceneIndex, 0, true);
  }

  tick(deltaMs) {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new RangeError('Invalid delta');
    if (this.reasons.size) return;
    if (this.manifest.interaction?.manual && this.modeName === 'speaker' && !this.transition && this.timeMs >= this.beat.atMs) return;
    this.ambientMs += deltaMs;
    if (this.transition) {
      this.transition.elapsedMs += deltaMs;
      if (this.transition.elapsedMs >= this.transition.durationMs) this.transition = null;
      return;
    }
    if (this.timeMs < this.beat.atMs) {
      const target = this.timeMs + deltaMs * (this.reducedMotion ? 10 : 1);
      // Only traverse cues during motion. Explicit jumps and scrubbing still hold.
      while (this.beat.passThrough && target >= this.beat.atMs && this.beatIndex + 1 < this.scene.beats.length) {
        this.beatIndex++;
      }
      this.timeMs = Math.min(this.beat.atMs, target);
      return;
    }
    if (this.modeName === 'cinema') {
      this.holdMs += deltaMs;
      if (this.holdMs >= this.beat.holdMs) this.next();
    }
  }

  frame() {
    const transition = this.transition;
    return {
      current: this.current(), from: transition?.from ?? null,
      mix: transition ? Math.min(1, transition.elapsedMs / transition.durationMs) : 1,
      transitionType: transition?.type ?? null,
      transitionId: transition?.id ?? null,
      parametersByScene: this.params.map(parameters => ({ ...parameters })),
      ambientMs: this.ambientMs, reducedMotion: this.reducedMotion, quality: 'balanced'
    };
  }

  snapshot() {
    return { ...this.current(), mode: this.modeName, paused: this.reasons.size > 0, pauseReasons: [...this.reasons], ambientMs: this.ambientMs, transition: this.transition ? { ...this.transition } : null, finished: this.finished };
  }
}
