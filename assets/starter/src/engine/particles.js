import * as THREE from 'three';
import { seededRandom } from './timeline.js';

export function createParticleField({ count = 2200, seed = 42, color = '#eab978' } = {}) {
  const random = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const target = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 4;
    positions.set([Math.cos(angle) * radius, (random() - 0.5) * 2.5, Math.sin(angle) * radius], i * 3);
    target.set([(random() - 0.5) * 10, (random() - 0.5) * 5, (random() - 0.5) * 6], i * 3);
    phases[i] = random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('target', new THREE.BufferAttribute(target, 3));
  geometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uMorph: { value: 0 }, uOpacity: { value: 0.4 }, uColor: { value: new THREE.Color(color) }, uPixelRatio: { value: 1 } },
    vertexShader: `attribute vec3 target; attribute float phase;
      uniform float uTime; uniform float uMorph; uniform float uPixelRatio; varying float vLight;
      void main(){vec3 p=mix(position,target,uMorph); p.y+=sin(uTime*.2+phase)*.1;
      vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(12.*uPixelRatio/max(1.,-mv.z),1.,4.); vLight=.45+.55*sin(phase+uTime*.3);}`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vLight;
      void main(){float r=length(gl_PointCoord-.5); if(r>.5)discard;
      gl_FragColor=vec4(uColor,(1.-smoothstep(0.,.5,r))*uOpacity*vLight);}`
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  return { object, geometry, material,
    sample(timeMs, morph, opacity) { material.uniforms.uTime.value = timeMs / 1000; material.uniforms.uMorph.value = morph; material.uniforms.uOpacity.value = opacity; },
    setCount(value) { geometry.setDrawRange(0, Math.min(count, value)); },
    dispose() { geometry.dispose(); material.dispose(); }
  };
}
