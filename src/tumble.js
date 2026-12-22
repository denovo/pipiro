import { polygonHull, select } from 'd3';
import { SIDES } from './scene.js';

// Each face is a unit square centred on its own local origin.
const faces = {
  top: ['#c2a2ff', 'M-.22-.22H.22V.22H-.22Z'],
  down: ['#6fe9dc', 'M-.26-.17q.13-.1.26 0t.26 0M-.26 0q.13-.1.26 0t.26 0M-.26.17q.13-.1.26 0t.26 0'],
  right: ['#ff887e', 'M-.25 0a.25.23 0 1 0 .5 0a.25.23 0 1 0-.5 0'],
  bottom: ['#9ce78e', 'M0-.34Q.05-.05.34 0Q.05.05 0 .34Q-.05.05-.34 0Q-.05-.05 0-.34'],
  up: ['#96b4ff', 'M0-.3L.3.24H-.3Z'],
  left: ['#ffd465', 'M0-.34L.1-.1.32 0 .1.1 0 .34-.1.1-.32 0-.1-.1Z'],
};

// Times in seconds. Collisions dissipate vertical, horizontal and angular speed.
const contacts = [
  { time: 0, x: 380, angle: -6.45 },
  { time: .36, x: 223, angle: -3.28 },
  { time: .76, x: 111, angle: -.7 },
  { time: .98, x: 85, angle: -.08 },
  { time: 1.08, x: 81, angle: 0 },
].map(point => {
  // Only the contacts constrain the centre. Between impacts it flies freely,
  // even as a different rotating corner becomes the lowest point.
  const project = projection(point.angle);
  const bottom = [SIDES.right, SIDES.down, SIDES.top].reduce((sum, side) => {
    const [x, y] = project(side.normal);
    const roll = -10 * Math.PI / 180;
    return sum + Math.abs(y * Math.cos(roll) + x * Math.sin(roll)) / 2;
  }, 0);
  return { ...point, y: 162 - bottom };
});

function flight(time) {
  const end = contacts.findIndex((point, i) => i && time < point.time);
  if (end < 0) return { ...contacts.at(-1), height: 0 };
  const a = contacts[end - 1], b = contacts[end];
  const t = (time - a.time) / (b.time - a.time);
  // Constant gravity, starting at the apex of the first drop.
  const lift = end === 1 ? time + b.time : time - a.time;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + (b.angle - a.angle) * t,
    height: 1900 * lift * (b.time - time),
  };
}

function projection(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const tilt = Math.sin(angle * .7) * .52;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  return ([x, y, z]) => {
    // Rotate in depth around two axes, then project into the logo's isometric view.
    const u = x * ct + z * st, w = z * ct - x * st;
    const v = y * c - w * s;
    return [56 * (u - v), 30 * (u + v) - 64 * (y * s + w * c)];
  };
}

export function tumble(element) {
  const clock = element.getAnimations()[0];
  if (!clock) return;
  const svg = select(element);
  const shadow = svg.append('ellipse').attr('cy', 183).attr('ry', 8).attr('fill', '#100921');
  const cube = svg.append('g').attr('stroke-linejoin', 'round');
  const rim = cube.append('polygon').attr('stroke', '#c2a2ff').attr('stroke-width', 30)
    .attr('transform', 'translate(-1.4 8)');
  const outline = cube.append('polygon').attr('stroke', '#241634').attr('stroke-width', 22);
  const panels = Object.entries(faces).map(([name, [fill, mark]]) => {
    const group = cube.append('g');
    group.append('rect').attr('x', -.5).attr('y', -.5).attr('width', 1).attr('height', 1)
      .attr('fill', fill).attr('stroke', '#241634').attr('stroke-width', .11);
    const symbol = group.append('path').attr('d', mark).attr('fill', '#241634');
    if (name === 'down') symbol.attr('fill', 'none').attr('stroke', '#241634')
      .attr('stroke-width', .085).attr('stroke-linecap', 'round');
    return { group, ...SIDES[name] };
  });

  function draw() {
    if (!element.isConnected || clock.playState === 'finished' || clock.playState === 'idle') return;
    const { x, y, height, angle } = flight(clock.currentTime / 1000);
    const project = projection(angle);
    const corners = [];
    for (const { group, normal, across, down } of panels) {
      const [a, b] = project(across), [c, d] = project(down);
      const visible = a * d > b * c;
      group.attr('display', visible ? null : 'none');
      if (!visible) continue;
      const [u, v] = project(normal);
      group.attr('transform', `matrix(${a} ${b} ${c} ${d} ${u / 2} ${v / 2})`);
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        corners.push([(u + i * a + j * c) / 2, (v + i * b + j * d) / 2]);
      }
    }
    const hull = polygonHull(corners);
    const points = hull.join(' ');
    rim.attr('points', points);
    outline.attr('points', points);
    cube.attr('transform', `translate(${x} ${y - height}) rotate(-10)`);
    shadow.attr('cx', x).attr('rx', 54 + height * .08).attr('opacity', .48 / (1 + height / 40));
    requestAnimationFrame(draw);
  }
  draw();
}
