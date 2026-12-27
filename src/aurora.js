import { backdrop } from './backdrops.js';

const FADE_MS = 3000;
const IDLE_MS = 45000;
const MAX_PIXELS = 3_000_000;

export function createAurora(arena) {
  const canvas = document.createElement('canvas');
  canvas.className = 'aurora';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d', { alpha: false });
  const buffer = document.createElement('canvas').getContext('2d', { alpha: false });
  if (!context || !buffer) return { motion() {}, theme() {}, shuffle() {} };
  arena.prepend(canvas);

  let world = 'Sunset', tint, index = 0;
  let current = backdrop(index, world, tint);
  let fadeStart = null;
  let elapsed = 0, lastFrame, frameId, idleTimer;
  let enabled = false, visible = true, idle = false, running = false;

  function paint() {
    const time = elapsed / 4200;
    current(context, time);
    if (fadeStart === null) return;
    const p = Math.min(1, (elapsed - fadeStart) / FADE_MS);
    if (p === 1) {
      fadeStart = null;
      return;
    }
    // Drift the outgoing frame without rendering two full scenes on every refresh.
    const scale = Math.max(canvas.width / buffer.canvas.width, canvas.height / buffer.canvas.height) * (1 + .05 * p);
    const w = buffer.canvas.width * scale, h = buffer.canvas.height * scale;
    context.globalAlpha = 1 - p * p * (3 - 2 * p);
    context.drawImage(buffer.canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    context.globalAlpha = 1;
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
    current = backdrop(index, world, tint);
    paint();
  }

  function shuffle() {
    if (!enabled) return;
    if (buffer.canvas.width !== canvas.width || buffer.canvas.height !== canvas.height) {
      buffer.canvas.width = canvas.width;
      buffer.canvas.height = canvas.height;
    }
    // Snapshot the visible composite so rapid matches never jump to a fade endpoint.
    buffer.drawImage(canvas, 0, 0);
    fadeStart = elapsed;
    current = backdrop(++index, world, tint);
  }

  function tick(now) {
    if (!running) return;
    elapsed += Math.max(0, Math.min(now - lastFrame, 100)) * (idle ? .35 : 1);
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
