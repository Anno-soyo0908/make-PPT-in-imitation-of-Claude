import * as THREE from 'three';
import { seededRandom } from './timeline.js';

// Local procedural maps, bundled without network assets. Colour and height use
// different colour spaces; bump scale is expressed in world units.
export function createSurfaceFinish(kind, color, seed = 218) {
  const size=512, random=seededRandom(seed), base=new THREE.Color(color);
  const colorCanvas=document.createElement('canvas'),heightCanvas=document.createElement('canvas');
  colorCanvas.width=heightCanvas.width=size;colorCanvas.height=heightCanvas.height=size;
  const c=colorCanvas.getContext('2d'), h=heightCanvas.getContext('2d');
  const colorData=c.createImageData(size,size),heightData=h.createImageData(size,size);
  // CSS colours are converted back to sRGB for an sRGB texture.
  const rgb=base.clone().convertLinearToSRGB();
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const noise=random()-.5;
    const grain=kind==='wood' ? Math.sin(x*.13+Math.sin(y*.017)*2.5+Math.sin(x*.025)*3)*.055+Math.sin(x*.8+y*.008)*.015 : kind==='stone' ? Math.sin(x*.027+Math.sin(y*.03)*2)*.012 : 0;
    const value=1+noise*(kind==='paper'?.024:.045)+grain;
    const index=(y*size+x)*4;
    colorData.data.set([Math.min(255,rgb.r*255*value),Math.min(255,rgb.g*255*value),Math.min(255,rgb.b*255*value),255],index);
    const height=128+noise*(kind==='paper'?36:22)+grain*230;
    heightData.data.set([height,height,height,255],index);
  }
  c.putImageData(colorData,0,0);h.putImageData(heightData,0,0);
  if(kind==='paper')for(let i=0;i<4500;i++) {
    const x=random()*size,y=random()*size;
    h.strokeStyle=random()>.5?'#a6a6a63c':'#62626238';h.lineWidth=.45;
    h.beginPath();h.moveTo(x,y);h.lineTo(x+random()*9-4,y+random()*3);h.stroke();
  }
  const map=new THREE.CanvasTexture(colorCanvas),bumpMap=new THREE.CanvasTexture(heightCanvas);
  map.colorSpace=THREE.SRGBColorSpace;bumpMap.colorSpace=THREE.NoColorSpace;
  for(const texture of [map,bumpMap]) {texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;if(kind==='stone')texture.repeat.set(4,4);}
  return new THREE.MeshPhysicalMaterial({ color:'white',map,bumpMap,
    bumpScale:kind==='paper'?.013:kind==='wood'?.022:.035,
    roughness:kind==='paper'?.68:kind==='wood'?.56:.87,
    metalness:0,side:kind==='paper'?THREE.DoubleSide:THREE.FrontSide,
    sheen:kind==='paper'?.28:0,sheenRoughness:.8,sheenColor:new THREE.Color('#e5dbc8') });
}

export function createContactShade(width, depth, opacity=.25) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const context=canvas.getContext('2d'),gradient=context.createRadialGradient(64,64,22,64,64,63);
  gradient.addColorStop(0,'#000');gradient.addColorStop(.6,'#0008');gradient.addColorStop(1,'#0000');
  context.fillStyle=gradient;context.fillRect(0,0,128,128);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,depth),new THREE.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false}));
  mesh.rotation.x=-Math.PI/2;return mesh;
}
