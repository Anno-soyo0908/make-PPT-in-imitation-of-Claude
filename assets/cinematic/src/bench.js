import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { brushedMetal, practical, response } from './engine/practicals.js';
import { createContactShade } from './engine/surface-finish.js';
import { createParticleField } from './engine/particles.js';
import { disposeTree } from './engine/assets.js';

function part(group,geometry,material,x=0,y=0,z=0) {
  const m = new T.Mesh(geometry,material);
  m.position.set(x,y,z); group.add(m); return m;
}
function repeated(group,shape,material,n,place) {
  const batch = new T.InstancedMesh(shape,material,n), pose = new T.Object3D();
  for(let i=0;i<n;i++) {
    place(pose,i,i/n*Math.PI*2);
    pose.updateMatrix(); batch.setMatrixAt(i,pose.matrix);
  }
  group.add(batch); return batch;
}
function workshop(seed, ground) {
  const world = new T.Scene();
  world.background = new T.Color('#06121c');
  world.fog = new T.FogExp2('#06121c',.047);
  world.environmentIntensity = .36;
  const cool = new T.DirectionalLight('#93dcff',2.1);
  cool.position.set(-3,4,-2);
  const key = new T.DirectionalLight('#ffdfae',2.8);
  key.position.set(3,5,3);
  world.add(key,cool,new T.HemisphereLight('#93bad4','#2c160f',.55));
  const brass = brushedMetal('#d5924b',seed);
  const enamel = brushedMetal('#2e434c',seed+2,.56);
  const base = part(world,new T.PlaneGeometry(90,90),enamel,0,ground,0);
  base.rotation.x = -Math.PI/2;
  const shade = createContactShade(6,4,.92);
  shade.position.y = ground+.003; world.add(shade);
  // Optical rails recede behind the instrument.
  repeated(world,new T.BoxGeometry(.025,.018,24),brass,10,(m,i)=>m.position.set((i-4.5)*1.33,ground,-3));
  repeated(world,new T.BoxGeometry(.25,14,.33),enamel,42,(m,i)=>m.position.set((i-21)*.72,2,-7.5));
  const strips = new T.MeshBasicMaterial({color:new T.Color(.11,.38,.5)});
  repeated(world,new T.BoxGeometry(.046,9,.04),strips,11,(m,i)=>m.position.set((i-5)*2.88+.33,3,-7.3));
  const dust = createParticleField({seed,color:'#fcd9ac'}); world.add(dust.object);
  return {world,brass,enamel, air(frame,energy) {
    dust.sample(frame.timeMs, .7, .055+.27*energy); dust.setCount(frame.quality.particles);
    strips.color.setRGB(.052+.12*energy,.16+.17*energy,.23+.13*energy);
  }};
}

