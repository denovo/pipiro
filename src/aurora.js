import { interpolateRgbBasis, rgb } from 'd3';

const ACTIVE_MS = 1000 / 20;
const REST_MS = 1000 / 6;
const IDLE_MS = 45000;
const STRIDE = 4;
const FADE_MS = 3000;
const { sin, cos, sqrt, abs, atan2 } = Math;

// Each field maps the same texture coordinates to a position on the world's colour ramp.
function swirl(x, y, t) {
  const u = x + .16 * sin(6 * y + t) + .09 * sin(6 * x - 3 * y - t);
  const v = y + .16 * cos(5 * u + t * .68);
  const dx = u - .38 * cos(t * .67), dy = v - .34 * sin(t * .83);
  return 1.14 * sqrt(dx * dx + dy * dy) + .28 * sin(4 * v - t)
    + .2 * cos(5 * u + 3 * v + t * .43) + .17 * t;
}

function kaleidoscope(x, y, t) {
  const radius = sqrt(x * x + y * y);
  const petals = cos(8 * atan2(y, x) + t);
  return radius * (2.8 + .85 * petals) + .15 * sin(18 * radius - t) - .22 * t;
}

function mosaic(x, y, t) {
  const u = (x + y) * 2.6, v = (x - y) * 2.6;
  const a = abs(u - Math.round(u)), b = abs(v - Math.round(v));
  return 1.45 * Math.max(a, b) + .2 * cos(Math.PI * u + t) * cos(Math.PI * v) + .14 * t;
}

function horizon(x, y, t) {
  const ridge = y + .055 * sin(6 * x + t) + .025 * cos(11 * x - t);
  // Broad sky bands above the ridge, tighter reflected stripes below it.
  return (ridge < 0 ? -2 * ridge : 3 * Math.log1p(3 * ridge)) + .18 * t;
}

const patterns = [swirl, kaleidoscope, mosaic, horizon];
const palettes = {
  Sunset: ['#281542', '#913a87', '#ff816d', '#ffc07d', '#8a356d', '#251441', '#443786', '#d7497d', '#281542'],
  Aurora: ['#26154f', '#48208d', '#df4eac', '#ff9988', '#9c387f', '#29145f', '#332885', '#4179e6', '#2cded3', '#106487', '#241354', '#26154f'],
  Nebula: ['#211239', '#844cc9', '#f897ff', '#404ac8', '#1a1250', '#9f2f99', '#211239'],
  Supernova: ['#331035', '#d83764', '#ffdc69', '#ff5f1f', '#6b205f', '#7159fa', '#331035'],
  Midnight: ['#090d2b', '#203787', '#4da4ff', '#352477', '#14183e', '#33abbb', '#090d2b'],
};

// A small texture, scaled up by the browser, keeps the flowing bands soft on high-DPI phones.
export function createAurora(arena) {
  const canvas = document.createElement('canvas');
  canvas.className = 'aurora';
  canvas.setAttribute('aria-hidden', 'true');
  const width = canvas.width = matchMedia('(max-width: 600px)').matches ? 160 : 208;
  const height = canvas.height = width * 3 / 4;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return { motion() {}, theme() {}, shuffle() {} };
  arena.prepend(canvas);

  // Both the colour and the glint repeat once per wave. Pack them once in canvas byte order.
  const colors = new Uint8ClampedArray(512 * 4);
  let currentTheme;
  function theme(name, accent) {
    const key = name + accent;
    if (currentTheme === key) return;
    currentTheme = key;
    const stops = [...palettes[name]];
    if (accent) {
      stops[2] = accent;
      stops[stops.length - 3] = accent;
    }
    const ramp = interpolateRgbBasis(stops);
    for (let i = 0; i < 512; i++) {
      const { r, g, b } = rgb(ramp(i / 511));
      const glint = 28 * ((1 + Math.cos(i / 512 * 8 * Math.PI)) / 2) ** 9;
      colors.set([r + glint, g + glint, b + glint, 255], i * 4);
    }
    paint(elapsed / 5600);
  }
  const palette = new Uint32Array(colors.buffer);
  const image = context.createImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  const columns = width / STRIDE + 1;
  const waves = new Float32Array(columns * (height / STRIDE + 1));
  let elapsed = 0;
  let lastFrame;
  let frameId, timer, idleTimer;
  let enabled = false;
  let visible = true;
  let idle = false;
  let running = false;
  let pattern = 0;
  const previous = new Uint8ClampedArray(image.data.length);
  let fadeStart = null;

  function shuffle() {
    if (!enabled) return;
    // Capture the actual composite, including any unfinished fade from a rapid match.
    previous.set(image.data);
    fadeStart = elapsed;
    pattern = (pattern + 1) % patterns.length;
  }

  function paint(t) {
    const field = patterns[pattern];
    let offset = 0;
    // Sample the smooth phase, not the colours, so fine highlights survive interpolation.
    for (let row = 0; row <= height; row += STRIDE) {
      const y = (row - height / 2) / height;
      for (let col = 0; col <= width; col += STRIDE) {
        const x = (col - width / 2) / height;
        waves[offset++] = 512 * field(x, y, t);
      }
    }
    offset = 0;
    for (let row = 0; row < height; row++) {
      const fraction = row % STRIDE / STRIDE;
      const start = Math.floor(row / STRIDE) * columns;
      let left = waves[start] + fraction * (waves[start + columns] - waves[start]);
      for (let i = start + 1; i < start + columns; i++) {
        const right = waves[i] + fraction * (waves[i + columns] - waves[i]);
        const delta = (right - left) / STRIDE;
        for (let j = 0; j < STRIDE; j++) {
          pixels[offset++] = palette[Math.floor(left + j * delta) & 511];
        }
        left = right;
      }
    }
    if (fadeStart !== null) {
      const p = Math.min(1, (elapsed - fadeStart) / FADE_MS);
      const mix = p * p * (3 - 2 * p);
      const data = image.data;
      for (let i = 0; i < data.length; i++) {
        data[i] = previous[i] + (data[i] - previous[i]) * mix;
      }
      if (p === 1) fadeStart = null;
    }
    context.putImageData(image, 0, 0);
  }

  function tick(now) {
    if (!running) return;
    elapsed += Math.max(0, Math.min(now - lastFrame, 250)) * (idle ? .35 : 1);
    lastFrame = now;
    paint(elapsed / 5600);
    timer = setTimeout(() => { frameId = requestAnimationFrame(tick); }, (idle ? REST_MS : ACTIVE_MS) - 5);
  }

  function sync(restart = false) {
    const shouldRun = enabled && visible && !document.hidden &&
      !document.querySelector('dialog[open], #board-overlay:not([hidden])');
    if (running === shouldRun && !restart) return;
    running = shouldRun;
    cancelAnimationFrame(frameId);
    clearTimeout(timer);
    document.documentElement.classList.toggle('ambient-running', running);
    if (running) {
      lastFrame = performance.now();
      frameId = requestAnimationFrame(tick);
    }
  }

  function wake() {
    if (idle) {
      idle = false;
      sync(true);
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { idle = true; }, IDLE_MS);
  }

  theme('Sunset');
  function resume() {
    const rect = arena.getBoundingClientRect();
    visible = rect.bottom > 0 && rect.top < window.innerHeight;
    if (visible && !document.hidden) wake();
    sync(true);
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pageshow', resume);
  canvas.addEventListener('contextrestored', () => {
    paint(elapsed / 5600);
    resume();
  });
  document.addEventListener('pointerdown', wake, { passive: true });
  document.addEventListener('keydown', wake);
  const observer = new MutationObserver(() => sync());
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
