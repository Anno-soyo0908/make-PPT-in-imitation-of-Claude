import * as T from 'three';
import { seededRandom } from './timeline.js';

// A seamless noise tile, sampled in world space. No media or wall-clock time.
export function createTidalSky(world,seed=47) {
  const random=seededRandom(seed);
  const tile=new T.DataTexture(Uint8Array.from({length:256*256},()=>random()*256),256,256,T.RedFormat);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.magFilter=T.LinearFilter;tile.minFilter=T.LinearMipmapLinearFilter;
  tile.generateMipmaps=true;tile.needsUpdate=true;
  const clock={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{clock,grain:{value:tile}},depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.);
        ray=transpose(mat3(viewMatrix))*v.xyz;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D grain;
      uniform float clock;
      float n(vec2 p){return texture2D(grain,p/256.).r;}
      float cloud(vec2 p){
        return .51*n(p)+.26*n(2.14*p)+.15*n(4.6*p)+.08*n(9.3*p);
      }
      vec3 heavens(vec3 d){
        vec3 centre=normalize(vec3(.012,.308,-1.));
        vec2 p=vec2(d.x-.012,d.y-.294);
        float side=smoothstep(.2,.85,-d.z);
        float h=max(0.,d.y);
        vec2 uv=vec2(atan(d.x,-d.z),asin(clamp(d.y,-1.,1.)));
        vec3 c=mix(vec3(.19,.092,.09),vec3(.003,.009,.029),1.-exp(-h*9.));
        float dust=cloud(uv*8.+vec2(clock*.045,0.));
        c+=vec3(.077,.046,.095)*pow(dust,3.);
        vec2 stars=uv*255.;
        float speck=texture2D(grain,(floor(stars)+.5)/256.,-8.).r;
        c+=smoothstep(.977,1.,speck)*exp(-18.*dot(fract(stars)-.5,fract(stars)-.5))*1.9;
        float r=length(p)/.202;
        vec3 normal=vec3(p/.202,sqrt(max(0.,1.-r*r)));
        float sun=max(0.,dot(normal,normalize(vec3(.84,.46,-.24))));
        vec2 band=vec2(atan(normal.x,normal.z+.001)*3.+clock*.32,normal.y*13.-normal.x*3.);
        float gas=cloud(band+cloud(band*1.6+clock*.12)*1.7);
        vec3 planet=mix(vec3(.005,.016,.042),vec3(.042,.19,.27),gas)*(.18+sun*2.);
        planet+=vec3(1.6,.67,.32)*pow(sun,2.)*(.5+gas);
        planet+=vec3(.3,.74,1.)*pow(min(1.,r),18.)*(.13+sun);
        c=mix(c,planet,side*(1.-smoothstep(.994,1.005,r)));
        c+=side*vec3(.25,.49,.75)*exp(-abs(r-1.)*15.)*(.2+sun);
        vec2 q=mat2(.968,-.25,.25,.968)*p;
        q.y*=5.8;
        float a=length(q);
        float belt=(smoothstep(.224,.231,a)-smoothstep(.388,.408,a))*
          (.26+.74*n(vec2(a*680.,2.)))*(.66+.34*cos(a*295.));
        belt*=1.-.94*exp(-pow(abs(a-.313)*155.,2.));
        float lit=cloud(vec2(a*28.,atan(q.y,q.x)*3.-clock*.7));
        c+=side*vec3(1.6,.89,.46)*belt*(lit+.3)*max(smoothstep(.99,1.01,r),1.-step(0.,q.y));
        float glow=length(d-normalize(vec3(.27,.026,-1.)));
        c+=vec3(1.,.48,.19)*(.48*exp(-glow*7.)+5.*exp(-glow*88.));
        return c;
      }
      vec2 slope(vec2 p){
        vec2 a=vec2(clock*.8,-clock*1.3);
        vec2 s=vec2(sin(1.9*p.x+p.y+a.x),sin(p.y*2.9-.8*p.x+a.y))*.028;
        p*=vec2(.9,2.6);
        s+=.14*(vec2(n(p+a),n(p-a+16.))-.5);
        s+=.095*(vec2(n(p*3.7-a*1.5),n(p*4.+a))-.5);
        s+=.062*(vec2(n(p*15.+a*3.),n(p*12.-a*3.))-.5);
        return s;
      }
      vec3 surface(vec3 d,vec3 eye){
        vec3 skyColor=heavens(d);
        float dist=max(.12,eye.y)/max(.0005,-d.y);
        vec2 point=eye.xz+d.xz*dist;
        vec2 s=slope(point)*(1.-.7*smoothstep(14.,120.,dist));
        vec3 normal=normalize(vec3(s.x,1.,s.y));
        vec3 mirror=reflect(d,normal);
        mirror.y=abs(mirror.y);
        float f=pow(1.-clamp(dot(-d,normal),0.,1.),4.);
        vec3 sea=mix(vec3(.003,.023,.044)+.055*s.y,heavens(mirror),.17+.78*f);
        sea+=vec3(3.,1.5,.6)*pow(max(0.,dot(mirror,normalize(vec3(.27,.026,-1.)))),680.);
        return mix(sea,skyColor,smoothstep(-.014,.002,d.y));
      }
      vec3 below(vec3 d,vec3 eye){
        float depth=max(.05,-eye.y);
        vec3 lamp=normalize(vec3(.11,.64,-.8));
        float l=max(0.,dot(lamp,d));
        float path=depth/max(.035,d.y);
        vec2 p=eye.xz+path*d.xz;
        vec2 s=slope(p);
        float glow=pow(l,7.)+.4*pow(l,50.);
        vec3 c=mix(vec3(.001,.009,.024),vec3(.008,.18,.235),smoothstep(-.55,.8,d.y));
        c+=vec3(.016,.39,.48)*glow;
        float sky=pow(max(0.,l+.7*s.x+.46*s.y),16.);
        c+=vec3(.34,1.45,1.37)*sky*smoothstep(.035,.4,d.y)*exp(-path*.034);
        // Integrate drifting bands along the viewing ray toward the surface.
        float shafts=0.;
        for(int i=0;i<9;i++){
          vec3 v=eye+d*(1.+float(i)*1.6);
          vec2 beam=v.xz-v.y*lamp.xz/lamp.y;
          float a=n(beam*vec2(.77,.17)+clock*.115);
          float b=n(beam*vec2(2.8,.28)-clock*.19);
          shafts+=pow(a*.76+b*.24,3.)*(1.-smoothstep(-.3,.4,v.y));
        }
        c+=vec3(.013,.098,.109)*shafts*(.09+glow);
        vec2 offset=d.xy-lamp.xy;
        float theta=atan(offset.x,-offset.y);
        float spread=n(vec2(theta*14.+clock*.38,7.))*.68+n(vec2(theta*36.-clock*.21,1.))*.32;
        c+=vec3(.035,.48,.53)*pow(spread,3.)*exp(-length(offset)*1.9);
        return c;
      }
      void main(){
        vec3 d=normalize(ray);
        vec3 eye=cameraPosition;
        float line=eye.y+.38*d.y+.017*sin(d.x*13.+clock*4.)+.009*sin(d.x*27.-clock*6.);
        float wet=1.-smoothstep(-.014,.014,line);
        float film=exp(-abs(line)*68.);
        d.y+=film*.048*sin(60.*line);
        d=normalize(d);
        vec3 c=vec3(0.);
        if(wet<1.)c+=(1.-wet)*surface(d,eye);
        if(wet>0.)c+=wet*below(d,eye);
        gl_FragColor=vec4(c+film*vec3(.095,.32,.34),1.);
      }`
  });
  const background=new T.Mesh(new T.PlaneGeometry(2,2),material);
  background.frustumCulled=false;background.renderOrder=-100;
  world.add(background);
  return {sample(timeMs){clock.value=timeMs/1000;},dispose(){world.remove(background);tile.dispose();material.dispose();background.geometry.dispose();}};
}
