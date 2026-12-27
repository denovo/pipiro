import { interpolateRgb, rgb } from 'd3';

const { PI, sin, cos } = Math;
const TAU = PI * 2;
export const worlds = {
  Sunset: '#ff816d', Aurora: '#2cded3', Nebula: '#f897ff', Supernova: '#ffbd45', Midnight: '#4da4ff',
};

// Draw in a centred 1000-unit square. The short axis crops rather than stretching circles.
function gradient(g, ...colors) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function sky(c, ...colors) {
  c.fillStyle = gradient(c.createLinearGradient(0, -500, 0, 500), ...colors);
  c.fillRect(-500, -500, 1000, 1000);
}

function glow(c, x, y, r, color) {
  c.fillStyle = gradient(c.createRadialGradient(x, y, 0, x, y, r), color, color + '00');
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function disc(c, x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

function silk(c, t, [rose, peach, blue]) {
  sky(c, '#110827', '#472073', '#160c3d');
  glow(c, -290 + 100 * sin(t), -380, 620, rose);
  c.rotate(-.42 + .08 * sin(t));
  for (let i = 0; i < 7; i++) {
    const y = -360 + i * 125 + 56 * sin(t + i * .72);
    const crest = 325 * sin(t * .76 + i * .86);
    const edge = [peach, rose, blue][i % 3];
    const ribbon = new Path2D();
    ribbon.moveTo(-720, y);
    ribbon.bezierCurveTo(-135, y + crest * 2, 115, y - crest * 2, 720, y);
    c.strokeStyle = gradient(c.createLinearGradient(-500, 0, 500, 0),
      edge + '00', '#fff0e9bb', edge + '33', '#fff0e9aa', edge + '00');
    ribbon.lineTo(720, 730);
    ribbon.lineTo(-720, 730);
    c.fillStyle = gradient(c.createLinearGradient(-400, y - 90, 340, y + 110),
      '#170e46', edge, '#5b268a', '#211144', rose, '#230e4a');
    c.fill(ribbon);
    c.lineWidth = 1.6;
    c.stroke(ribbon);
  }
}

function garden(c, t, [jade, iris, mint]) {
  sky(c, '#060f35', '#123264', '#100c38');
  glow(c, 0, 0, 570, iris);
  // Interlocking stained-glass petals with counter-rotating layers.
  for (let i = 4; i >= 0; i--) {
    const r = 650 * .7 ** (4 - i) * (1 + .07 * sin(t + i));
    const w = r * (.36 + .07 * cos(t + i));
    const petal = new Path2D();
    petal.moveTo(0, 0);
    petal.bezierCurveTo(-w, -.46 * r, -w, -.72 * r, 0, -r);
    petal.bezierCurveTo(w, -.72 * r, w, -.46 * r, 0, 0);
    const color = i % 2 ? iris : jade;
    c.save();
    c.rotate(i * .26 + t * (i % 2 ? -.12 : .1));
    c.fillStyle = gradient(c.createLinearGradient(0, 0, 0, -r),
      '#0a103a', '#182958', color + 'aa', '#121049cc', color);
    c.strokeStyle = mint + '88';
    c.lineWidth = 1.3;
    for (let j = 0; j < 12; j++) {
      c.rotate(TAU / 12);
      c.fill(petal);
      c.stroke(petal);
    }
    c.restore();
  }
  glow(c, 0, 0, 135, mint);
}

function dusk(c, t, [coral, gold, lilac]) {
  sky(c, '#150e42', lilac, coral, '#571754', '#170d36');
  const x = -158 + sin(t * .54) * 68;
  const y = -239 * Math.min(1, c.canvas.height / c.canvas.width) + 32 * cos(t * .69);
  glow(c, x, y, 390, coral);
  disc(c, x, y, 99, gradient(c.createLinearGradient(x, y - 99, x, y + 99), '#fff4cc', gold, coral));
  // Each ridge drifts at a different speed, with the nearer layers moving fastest.
  for (let i = 0; i < 7; i++) {
    const base = -65 + 72 * i;
    const offset = 85 * sin(t * (.24 + .07 * i) + i * 2);
    const ridge = new Path2D();
    ridge.moveTo(-500, 510);
    for (let u = -500; u <= 500; u += 4) {
      const a = u + offset;
      ridge.lineTo(u, base + 78 * sin(a * .006 + i) + 23 * sin(a * .016 - i) + 4 * cos(a * .04));
    }
    ridge.lineTo(500, 510);
    c.fillStyle = gradient(c.createLinearGradient(0, base - 100, 0, base + 140),
      i < 3 ? '#622452' : '#1b1345', i < 3 ? coral : lilac, '#24133e');
    c.fill(ridge);
    c.strokeStyle = gold + '66';
    c.stroke(ridge);
  }
}

function orbit(c, t, [cyan, violet, ice]) {
  sky(c, '#040921', '#142564', '#100832');
  glow(c, 240, -250, 520, violet);
  for (let i = 1; i <= 150; i++) {
    disc(c, 490 * sin(73 * i), 490 * cos(37 * i), 1 + .6 * sin(t + i), '#d7f7ff99');
  }
  c.translate(85 * sin(.6 * t), -163 + 40 * cos(.74 * t));
  c.rotate(-.45 + .16 * sin(t * .5));
  glow(c, 0, 0, 365, cyan);
  const ring = gradient(c.createLinearGradient(-420, 0, 420, 0), violet, ice, cyan, violet, ice);
  const x = 418 * cos(t), y = 109 * sin(t);
  for (const front of [false, true]) {
    if (front) {
      disc(c, 0, 0, 192, gradient(c.createLinearGradient(-100, -160, 100, 160), ice, cyan, violet));
      disc(c, 3, 5, 188, gradient(c.createRadialGradient(60, 70, 30, 30, 35, 238),
        '#070925', '#0d1342', '#292270', cyan));
    }
    c.strokeStyle = ring;
    for (const r of [275, 290, 328, 336, 364, 418, 478]) {
      c.beginPath();
      c.ellipse(0, 0, r, r * .26, 0, front ? 0 : PI, front ? PI : TAU);
      c.lineWidth = r === 328 ? 9 : 1.8;
      c.stroke();
    }
    if (front === (y >= 0)) {
      glow(c, x, y, 40, cyan);
      disc(c, x, y, 7, ice);
    }
  }
}

function prism(c, t, [pink, blue, amber]) {
  sky(c, '#31105a', '#131445');
  c.rotate(.43 + .13 * sin(t * .4));
  // Folded glass: adjacent facets share their vertices as the lattice breathes.
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const x = i * 164, y = j * 164;
      const u = x + 82 + 65 * sin(t + i * .7 + j);
      const v = y + 82 + 65 * cos(t * .76 - j * .9 + i);
      const face = (dx, dy, color) => {
        c.beginPath();
        c.moveTo(x + dx, y + dy);
        c.lineTo(u, v);
        c.lineTo(x + 164 - dy, y + dx);
        c.fillStyle = gradient(c.createLinearGradient(x + dx, y + dy, u, v), color, '#1e1157');
        c.fill();
      };
      face(0, 0, pink);
      face(164, 0, blue);
      face(164, 164, j % 2 ? amber : pink);
      face(0, 164, '#4d30a7');
    }
  }
}

