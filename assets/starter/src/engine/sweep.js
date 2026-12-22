import { ease, clamp01 } from './timeline.js';

// Positions can be UV coordinates, path distances or normalized instance ranks.
export function createSweep({ startMs, endMs, spread = .6, reverse = false }) {
  if (![startMs,endMs,spread,endMs-startMs].every(Number.isFinite) || endMs <= startMs ||
      spread < 0 || spread >= 1 || typeof reverse !== 'boolean') throw new RangeError('Invalid sweep');
  return (timeMs, reducedMotion = false) => {
    if (!Number.isFinite(timeMs)) throw new RangeError('Invalid sweep time');
    const t = clamp01((timeMs-startMs)/(endMs-startMs));
    const delay = reducedMotion ? 0 : spread;
    const front = delay ? clamp01((t-(1-delay)/2)/delay) : t;
    return {
      progress: t, front: reverse ? 1-front : front,
      at(position) {
        if (!Number.isFinite(position)) throw new RangeError('Invalid sweep position');
        const rank = clamp01(reverse ? 1-position : position);
        return ease.cinematic((t-delay*rank)/(1-delay));
      }
    };
  };
}

// Inject before lighting, so both treatments share geometry, shadows and depth.
// Call after any other material customization and before first render.
export function attachDraftReveal(material, { columns, rows, vertical = false }) {
  if (!material?.isMeshStandardMaterial || ![columns,rows].every(x=>Number.isInteger(x)&&x>0))
    throw new TypeError('Expected a standard material and positive grid dimensions');
  const prior = material.onBeforeCompile, key = material.customProgramCacheKey();
  const front = {value:0}, strength = {value:0};
  material.customProgramCacheKey = () => key+'-draft-v1';
  material.onBeforeCompile = function(shader,renderer) {
    prior.call(this,shader,renderer);
    Object.assign(shader.uniforms, {cdFront:front,cdStrength:strength,cdGrid:{value:[columns,rows]},cdVertical:{value:vertical}});
    shader.vertexShader = 'varying vec2 cdUV;\n'+shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\ncdUV=uv;');
    shader.fragmentShader = 'varying vec2 cdUV; uniform float cdFront,cdStrength; uniform vec2 cdGrid; uniform bool cdVertical;\n'+shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 cell = cdUV * cdGrid;
      vec2 px = max(fwidth(cell),vec2(.0001));
      vec2 dist = abs(fract(cell+.5)-.5)/px;
      float rule = 1.-smoothstep(.25,1.1,min(dist.x,dist.y));
      float axis = cdVertical ? cdUV.y : cdUV.x;
      float aa = max(fwidth(axis),.0001);
      float delta = axis-cdFront;
      float mask = smoothstep(-aa,aa,delta);
      vec3 draft = mix(vec3(.014,.065,.105),vec3(.55,.85,.86),rule);
      vec3 result = mix(diffuseColor.rgb,draft,mask);
      result = mix(result,vec3(1.,.29,.045),1.-smoothstep(.001,.002+aa,abs(delta)));
      diffuseColor.rgb = mix(diffuseColor.rgb,result,cdStrength);`);
  };
  material.needsUpdate = true;
  return (position,opacity=1) => {
    if (![position,opacity].every(Number.isFinite)) throw new RangeError('Invalid reveal');
    front.value=clamp01(position); strength.value=clamp01(opacity);
  };
}
