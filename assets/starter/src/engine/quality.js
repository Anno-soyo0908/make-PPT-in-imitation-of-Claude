const levels = {
  high: { pixelRatio: 1.5, resolution: 1, particles: 2200, bloom: 1, shadows: true },
  balanced: { pixelRatio: 1.25, resolution: 0.85, particles: 1400, bloom: 0.7, shadows: true },
  low: { pixelRatio: 1, resolution: 0.5, particles: 500, bloom: 0, shadows: false }
};

export class QualityController {
  constructor(onChange, initial = 'balanced') {
    this.level = initial;
    this.automatic = true;
    this.onChange = onChange;
    this.samples = [];
    this.cooldown = 0;
  }
  get settings() { return levels[this.level]; }
  set(level = 'auto') {
    if (level === 'auto') { this.automatic = true; this.samples = []; return; }
    if (!levels[level]) throw new RangeError('Unknown quality');
    this.automatic = false;
    this.change(level);
  }
  change(level) {
    if (this.level === level) return;
    this.level = level; this.samples = []; this.cooldown = 180;
    this.onChange?.(level, this.settings);
  }
  observe(deltaMs) {
    if (!this.automatic || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
    if (this.cooldown > 0) { this.cooldown--; return; }
    this.samples.push(deltaMs);
    if (this.samples.length < 120) return;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const p75 = sorted[Math.floor(sorted.length * 0.75)];
    this.samples = [];
    if (p75 > 30 && this.level !== 'low') this.change(this.level === 'high' ? 'balanced' : 'low');
    else if (p75 < 17 && this.level !== 'high') this.change(this.level === 'low' ? 'balanced' : 'high');
  }
}
