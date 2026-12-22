import * as THREE from 'three';

export const transitionNames = ['fade', 'semantic', 'dissolve', 'portal', 'fold', 'match', 'travel', 'occlude'];

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createCompositor(renderer, customTransitions = {}) {
  const names = [...transitionNames, ...Object.keys(customTransitions)];
  function createTarget(depth = false) {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: depth });
    if (depth) target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    return target;
  }
  const fromTarget = createTarget(true);
  const toTarget = createTarget(true);
  const sceneTarget = createTarget();
  const frozenTarget = createTarget();
  let frozen = false;
  let ready = false;
  const uniforms = {
    tFrom: { value: fromTarget.texture }, tTo: { value: toTarget.texture },
    uProgress: { value: 1 }, uTransition: { value: 0 }, uResolution: { value: new THREE.Vector2(1, 1) },
    uReveal: { value: 0 },
    uAnchorFrom: { value: new THREE.Vector3() }, uAnchorTo: { value: new THREE.Vector3() },
    uAnchorEnabled: { value: 0 }, uAnchorGlow: { value: 0 }
  };
  const custom = Object.values(customTransitions).map((body, index) => `vec4 custom${index}(vec2 uv) { ${body} }`).join('\n');
  const customCases = Object.keys(customTransitions).map((_, index) => `if (uTransition == ${transitionNames.length + index}) result = custom${index}(vUv);`).join('\n');
  const composition = new THREE.ShaderMaterial({
    uniforms, vertexShader, toneMapped: false,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tFrom, tTo;
      uniform float uProgress, uAnchorEnabled, uAnchorGlow;
      uniform int uTransition, uReveal;
      uniform vec2 uResolution;
      uniform vec3 uAnchorFrom, uAnchorTo;
      vec4 from(vec2 uv) { return texture2D(tFrom, clamp(uv, 0.0, 1.0)); }
      vec4 to(vec2 uv) { return texture2D(tTo, clamp(uv, 0.0, 1.0)); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      ${custom}
      void main() {
        float p = uProgress;
        vec4 result = to(vUv);
        if (p <= 0.0) result = from(vUv);
        else if (p < 1.0) {
          result = mix(from(vUv), to(vUv), p);
          if (uTransition == 2) {
            float n = noise(vUv * 10.0) * 0.7 + noise(vUv * 27.0) * 0.3;
            result = mix(from(vUv), to(vUv), smoothstep(n - 0.09, n + 0.09, p * 1.18 - 0.09));
          } else if (uTransition == 3) {
            vec2 d = (vUv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
            float radius = p * 2.0;
            float mask = 1.0 - smoothstep(radius - 0.12, radius + 0.02, length(d));
            vec2 warp = (vUv - 0.5) * (1.0 + 0.12 * sin(p * 3.14159)) + 0.5;
            result = mix(from(warp), to(vUv), mask);
            result.rgb += vec3(0.16, 0.26, 0.22) * exp(-abs(length(d) - radius) * 80.0) * sin(p * 3.14159);
          } else if (uTransition == 4) {
            float edge = p * 1.2 - 0.1;
            float mask = 1.0 - smoothstep(edge - 0.025, edge + 0.025, vUv.x);
            vec2 warped = vUv + vec2(sin(vUv.y * 3.14159) * sin(p * 3.14159) * 0.1, 0.0);
            result = mix(from(warped), to(vUv), mask);
            result.rgb *= 1.0 - 0.25 * exp(-abs(vUv.x - edge) * 25.0) * sin(p * 3.14159);
          } else if (uTransition == 5 && uAnchorEnabled > 0.0) {
            vec2 center = mix(uAnchorFrom.xy, uAnchorTo.xy, p);
            vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
            float radius = pow(p, 1.8) * (length(aspect) + 0.5);
            float distance = length((vUv - center) * aspect);
            float mask = 1.0 - smoothstep(radius - 0.025, radius + 0.025, distance);
            if (uReveal == 1) mask = 1.0 - smoothstep(p - 0.04, p + 0.04, vUv.x);
            result = mix(from(vUv - center + uAnchorFrom.xy), to(vUv - center + uAnchorTo.xy), mask);
          } else if (uTransition == 6) {
            vec2 center = uAnchorEnabled > 0.0 ? mix(uAnchorFrom.xy, uAnchorTo.xy, p) : vec2(0.5);
            vec2 outgoing = center + (vUv - center) * (1.0 - p * 0.22);
            vec2 incoming = center + (vUv - center) * (1.22 - p * 0.22);
            float mask = 1.0 - smoothstep(p - 0.045, p + 0.045, vUv.x);
            result = mix(from(outgoing), to(incoming), mask);
          }
          if (uTransition == 7) {
            float x = vUv.x + (vUv.y-.5)*.15 - mix(-.38,1.38,p);
            result = mix(to(vUv),from(vUv),step(0.,x));
            result.rgb = mix(vec3(.002,.004,.006),result.rgb,smoothstep(.06,.3,abs(x)));
          }
          ${customCases}
        }
        if (uAnchorGlow > 0.0) {
          vec3 anchor = mix(uAnchorFrom, uAnchorTo, p);
          vec2 delta = (vUv - anchor.xy) * vec2(uResolution.x / uResolution.y, 1.0);
          result.rgb += vec3(1.8, 1.1, 0.35) * exp(-dot(delta, delta) / pow(max(0.002, anchor.z), 2.0));
        }
        gl_FragColor = result;
      }
    `
  });
  const gradeUniforms = {
    tScene: { value: sceneTarget.texture }, tDepth: { value: toTarget.depthTexture },
    uResolution: { value: uniforms.uResolution.value }, uBloom: { value: 0.5 },
    uVignette: { value: 0.18 }, uFocus: { value: 0.99 }, uAperture: { value: 0 }, uExposure: { value: 1 }
  };
  const grade = new THREE.ShaderMaterial({
    uniforms: gradeUniforms, vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tScene, tDepth;
      uniform vec2 uResolution;
      uniform float uBloom, uVignette, uFocus, uAperture, uExposure;
      vec3 sampleScene(vec2 uv) { return texture2D(tScene, clamp(uv, 0.0, 1.0)).rgb; }
      void main() {
        vec2 texel = 1.0 / uResolution;
        vec3 color = sampleScene(vUv);
        vec3 diagonalA = sampleScene(vUv + texel * 0.5);
        vec3 diagonalB = sampleScene(vUv - texel * 0.5);
        color = mix(color, (diagonalA + diagonalB) * 0.5, clamp(length(diagonalA - diagonalB) * 0.22, 0.0, 0.45));
        if (uBloom > 0.0) {
          vec3 glow = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            float angle = float(i) * 0.785398;
            vec2 offset = vec2(cos(angle), sin(angle)) * texel * 7.0;
            glow += max(sampleScene(vUv + offset) - vec3(0.7), vec3(0.0));
          }
          color += glow * (uBloom / 8.0);
        }
        if (uAperture > 0.0) {
          float blur = clamp(abs(texture2D(tDepth, vUv).r - uFocus) * uAperture, 0.0, 5.0);
          vec3 soft = sampleScene(vUv + texel * vec2(blur, 0.0)) + sampleScene(vUv - texel * vec2(blur, 0.0));
          soft += sampleScene(vUv + texel * vec2(0.0, blur)) + sampleScene(vUv - texel * vec2(0.0, blur));
          color = mix(color, soft * 0.25, clamp(blur * 0.15, 0.0, 0.6));
        }
        color *= (1.0 - uVignette * smoothstep(0.15, 0.75, length(vUv - 0.5))) * uExposure;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  // Filter each view before mixing, so each sample uses its own depth.
  // Both shots can share one transient HDR target.
  let lensTarget;
  const lensPass = new THREE.ShaderMaterial({
    vertexShader, toneMapped:false, depthTest:false, depthWrite:false,
    uniforms:{
      image:{value:null}, depths:{value:null}, size:uniforms.uResolution,
      planes:{value:new THREE.Vector2()}, focusDistance:{value:1}, radius:{value:0}
    },
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image, depths;
      uniform vec2 size, planes;
      uniform float focusDistance, radius;
      float depthAt(vec2 p) {
        float d = texture2D(depths,p).r;
        return planes.x * planes.y / (planes.y - d * (planes.y - planes.x));
      }
      void main(){
        float z = depthAt(vUv);
        float blur = radius * smoothstep(.015,.45,abs(1.0-focusDistance/z));
        vec3 sum = texture2D(image,vUv).rgb;
        float total = 1.;
        if(blur > .35){
          vec2 dir = vec2(1.,0.);
          for(int i=0;i<12;i++){
            dir = mat2(-.73737,.67549,-.67549,-.73737) * dir;
            vec2 p = vUv + dir * (blur * sqrt((float(i)+.5)/12.)) / size;
            float weight = smoothstep(.85,1.,depthAt(p)/z);
            sum += texture2D(image,p).rgb * weight;
            total += weight;
          }
        }
        gl_FragColor = vec4(sum/total,1.);
      }`
  });
  const blit = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: sceneTarget.texture } }, vertexShader, toneMapped: false,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D tScene; void main() { gl_FragColor = texture2D(tScene, vUv); }'
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, composition);
  const scene = new THREE.Scene(); scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  function draw(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target); renderer.render(scene, camera);
  }
  return {
    get frozen() { return frozen; },
    freeze() {
      if (!ready) return false;
      draw(blit, frozenTarget); frozen = true; return true;
    },
    clearFrozen() { frozen = false; },
    capture(world, viewCamera, side, lens) {
      const target = side === 'from' ? fromTarget : toTarget;
      if (lens?.blur > 0) {
        lensTarget ??= createTarget(true);
        lensTarget.setSize(target.width, target.height);
        renderer.setRenderTarget(lensTarget);
        renderer.clear(); renderer.render(world, viewCamera);
        const u = lensPass.uniforms;
        u.image.value = lensTarget.texture; u.depths.value = lensTarget.depthTexture;
        u.planes.value.set(viewCamera.near, viewCamera.far);
        u.focusDistance.value = lens.focusDistance; u.radius.value = lens.blur;
        draw(lensPass, target);
      } else {
        renderer.setRenderTarget(target);
        renderer.clear(); renderer.render(world, viewCamera);
      }
    },
    present({ progress = 1, type = 'fade', reveal = 'iris', bloom = 0.5, vignette = 0.18, focus = 0.99, aperture = 0, exposure = 1, anchors } = {}) {
      uniforms.tFrom.value = frozen ? frozenTarget.texture : fromTarget.texture;
      uniforms.uProgress.value = progress;
      uniforms.uTransition.value = Math.max(0, names.indexOf(type));
      uniforms.uReveal.value = reveal === 'sweep' ? 1 : 0;
      uniforms.uAnchorEnabled.value = anchors ? 1 : 0;
      uniforms.uAnchorGlow.value = anchors && type === 'semantic' && !frozen ? 1 : 0;
      if (anchors) { uniforms.uAnchorFrom.value.fromArray(anchors.from); uniforms.uAnchorTo.value.fromArray(anchors.to); }
      draw(composition, sceneTarget);
      gradeUniforms.uBloom.value = bloom; gradeUniforms.uVignette.value = vignette;
      gradeUniforms.uFocus.value = focus; gradeUniforms.uAperture.value = progress < 1 ? 0 : aperture;
      gradeUniforms.uExposure.value = exposure;
      draw(grade, null); ready = true;
    },
    resize(width, height) {
      for (const target of [fromTarget, toTarget, sceneTarget, frozenTarget]) target.setSize(width, height);
      uniforms.uResolution.value.set(width, height); ready = false; frozen = false;
    },
    dispose() {
      for (const target of [fromTarget, toTarget, sceneTarget, frozenTarget]) target.dispose();
      lensTarget?.dispose(); lensPass.dispose();
      geometry.dispose(); composition.dispose(); grade.dispose(); blit.dispose();
    }
  };
}
