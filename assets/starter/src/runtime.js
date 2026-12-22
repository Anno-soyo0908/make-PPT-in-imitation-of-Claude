import { DeckState } from './state.js';
import { createAudioScore } from './engine/audio.js';
import { sampleNarrative } from './narrative.js';
import { smooth } from './engine/timeline.js';
import { createClickSound } from './engine/click-sound.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createDeck(manifest, createArt) {
  const app = document.querySelector('#app');
  const state = new DeckState(manifest, matchMedia('(prefers-reduced-motion: reduce)').matches);
  const manualNavigation = Boolean(manifest.interaction?.manual);
  const compact = manifest.interaction?.controls === 'compact';
  const feedback = manifest.interaction?.clickSound ? createClickSound() : null;
  const abort = new AbortController();
  const listen = (target, event, handler) => target.addEventListener(event, handler, { signal: abort.signal });
  const canvas = element('canvas', 'art');
  canvas.setAttribute('aria-hidden', 'true');
  const header = element('header', 'header');
  header.append(element('span', 'wordmark', manifest.title), element('span', 'deck-title', manifest.subtitle));
  const content = element('section', 'content');
  const eyebrow = element('p', 'eyebrow');
  const title = element('h1');
  const description = element('p', 'description');
  const beatText = element('p', 'beat-text');
  beatText.setAttribute('aria-live', 'polite');
  content.append(eyebrow, title, description, beatText);
  const parameterBox = element('section', 'parameter-box');
  const parameterFields = new Map();
  manifest.scenes.forEach((scene, sceneIndex) => {
    const parameters = scene.parameters ?? (scene.parameter ? [scene.parameter] : []);
    parameters.forEach((p, index) => {
      const field = element('div', 'parameter-field');
      const label = element('label', '', p.label);
      const output = element('output');
      const slider = element('input');
      slider.type = 'range';
      slider.id = index === 0 && sceneIndex === manifest.scenes.findIndex(s => s.parameter || s.parameters?.length) ? 'parameter' : `parameter-${scene.id}-${p.id}`;
      slider.dataset.parameterId = p.id;
      slider.min = p.min; slider.max = p.max; slider.step = p.step;
      label.htmlFor = slider.id;
      field.append(label, output, slider); parameterBox.append(field);
      parameterFields.set(`${sceneIndex}:${p.id}`, { field, slider, output, p, sceneIndex });
      listen(slider, 'input', () => {
        if (state.modeName === 'cinema') state.mode('explore');
        state.parameter(Number(slider.value), p.id); draw();
      });
    });
  });
  const status = element('p', 'status'); status.setAttribute('role', 'status');
  const footer = element('footer', 'footer');
  const progress = element('span', 'progress');
  const controls = element('nav', 'controls'); controls.setAttribute('aria-label', '演示控制');
  function button(text, action, target = controls) {
    const node = element('button', '', text); node.type = 'button';
    node.title = text;
    let touchStart, lastTouchActivation=-Infinity;
    const activate=event=>{feedback?.play();action(event);draw();};
    listen(node,'pointerdown',event=>{if(event.pointerType==='touch')touchStart={id:event.pointerId,x:event.clientX,y:event.clientY};});
    listen(node,'pointerup',event=>{
      if(event.pointerType!=='touch'||touchStart?.id!==event.pointerId)return;
      const moved=Math.hypot(event.clientX-touchStart.x,event.clientY-touchStart.y);touchStart=undefined;
      if(moved>8)return;
      // A prior canvas gesture may suppress the compatibility click on touch.
      // Activate on its trusted pointerup and deduplicate the following click.
      lastTouchActivation=performance.now();event.preventDefault();activate(event);
    });
    listen(node,'pointercancel',()=>{touchStart=undefined;});
    listen(node, 'click', event => { if(event.detail>0&&performance.now()-lastTouchActivation<700)return;activate(event); }); target.append(node); return node;
  }
  const previousButton = button('上一节', () => state.previous());
  const nextButton = button('下一节', () => state.next());
  const pauseButton = button('暂停', () => state.pause(!state.reasons.has('user')));
  const autoButton = button('自动播放', event => {
    state.mode(state.modeName === 'cinema' ? 'speaker' : 'cinema');
    if (event?.detail > 0) autoButton.blur();
  });
  const exploreButton = button('探索', event => {
    state.mode(state.modeName === 'explore' ? state.exploration?.resumeMode ?? 'speaker' : 'explore');
    if (state.modeName === 'cinema' && event?.detail > 0) event.currentTarget.blur();
  });
  const restoreButton = button('恢复进入状态', event => {
    state.mode(state.exploration?.resumeMode ?? 'speaker', false);
    if (state.modeName === 'cinema' && event?.detail > 0) event.currentTarget.blur();
  });
  const resetButton = button('重置', () => state.reset());
  const overviewButton = button('总览', () => overview.showModal());
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { status.textContent = '浏览器未允许全屏，可继续使用当前窗口。'; }
  };
  const fullscreenButton = button('全屏', fullscreen);
  let soundButton;
  if (feedback) soundButton = button('静音点击音效', () => {
    const muted = feedback.toggle();
    soundButton.setAttribute('aria-label', muted ? '开启点击音效' : '静音点击音效');
    soundButton.title = muted ? '开启点击音效' : '静音点击音效'; soundButton.textContent = muted ? '♪̸' : '♪';
  });
  if (soundButton) soundButton.setAttribute('aria-label', '静音点击音效');
  const audio = manifest.audio ? createAudioScore(manifest.audio) : null;
  let audioButton;
  if (audio) audioButton = button('开启声音', async () => {
    try { await audio.toggle(); audioButton.textContent = audio.diagnostics().muted ? '开启声音' : '静音'; }
    catch { status.textContent = '声音暂不可用，可继续演示。'; }
  });
  const qualitySelect = element('select', 'quality-select');
  qualitySelect.setAttribute('aria-label', '画质');
  for (const [value, text] of [['auto', '自动画质'], ['high', '高画质'], ['balanced', '平衡'], ['low', '兼容']]) {
    const option = element('option', '', text); option.value = value; qualitySelect.append(option);
  }
  controls.append(qualitySelect);
  footer.append(progress, controls);
  if (compact) {
    app.dataset.controls = 'compact';
    for (const [node, label] of [[previousButton, '上一节'], [nextButton, '下一节'], [fullscreenButton, '全屏']]) node.setAttribute('aria-label', label);
    previousButton.textContent = '←'; nextButton.textContent = '→';
    overviewButton.textContent = '总览'; fullscreenButton.textContent = '⛶';
    if (soundButton) soundButton.textContent = '♪';
    for (const node of [pauseButton, autoButton, exploreButton, restoreButton, resetButton, qualitySelect]) node.dataset.secondary = 'true';
    footer.replaceChildren(previousButton, progress, nextButton, overviewButton, ...(soundButton ? [soundButton] : []), fullscreenButton);
  }
  const overview = element('dialog', 'overview');
  overview.append(element('h2', '', '场景总览'));
  manifest.scenes.forEach((scene, index) => button(scene.title.replace(/\n/g, ''), () => { state.go(index, 0); overview.close(); }, overview));
  button('关闭', () => overview.close(), overview);
  app.append(canvas, header, content, parameterBox, status, footer, overview);
  let sceneSeek, seekOutput;
  const stepButtons = [];
  if (manifest.interaction?.scrub) {
    const steps = element('nav', 'step-capsule'); steps.setAttribute('aria-label', '直接选择演示节拍');
    manifest.scenes.forEach((scene,s) => scene.beats.forEach((beat,b) => {
      const node = button(`${s+1}.${b+1} ${beat.label}`, () => state.go(s,b,true), steps);
      node.setAttribute('aria-label', `${scene.eyebrow} · ${beat.label}`);
      node.textContent = String(stepButtons.length+1).padStart(2,'0');
      node.title = `${scene.eyebrow} · ${beat.label}`; stepButtons.push({node,s,b});
    }));
    const capsule = element('section','seek-capsule');
    const label = element('label','',manifest.interaction.scrubLabel ?? '进度'); label.htmlFor='scene-seek';
    sceneSeek=element('input');sceneSeek.type='range';sceneSeek.id='scene-seek';sceneSeek.min='0';sceneSeek.step='1';sceneSeek.setAttribute('aria-label','当前场景进度');
    seekOutput=element('output');seekOutput.htmlFor='scene-seek';capsule.append(label,sceneSeek,seekOutput);
    listen(sceneSeek,'input',()=>{state.seek(state.sceneIndex,Number(sceneSeek.value));draw();});
    app.append(steps,capsule);
  }
  let entry;
  let clickHint;
  if (manifest.interaction?.startScreen) {
    entry = element('section', 'entry-screen');
    entry.setAttribute('aria-label', '演示入口');
    entry.append(element('p', 'entry-kicker', manifest.subtitle), element('h2', '', manifest.title), element('p', '', '点击进入，跟随镜头观看。观看中点击画面可按自己的节奏推进。'));
    const enter = element('button', 'enter-button', '进入演示'); enter.type = 'button'; entry.append(enter);
    Object.assign(entry.style, { position: 'fixed', inset: '0', zIndex: '20', display: 'grid', alignContent: 'center', justifyItems: 'center', gap: '18px', padding: '32px', textAlign: 'center', background: '#e8dfd4ed', backdropFilter: 'blur(12px)' });
    app.append(entry);
    state.pause(true, 'entry');
    for (const node of [header, content, parameterBox, footer]) node.inert = true;
    listen(enter, 'click', event => { event.stopPropagation(); start(); });
  }
  function start() {
    if (entry) entry.hidden = true;
    for (const node of [header, content, parameterBox, footer]) node.inert = false;
    state.pause(false, 'entry'); state.mode(manualNavigation ? 'speaker' : 'cinema');
    document.activeElement?.blur(); draw();
  }
  let suppressClickUntil = 0;
  let pointerOrigin;
  let pointerStartedOnControl=false;
  if (manifest.interaction?.advanceOnClick) {
    app.dataset.clickNavigation = 'true';
    clickHint = element('span', 'click-hint');
    clickHint.setAttribute('aria-hidden', 'true'); header.append(clickHint);
    listen(app, 'pointerdown', event => {
      pointerStartedOnControl=Boolean(event.target.closest('button,input,select,textarea,a,dialog,.parameter-box,.seek-capsule,.step-capsule'));
      pointerOrigin = pointerStartedOnControl ? undefined : { x:event.clientX,y:event.clientY };
    });
    listen(app, 'pointerup', event => {
      if (pointerOrigin && Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 8) suppressClickUntil = performance.now() + 500;
      pointerOrigin = undefined;
    });
    listen(app, 'pointercancel', () => { pointerOrigin = undefined; suppressClickUntil = performance.now() + 500; });
    listen(app, 'click', event => {
      if (pointerStartedOnControl || (entry && !entry.hidden) || overview.open || performance.now() < suppressClickUntil || event.target.closest('button,input,select,textarea,a,dialog,[contenteditable=true],.parameter-box,.seek-capsule,.step-capsule')) return;
      if (state.modeName === 'explore') return;
      feedback?.play();
      if (state.reasons.has('user')) state.pause(false);
      else if (state.finished) { state.go(0, 0, true); state.mode(manualNavigation ? 'speaker' : 'cinema'); }
      else { state.mode('speaker'); state.next(); }
      draw();
    });
  }
  const art = createArt({ canvas, manifest, onStatus: message => { if (status.textContent !== message) status.textContent = message; }, onContext: lost => { state.pause(lost, 'context'); lastTime = null; } });
  if (art.orbitEnabled) {
    const resetView = button('复位视角', () => art.resetView(), footer);
    resetView.setAttribute('aria-label','复位视角');resetView.textContent='↺';
  }
  qualitySelect.hidden = !art.setQuality;
  listen(qualitySelect, 'change', () => { art.setQuality?.(qualitySelect.value); draw(); });
  let frameId;
  let lastTime = null;
  let manual = false;
  let disposed = false;
  let uiKey = '';
  let contentScene = -1;
  let ghost;
  let ghostOpacity = 1;
  let textTransitionId = null;
  let lastInteraction = performance.now();
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) listen(document, event, () => { lastInteraction = performance.now(); });
  function captureCopy() {
    ghost?.remove();
    const bounds = content.getBoundingClientRect();
    ghost = content.cloneNode(true);
    ghost.className = 'copy-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {
      position: 'fixed', left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`,
      margin: '0', transform: 'none', pointerEvents: 'none', zIndex: '1', color: getComputedStyle(content).color
    });
    [...content.children].forEach((child, index) => {
      const computed = getComputedStyle(child);
      for (const property of ['font', 'letterSpacing', 'lineHeight', 'whiteSpace', 'maxWidth', 'textAlign', 'margin', 'padding', 'borderLeft', 'color']) ghost.children[index].style[property] = computed[property];
    });
    app.append(ghost);
  }
  function draw() {
    if (disposed) return;
    const scene = state.scene;
    const frame = state.frame();
    if (sceneSeek) {
      const duration=scene.beats.at(-1).atMs;sceneSeek.max=String(duration);sceneSeek.value=String(state.timeMs);
      seekOutput.textContent=`${duration ? Math.round(state.timeMs/duration*100) : 100}%`;
      sceneSeek.setAttribute('aria-valuetext',`${sceneSeek.value} 毫秒，${seekOutput.textContent}`);
      stepButtons.forEach(({node,s,b})=>node.setAttribute('aria-current',String(s===state.sceneIndex&&b===state.beatIndex)));
    }
    if (clickHint) clickHint.textContent = state.modeName === 'explore' ? '调整后点击“保留参数继续”' : state.finished ? '点击画面重播' : manualNavigation ? (art.orbitEnabled ? '点击推进 · 拖拽旋转 · 底部自由选状态' : '点击任意空白处 · 推进一个节拍') : state.reasons.has('user') ? '点击画面恢复播放' : state.modeName === 'cinema' ? '自动播放中 · 点击切到手动' : '点击画面继续 · A 自动播放';
    const narrative = sampleNarrative(scene, state.timeMs, state.beatIndex);
    const parametersVisible = Boolean(scene.parameter || scene.parameters?.length) && state.timeMs >= (scene.parameterRevealMs ?? 0);
    if (frame.from && frame.transitionId !== textTransitionId && !frame.reducedMotion) {
      const visibleCopyOpacity = Number(content.style.opacity || 1);
      const visibleGhostOpacity = Number(ghost?.style.opacity || 0);
      if (contentScene >= 0 && (!ghost || visibleCopyOpacity > visibleGhostOpacity)) {
        captureCopy(); ghostOpacity = visibleCopyOpacity;
      } else ghostOpacity = visibleGhostOpacity;
      textTransitionId = frame.transitionId;
    }
    contentScene = state.sceneIndex;
    if (!frame.from) { ghost?.remove(); ghost = null; textTransitionId = null; }
    const key = `${state.sceneIndex}:${state.beatIndex}:${narrative.beatIndex}:${parametersVisible}:${state.modeName}:${state.reasons.has('user')}:${JSON.stringify(state.params[state.sceneIndex])}:${state.finished}`;
    if (key !== uiKey) {
      uiKey = key;
      eyebrow.textContent = narrative.eyebrow;
      title.textContent = narrative.title;
      description.textContent = narrative.description;
      app.dataset.scene = scene.id;
      app.dataset.layout = scene.beats[narrative.beatIndex].layout ?? scene.layout ?? 'left';
      app.dataset.theme = scene.theme ?? 'light';
      app.dataset.mode = state.modeName;
      app.dataset.hasParameters = String(Boolean(scene.parameter || scene.parameters?.length));
      beatText.textContent = narrative.text;
      progress.textContent = `${String(state.sceneIndex + 1).padStart(2, '0')} / ${String(manifest.scenes.length).padStart(2, '0')} · ${state.beat.label}${state.finished ? ' · 播放结束' : ''}`;
      pauseButton.textContent = state.reasons.has('user') ? '继续' : '暂停';
      autoButton.textContent = state.modeName === 'cinema' ? '停止自动' : '自动播放';
      exploreButton.textContent = state.modeName === 'explore' ? '保留参数继续' : '探索';
      restoreButton.hidden = state.modeName !== 'explore';
      if (compact) {
        progress.textContent = `${String(manifest.scenes.slice(0, state.sceneIndex).reduce((sum, s) => sum + s.beats.length, 0) + state.beatIndex + 1).padStart(2, '0')} / ${manifest.scenes.reduce((sum, s) => sum + s.beats.length, 0)}`;
      }
      parameterBox.hidden = !parametersVisible;
      parameterFields.forEach(({ field, slider, output, p, sceneIndex }) => {
        field.hidden = sceneIndex !== state.sceneIndex;
        if (field.hidden) return;
        slider.value = state.params[state.sceneIndex][p.id];
        output.textContent = `${Number(slider.value).toLocaleString('zh-CN', { maximumFractionDigits: 8 })}${p.unit}`;
        slider.setAttribute('aria-valuetext', output.textContent);
      });
    }
    if (frame.transitionType === 'fade' && !art.handlesTransitions) {
      const opacity = Math.abs(frame.mix * 2 - 1);
      canvas.style.opacity = String(opacity);
      art.render({ ...frame, current: frame.mix < 0.5 ? frame.from : frame.current, from: null, mix: 1 });
    } else {
      canvas.style.opacity = '1';
      art.render(frame);
    }
    const copyProgress = frame.reducedMotion ? 1 : smooth(narrative.progress);
    const entering = frame.from ? smooth(Math.max(0, (frame.mix - 0.62) / 0.3)) : 1;
    content.style.opacity = String(copyProgress * entering);
    content.style.transform = frame.reducedMotion ? 'none' : `translateY(${(1 - copyProgress * entering) * 12}px)`;
    if (ghost) ghost.style.opacity = String(ghostOpacity * (1 - smooth(Math.min(1, frame.mix / 0.38))));
    app.dataset.quiet = String(state.modeName === 'cinema' && state.reasons.size === 0 && performance.now() - lastInteraction > 2500);
    audio?.sync(frame, state.reasons.size > 0);
  }
  function resize() {
    art.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 1.75));
    draw();
  }
  function loop(now) {
    if (disposed) return;
    if (!manual && lastTime !== null) {
      const delta = Math.max(0, now - lastTime);
      if (!document.hidden) art.observeFrame?.(delta);
      state.tick(Math.min(50, delta));
    }
    lastTime = now;
    draw();
    frameId = requestAnimationFrame(loop);
  }
  listen(window, 'resize', resize);
  listen(document, 'visibilitychange', () => { state.pause(document.hidden, 'hidden'); lastTime = null; });
  listen(document, 'keydown', event => {
    if (entry && !entry.hidden) return;
    if (overview.open || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,textarea,select,[contenteditable=true]')) return;
    if (event.target.closest('button') && [' ', 'Enter'].includes(event.key)) return;
    const actions = {
      ArrowRight: () => state.next(), ' ': () => state.next(), ArrowLeft: () => state.previous(),
      PageDown: () => state.go(Math.min(manifest.scenes.length - 1, state.sceneIndex + 1), 0),
      PageUp: () => state.go(Math.max(0, state.sceneIndex - 1), 0),
      p: () => state.pause(!state.reasons.has('user')), a: () => state.mode(state.modeName === 'cinema' ? 'speaker' : 'cinema'),
      r: () => state.reset(), o: () => overview.showModal(), f: fullscreen
    };
    const action = actions[event.key] ?? actions[event.key.toLowerCase()];
    if (manualNavigation && event.key.toLowerCase() === 'a') return;
    if (feedback && event.key.toLowerCase() === 'm') { event.preventDefault(); soundButton.click(); return; }
    if (event.key.toLowerCase() === 'm' && audioButton) { event.preventDefault(); audioButton.click(); return; }
    if (action) { event.preventDefault(); if (['ArrowRight', ' ', 'ArrowLeft', 'PageDown', 'PageUp'].includes(event.key)) feedback?.play(); action(); draw(); }
  });
  let touchStart = null;
    listen(canvas, 'pointerdown', event => { if (!art.orbitEnabled && event.pointerType === 'touch') touchStart = { x: event.clientX, y: event.clientY }; });
  listen(canvas, 'pointerup', event => {
    if (!touchStart) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) state.next(); else state.previous(); }
    touchStart = null; draw();
  });
  listen(canvas, 'pointercancel', () => { touchStart = null; });
  function dispose() {
    if (disposed) return;
    disposed = true; cancelAnimationFrame(frameId); abort.abort(); art.dispose(); audio?.dispose(); feedback?.dispose(); app.replaceChildren();
  }
  window.__CINEDECK__ = {
    snapshot: () => ({ ...state.snapshot(), renderer: art.diagnostics?.() ?? {}, audio: audio?.diagnostics() ?? null, clickSound: feedback?.diagnostics() ?? null, disposed }),
    start,
    captureCanvas: () => { draw(); return canvas.toDataURL('image/png'); },
    go: (scene, beat) => { state.go(scene, beat, true); draw(); },
    next: () => { state.next(); draw(); }, previous: () => { state.previous(); draw(); },
    reset: () => { state.reset(); draw(); }, pause: value => { state.pause(value); draw(); },
    mode: (name, keep) => { state.mode(name, keep); draw(); },
    parameter: (value, id) => { state.parameter(value, id); draw(); },
    seek: (scene,timeMs) => { state.seek(scene,timeMs);draw(); }, resetView: () => { art.resetView?.();draw(); },
    quality: level => { art.setQuality?.(level); draw(); },
    contextLoss: () => art.loseContext?.(), contextRestore: () => art.restoreContext?.(),
    step: ms => { manual = true; state.tick(ms); draw(); },
    resumeClock: () => { manual = false; lastTime = null; }, dispose
  };
  resize(); frameId = requestAnimationFrame(loop);
  listen(window, 'pagehide', dispose);
  return window.__CINEDECK__;
}
