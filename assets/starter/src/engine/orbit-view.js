// An authored camera remains the base shot. User rotation is an independent,
// bounded offset, so rotating never advances the presentation clock.
export class OrbitView {
  constructor() { this.yaw = 0; this.pitch = 0; }
  drag(dx, dy, height) {
    if (![dx, dy, height].every(Number.isFinite) || height <= 0) return;
    this.yaw = ((this.yaw - dx / height * 3.2 + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.pitch = Math.max(-.85, Math.min(.85, this.pitch + dy / height * 2.4));
  }
  reset() { this.yaw = 0; this.pitch = 0; }
  // Rotate the viewing direction while staying on the authored travel path.
  look(shot) {
    if (!this.yaw && !this.pitch) return structuredClone(shot);
    const [x,y,z]=shot.target.map((v,i)=>v-shot.position[i]);
    const radius=Math.hypot(x,y,z), yaw=Math.atan2(x,z)+this.yaw;
    const pitch=Math.max(-1.48,Math.min(1.48,Math.atan2(y,Math.hypot(x,z))-this.pitch));
    const dir=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)];
    return {...shot,position:[...shot.position],target:dir.map((n,i)=>shot.position[i]+radius*n)};
  }
  apply(shot) {
    if (!this.yaw && !this.pitch) return structuredClone(shot);
    const [x,y,z] = shot.position.map((v,i) => v-shot.target[i]);
    const radius = Math.hypot(x,y,z), yaw = Math.atan2(x,z)+this.yaw;
    const elevation = Math.max(.045, Math.min(1.30, Math.atan2(y,Math.hypot(x,z))+this.pitch));
    return { ...shot, target:[...shot.target], position:[
      shot.target[0]+radius*Math.cos(elevation)*Math.sin(yaw),
      shot.target[1]+radius*Math.sin(elevation),
      shot.target[2]+radius*Math.cos(elevation)*Math.cos(yaw)
    ] };
  }
}