export function emitter({seed}) {
  const {world,brass,enamel,air} = workshop(seed,-2.08);
  const head = new T.Group(); world.add(head);
  const rim = (r,w,z,mat=brass) => part(head,new T.TorusGeometry(r,w,12,128),mat,0,0,z);
  const shell = (r,h,z,mat) => {
    const wall = part(head,new T.CylinderGeometry(r,r,h,128,1,true),mat,0,0,z);
    wall.rotation.x = Math.PI/2; return wall;
  };
  enamel.side = T.DoubleSide;
  shell(1.57,1.22,-.22,enamel);
  for (const z of [-.83,-.71,-.23,.23,.37]) rim(1.57,.035,z);
  for (let i=0;i<8;i++) rim(1.596,.018,-.64+i*.05,enamel);
  part(head,new T.RingGeometry(1.26,1.58,128),brass,0,0,.39);
  part(head,new T.RingGeometry(1.33,1.54,128),enamel,0,0,.403);
  part(head,new T.CircleGeometry(1.57,128),enamel,0,0,-.81);
  for(let i=0;i<11;i++) rim(.48+i*.083,.027,-.77+.006*i*i);
  rim(1.29,.04,.38); rim(1.525,.011,.41);
  repeated(head,new T.BoxGeometry(.013,.088,.026),brass,144,(m,i,a)=>{
    m.position.set(Math.cos(a)*1.426,Math.sin(a)*1.426,.413);
    m.rotation.z = a+Math.PI/2; m.scale.y = i%12 ? .51 : 1.5;
  });
  repeated(head,new T.SphereGeometry(.038,10,6),brass,12,(m,i,a)=>{
    m.position.set(Math.cos(a)*1.49,Math.sin(a)*1.49,.415);
  });
  // The front element travels on guides and exposes the filament.
  const lens = new T.Group(); head.add(lens);
  const glass = new T.MeshPhysicalMaterial({ color:'#8acfd4', metalness:.3, roughness:.12, transparent:true,
    opacity:.16, clearcoat:1, depthWrite:false });
  part(lens,new T.SphereGeometry(1.21,64,32),glass).scale.z=.109;
  part(lens,new T.TorusGeometry(1.22,.041,12,128),brass);
  for(let i=1;i<14;i++) {
    const r = i*.085;
    part(lens,new T.TorusGeometry(r,.009,8,96),glass,0,0,.132*Math.sqrt(1-r*r/1.47));
  }
  const guides = new T.Group(); head.add(guides);
  guides.position.z=.38;
  repeated(guides,new T.BoxGeometry(.035,.035,1),brass,4,(m,i,a)=>{
    m.position.set(Math.cos(a+.785)*1.225,Math.sin(a+.785)*1.225,.5);
  });
  const filament = new T.MeshStandardMaterial({color:'#b74415',metalness:.52,roughness:.48,emissive:'#ffad42'});
  const points = Array.from({length:441},(_,i)=>{
    const t=i/440,a=t*Math.PI*34;
    return new T.Vector3((t-.5)*1.24,.11*Math.sin(a)+.06*Math.cos(Math.PI*2*t),.11*Math.cos(a));
  });
  const coil = part(head,new T.TubeGeometry(new T.CatmullRomCurve3(points),500,.013,8),filament);
  for (const sign of [-1,1]) {
    part(head,new T.CylinderGeometry(.024,.024,1.19,16),brass,sign*.62,-.53,.11);
    part(head,new T.CylinderGeometry(.071,.095,.32,20),enamel,sign*.62,-.98,.11);
    part(world,new RoundedBoxGeometry(.13,2,.38,3,.048),brass,sign*1.72,-.84,-.22);
    part(world,new T.CylinderGeometry(.25,.25,.36,48),brass,sign*1.72,0,-.22).rotation.z=Math.PI/2;
  }
  part(world,new RoundedBoxGeometry(4,.23,1.86,4,.08),enamel,0,-1.96,-.22);
  part(world,new RoundedBoxGeometry(3.89,.035,1.74,2,.01),brass,0,-1.84,-.22);
  const fire = practical(head,[0,.025,.24],{color:'#ff8b27',power:3.7,range:5,diameter:3.4,opacity:.55});
  const spill = new T.PointLight('#ffa038',1,5); spill.position.set(.2,-1.45,1.4); world.add(spill);
  return {world,landmarks:{filament:coil},anchor:coil,sample(frame) {
    const t=frame.timeMs, heat=.04+.96*response(t,260,1760), slide=response(t,1600,3700);
    lens.position.z = .49 + slide*.99;
    guides.scale.z = lens.position.z-.38;
    filament.emissiveIntensity=.08+heat*3.7;
    fire.set(heat); spill.intensity=.15+response(t,620,2010)*3.5;
    air(frame,heat);
  },checksum:()=>[lens.position.z,fire.light.intensity,spill.intensity],dispose:()=>disposeTree(world)};
}

