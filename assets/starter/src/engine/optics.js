export function sampleInterference(x, seconds, phase, amplitude) {
  const first = amplitude * Math.sin(x * 2.5 - seconds);
  const second = amplitude * Math.sin(x * 2.5 - seconds + phase);
  return { first, second, sum: first + second };
}

export function relativeIntensity(phase) {
  return Math.cos(phase / 2) ** 2;
}
