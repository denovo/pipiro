import { canvasShow, worlds } from './backdrops.js';
import { lightShow } from './light-show.js';

const FADE_MS = 3000;
const IDLE_MS = 45000;
const MAX_PIXELS = 3_000_000;

export function createAurora(arena) {
  let canvas = document.createElement('canvas');
  let show = lightShow(canvas);
  // A canvas that acquired WebGL can't switch to 2D after a shader failure.
  if (!show) {
    canvas = document.createElement('canvas');
    show = canvasShow(canvas);
  }
  if (!show) return { motion() {}, theme() {}, shuffle() {} };
  canvas.className = 'aurora';
  canvas.setAttribute('aria-hidden', 'true');
  arena.prepend(canvas);

  let world = 'Sunset', tint, index = 0;
  show.theme(worlds[world], false);
  let fadeStart = null;
  let elapsed = 0, motionTime = 0, lastFrame, frameId, idleTimer;
  let enabled = false, visible = true, idle = false, running = false;

  function paint() {
    const time = motionTime / 4200;
    const p = fadeStart === null ? 1 : Math.min(1, (elapsed - fadeStart) / FADE_MS);
    if (p === 1) fadeStart = null;
    show.draw(index, time, p);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    // Keep edges crisp while bounding fill rate on 3× phones and large desktops.
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (w * h)));
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (width === canvas.width && height === canvas.height) return;
    canvas.width = width;
    canvas.height = height;
    paint();
  }

  function theme(name, accent) {
    if (world === name && tint === accent) return;
    world = name;
    tint = accent;
    show.theme(tint || worlds[world], Boolean(tint));
    paint();
  }

  function shuffle() {
    if (!enabled) return;
    // Redraw the current composite before copying: WebGL discards presented frames.
    paint();
    show.snapshot();
    index++;
    fadeStart = elapsed;
  }

  function tick(now) {
    if (!running) return;
    const delta = Math.max(0, Math.min(now - lastFrame, 100));
    elapsed += delta;
    motionTime += delta * (idle ? .35 : 1);
    lastFrame = now;
    paint();
    frameId = requestAnimationFrame(tick);
  }

  function sync() {
    const shouldRun = enabled && visible && !document.hidden &&
      !document.querySelector('dialog[open], #board-overlay:not([hidden])');
    if (running === shouldRun) return;
    running = shouldRun;
    cancelAnimationFrame(frameId);
    document.documentElement.classList.toggle('ambient-running', running);
    if (running) {
      lastFrame = performance.now();
      frameId = requestAnimationFrame(tick);
    }
  }

  function wake() {
    idle = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { idle = true; }, IDLE_MS);
  }

  function resume() {
    const rect = arena.getBoundingClientRect();
    visible = rect.bottom > 0 && rect.top < window.innerHeight;
    if (visible && !document.hidden) wake();
    sync();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pageshow', resume);
  canvas.addEventListener('contextrestored', paint);
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    const restored = lightShow(canvas);
    if (!restored) return;
    show = restored;
    show.theme(tint || worlds[world], Boolean(tint));
    fadeStart = null;
    paint();
  });
  document.addEventListener('pointerdown', wake, { passive: true });
  document.addEventListener('keydown', wake);
  const observer = new MutationObserver(sync);
  for (const overlay of document.querySelectorAll('dialog, #board-overlay')) {
    observer.observe(overlay, { attributeFilter: ['open', 'hidden'] });
  }
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) wake();
    sync();
  }).observe(arena);
  return {
    theme,
    shuffle,
    motion(value) {
      enabled = value;
      resume();
    },
  };
}