export function prism({seed}) {
  const {world,brass,enamel,air}=workshop(seed,-1.39);
  const shape = new T.Shape();
  shape.moveTo(-1.52,-1.21); shape.lineTo(1.52,-1.21); shape.lineTo(0,1.47); shape.closePath();
  const crystal = new T.ExtrudeGeometry(shape,{depth:1.37,bevelSegments:5,bevelThickness:.04,bevelSize:.035});
  crystal.translate(0,0,-.68);
  // Edge tint and internal light streaks are a graphic approximation.
  const glass = new T.ShaderMaterial({
    transparent:true, side:T.DoubleSide, depthWrite:false,
    uniforms:{energy:{value:0}},
    vertexShader:`varying vec3 pos, n;
      void main(){ pos=position; n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 pos, n;
      uniform float energy;
      void main(){
        vec3 view=normalize(cameraPosition-pos);
        vec3 normal=normalize(n);
        float edge=pow(1.-abs(dot(normal,view)),3.)*.46;
        float side=abs(normal.x);
        vec3 r=reflect(-view,normal);
        float strip=pow(max(0.,1.-abs(r.x-.24*r.y+.27)),25.);
        float ridge=abs(1.46-pos.y-1.76*abs(pos.x));
        float line=exp(-ridge*12.)+exp(-abs(pos.y+1.19)*19.);
        float internal=exp(-abs(pos.x+.58*pos.y-.24-view.x*.34)*14.);
        vec3 tint=vec3(.018,.076,.112)+vec3(.054,.36,.53)*(side+.5*strip+edge);
        tint+=vec3(.12,.34,.42)*line+vec3(.26,.46,.63)*internal;
        tint+=energy*vec3(.75,.48,.19)*exp(-abs(pos.y-.12)*7.);
        gl_FragColor=vec4(tint,clamp(.25+.43*side+edge+.39*line,0.,.92));
      }`
  });
  const body = part(world,crystal,glass);
  body.add(new T.LineSegments(new T.EdgesGeometry(crystal,27),new T.LineBasicMaterial({color:'#beeeff',transparent:true,opacity:.55})));
  part(world,new RoundedBoxGeometry(3.37,.15,1.78,4,.05),enamel,0,-1.31,0);
  part(world,new RoundedBoxGeometry(3.32,.02,1.76,2,.009),brass,0,-1.27,0);
  const start = new T.Vector3(-.75,.15,0), exit = new T.Vector3(.785,.09,0);
  function ray(a,b,color,r) {
    const d = b.clone().sub(a);
    const mesh=part(world,new T.CylinderGeometry(r,r,d.length(),12,1,true).translate(0,d.length()/2,0),
      new T.MeshBasicMaterial({color,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
    mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
    return mesh;
  }
  ray(new T.Vector3(-7,-.73,0),start,new T.Color(3.2,2.6,1.7),.019);
  const inside=ray(start,exit,new T.Color(1.9,1.6,1.2),.025);
  const spectrum = ['#ff3321','#ff9123','#ffed4c','#6aff7b','#26daff','#4072ff','#983fff'];
  const rays=spectrum.map((c,i)=>{
    const end=new T.Vector3(7.9,-.28-i*.47,0);
    const color=new T.Color(c);
    return [ray(exit,end,color.clone().multiplyScalar(2.1),.016),ray(exit,end,color,.062)];
  });
  const entry = practical(world,start.toArray(),{color:'#ffdda2',power:.6,range:3,diameter:1.2});
  const flash = practical(world,exit.toArray(),{color:'#8adeff',power:1.45,range:3,diameter:2});
  const caustic = new T.PointLight('#614aff',0,4); caustic.position.set(2.8,-.98,.2); world.add(caustic);
  return {world,landmarks:{entry:entry.light,exit:flash.light},anchor:flash.light,sample(frame){
    const t=frame.timeMs, through=response(t,0,670), light=response(t,600,1770);
    inside.scale.y=Math.max(.001,through); inside.visible=through>0;
    rays.forEach(([line,haze])=>{
      line.visible=haze.visible=light>0;
      line.scale.y=haze.scale.y=Math.max(.001,light);
      haze.material.opacity=.105*light;
    });
    glass.uniforms.energy.value=through; entry.set(.93); flash.set(light); caustic.intensity=2.7*response(t,930,1960);
    air(frame,light);
  },checksum:()=>[inside.scale.y,rays[0][0].scale.y,caustic.intensity],dispose:()=>disposeTree(world)};
}