const scenes = [
  [silk, '#eb4181', '#ffaf78', '#627aff'],
  [garden, '#12ccb2', '#6a4ef8', '#afffeb'],
  [dusk, '#ff7967', '#ffbc65', '#8352b2'],
  [orbit, '#34cfff', '#6246e8', '#dbfcff'],
  [prism, '#e636ae', '#1778f4', '#ffb147'],
];

function backdrop([draw, ...colors], tint, custom) {
  const palette = colors.map(color =>
    rgb(interpolateRgb(color, tint)(custom ? .48 : .16)).formatHex());
  return (context, time) => {
    const { width, height } = context.canvas;
    const scale = Math.max(width, height) / 1000;
    context.save();
    context.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    draw(context, time, palette);
    context.restore();
  };
}

// Retain the vector scenes for devices without WebGL 2.
export function canvasShow(canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  const buffer = document.createElement('canvas').getContext('2d', { alpha: false });
  if (!context || !buffer) return null;
  let frames;
  return {
    theme(color, custom) {
      frames = scenes.map(scene => backdrop(scene, color, custom));
    },
    draw(index, time, fade) {
      frames[index % frames.length](context, time);
      if (fade === 1) return;
      const scale = Math.max(canvas.width / buffer.canvas.width, canvas.height / buffer.canvas.height) * (1 + .05 * fade);
      const w = buffer.canvas.width * scale, h = buffer.canvas.height * scale;
      context.globalAlpha = 1 - fade * fade * (3 - 2 * fade);
      context.drawImage(buffer.canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      context.globalAlpha = 1;
    },
    snapshot() {
      if (buffer.canvas.width !== canvas.width || buffer.canvas.height !== canvas.height) {
        buffer.canvas.width = canvas.width;
        buffer.canvas.height = canvas.height;
      }
      buffer.drawImage(canvas, 0, 0);
    },
  };
}
