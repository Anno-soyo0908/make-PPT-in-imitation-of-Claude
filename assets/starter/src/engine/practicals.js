import * as THREE from 'three';
import { seededRandom, smooth } from './timeline.js';

// Finite rise, sustain, and optional decay. Sample delayed responses at t-delay.
export function response(t, start, peak, release = Infinity, end = Infinity) {
  const rise = peak === start ? Number(t >= peak) : smooth((t-start)/(peak-start));
  if (t < release) return rise;
  return end === release ? 0 : rise*(1-smooth((t-release)/(end-release)));
}

// A local light paired with a depth-tested, additive halo. The author owns
// placement. Intensity is independent of the view-dependent halo.
export function practical(parent, position, { color, power, range, diameter, opacity = .5 }) {
  const light = new THREE.PointLight(color, 0, range, 2);
  light.position.fromArray(position);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const halo = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [t,a] of [[0,1],[.09,.68],[.28,.23],[.6,.055],[1,0]]) halo.addColorStop(t,'rgba(255,255,255,'+a+')');
  ctx.fillStyle = halo; ctx.fillRect(0,0,128,128);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map:new THREE.CanvasTexture(canvas), color, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true
  }));
  sprite.scale.setScalar(diameter);
  light.add(sprite); parent.add(light);
  return { light, sprite, set(value) {
    light.intensity = power*value;
    sprite.material.opacity = opacity*value;
    sprite.visible = value > 0;
  }};
}

// Directional roughness with fine irregular grooves. Data textures stay linear.
export function brushedMetal(color, seed, roughness = .4) {
  const random = seededRandom(seed);
  const n = 256, pixels = new Uint8Array(n*n*4);
  for (let y=0; y<n; y++) {
    const groove = 152 + 75*random();
    for (let x=0; x<n; x++) {
      const i = (y*n+x)*4;
      const v = groove + (random()-.5)*44;
      pixels[i] = pixels[i+1] = pixels[i+2] = v;
      pixels[i+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels,n,n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true; map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color, roughness, metalness:.88, roughnessMap:map, bumpMap:map, bumpScale:.005 });
}
