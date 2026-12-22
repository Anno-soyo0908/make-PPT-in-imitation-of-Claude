import * as THREE from 'three';

export function createWaveMaterial({ color = '#2b9c9f', amplitude = 0.35 } = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uSection: { value: 0 }, uTime: { value: 0 }, uAmplitude: { value: amplitude }, uPhase: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `
      uniform float uTime,uAmplitude,uPhase;
      varying vec3 vWorld; varying vec3 vSurfaceNormal; varying float vHeight; varying vec2 vUv;
      void main(){
        vUv=uv;
        float a=sin(position.x*2.1-uTime*1.2);
        float b=sin(position.y*2.4+uTime*.8+uPhase);
        float h=(a+b)*uAmplitude;
        vec3 p=vec3(position.x,h,position.y);
        vec3 localNormal=normalize(vec3(-2.1*cos(position.x*2.1-uTime*1.2)*uAmplitude,1.,-2.4*cos(position.y*2.4+uTime*.8+uPhase)*uAmplitude));
        vSurfaceNormal=mat3(modelMatrix)*localNormal;
        vec4 world=modelMatrix*vec4(p,1.);vWorld=world.xyz;vHeight=h;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform float uSection; uniform vec3 uColor; varying vec3 vWorld; varying vec3 vSurfaceNormal; varying float vHeight; varying vec2 vUv;
      void main(){
        vec3 normal=normalize(vSurfaceNormal);
        if(dot(normal,cameraPosition-vWorld)<0.)normal=-normal;
        vec3 eye=normalize(cameraPosition-vWorld);
        float fresnel=pow(1.-abs(dot(normal,eye)),3.);
        float light=max(0.,dot(normal,normalize(vec3(-.4,1.,.2))));
        float spec=pow(max(0.,dot(reflect(normalize(vec3(.4,-1.,-.2)),normal),eye)),40.);
        float coord = vUv.y*65.;
        float stroke=1.-smoothstep(.008,.008+max(.001,fwidth(coord)),abs(fract(coord+.5)-.5));
        float section=1.-smoothstep(.003,.003+fwidth(vUv.y),abs(vUv.y-.5));
        vec3 color=uColor*(.06+light*.13)+vec3(.12,.39,.45)*fresnel+vec3(1.,.88,.65)*spec*.3;
        color+=stroke*vec3(.21,.77,.87)*(.52+vHeight*.55+fresnel);
        color=mix(color,vec3(.006,.017,.027),smoothstep(.17,.68,length(vUv-.5))*.85);
        color=mix(color,vec3(2.2,1.08,.32),section*uSection);
        gl_FragColor=vec4(color,1.);
      }`
  });
}

export function createMaterialPalette() {
  return {
    gold: new THREE.MeshStandardMaterial({ color: '#ca9c5b', metalness: 0.88, roughness: 0.22 }),
    graphite: new THREE.MeshStandardMaterial({ color: '#202b33', metalness: 0.7, roughness: 0.3 }),
    porcelain: new THREE.MeshStandardMaterial({ color: '#e9e4d8', metalness: 0.05, roughness: 0.28 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#b9dae5', metalness: 0, roughness: 0.06, transmission: 0.92, thickness: 1.1, ior: 1.5, transparent: true, opacity: 1, clearcoat: 1 }),
    light: new THREE.MeshStandardMaterial({ color: '#fff0ce', emissive: '#ffbf69', emissiveIntensity: 2.2, roughness: 0.2 })
  };
}
