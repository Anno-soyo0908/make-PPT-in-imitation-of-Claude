import { response } from './engine/practicals.js';
import { sampleInterference, relativeIntensity } from './engine/optics.js';

export function createLightFallback(canvas, manifest, onStatus) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('二维图形上下文不可用');
  let width = 1;
  let height = 1;
  let disposed = false;
  let checksum = '';

  function path(points, color, lineWidth = 2) {
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.stroke();
  }

  function circle(x, y, radius, color) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  return {
    handlesTransitions: false,
    resize(w, h, ratio) {
      width = w; height = h;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    },
    render(frame) {
      if (disposed) return;
      const state = frame.current;
      const definition = manifest.scenes[state.sceneIndex];
      const dark = definition.theme === 'dark';
      const mobile = width < 800;
      const centerX = mobile || ['center','masthead'].includes(definition.layout) ? width * 0.5 : definition.layout === 'right' ? width * 0.3 : width * 0.72;
      const centerY = height * (mobile ? .55 : definition.layout === 'masthead' ? .58 : .48);
      const scale = Math.min(width, height) * (mobile ? 0.27 : 0.3);
      const experimentIndex = manifest.scenes.findIndex(scene => scene.visual === 'interference');
      const phase = definition.visual === 'sensor' ? frame.parametersByScene?.[experimentIndex]?.phase ?? 0 : state.params.phase ?? 0;
      const amplitude = state.params.amplitude ?? 0.5;
      context.fillStyle = dark ? '#09242d' : '#ddd9ca';
      context.fillRect(0, 0, width, height);

      if (definition.visual === 'emitter') {
        const glow = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, scale);
        const heat=response(state.timeMs,260,1760);
        glow.addColorStop(0, '#fff3cb'); glow.addColorStop(.12+.24*heat, '#ba7228'); glow.addColorStop(1, '#09242d');
        context.fillStyle = glow;
        context.fillRect(centerX - scale, centerY - scale, scale * 2, scale * 2);
        context.beginPath();context.arc(centerX,centerY,scale*(.64+.18*response(state.timeMs,1600,3700)),0,Math.PI*2);
        context.strokeStyle='#e7aa5f';context.lineWidth=3;context.stroke();
        path(Array.from({length:180},(_,i)=>[centerX+scale*(i/180-.5),centerY+scale*.088*Math.cos(i*.6)]),heat>.5?'#fff4d3':'#542715',3);
        for (let i = 0; i < 16; i++) {
          const angle = i * Math.PI / 8;
          path([[centerX + Math.cos(angle) * scale * 0.4, centerY + Math.sin(angle) * scale * 0.4],
            [centerX + Math.cos(angle) * scale * 0.85, centerY + Math.sin(angle) * scale * 0.85]], '#ae7e3e');
        }
      } else if (definition.visual === 'prism') {
        const left = centerX - scale * 0.5;
        path([[left, centerY + scale * 0.55], [centerX, centerY - scale * 0.65], [centerX + scale * 0.5, centerY + scale * 0.55], [left, centerY + scale * 0.55]], '#bdd7d3');
        path([[centerX - scale, centerY], [centerX, centerY]], '#fff1c9', 3);
        const reveal=response(state.timeMs,600,1770);
        if(reveal) ['#ff3321','#ff9123','#ffed4c','#6aff7b','#26daff','#4072ff','#983fff'].forEach((color, i) => {
          path([[centerX, centerY], [centerX + scale * .95*reveal, centerY + (i - 3) * scale * .14*reveal]], color);
        });
      } else if (definition.visual === 'sensor') {
        const cell = scale * 0.13;
        for (let i = 0; i < 100; i++) {
          const x = i % 10 - 4.5;
          const y = Math.floor(i / 10) - 4.5;
          const intensity = Math.exp(-(x * x + y * y) / 12) * response(state.timeMs,520,2300) * relativeIntensity(phase);
          context.fillStyle = `hsl(43 36% ${25 + intensity * 50}%)`;
          context.fillRect(centerX + x * cell, centerY + y * cell, cell * 0.88, cell * 0.88);
        }
      } else if (definition.visual === 'wave') {
        for(let j=-5;j<=5;j++) {
          path(Array.from({length:160},(_,i)=>[centerX+scale*(i/80-1),centerY+scale*(j*.08+.21*Math.sin(i*.085-state.timeMs*.0012+j*.14))]),
            j===0 && state.timeMs>2700 ? '#ffcd73' : '#67cbda',j===0?3:1);
        }
      } else {
        for (let line = 0; line < 3; line++) {
          const points = [];
          for (let i = 0; i < 150; i++) {
            const x = (i / 149 - 0.5) * 5;
            const wave = sampleInterference(x, state.timeMs / 1000, phase, amplitude);
            const value = [wave.first, wave.second, wave.sum][line];
            points.push([centerX + x * scale * 0.34, centerY - value * scale * 0.3 + (line - 1) * 35]);
          }
          path(points, ['#64c7c7', '#d99d59', '#f4e8cf'][line]);
        }
      }
      checksum = `${state.sceneIndex}:${state.timeMs}:${phase}:${amplitude}`;
      onStatus(`二维兼容表达${definition.visual === 'interference' ? ` · 相对强度 ${relativeIntensity(phase).toFixed(3)}` : ''}`);
    },
    diagnostics: () => ({ backend: 'canvas2d', nodes: disposed ? 0 : 3, geometries: 0, textures: 0, positionChecksum: checksum }),
    dispose() { disposed = true; }
  };
}
