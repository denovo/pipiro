import { select, color } from 'd3';
import { COLORS, START_FACES, DIRECTIONS } from '../rules.js';
import { CAMERA, CORNERS, SIDES, diePose, dot, project } from '../scene.js';

export const identities = [COLORS.coral, COLORS.aqua];
const directions = Object.keys(DIRECTIONS);
const waves = [-4, 0, 4].map(y => `M-7 ${y}q3.5 -3 7 0t7 0`).join('');

function mark(group, seat) {
  if (!seat) group.append('circle').attr('r', 6.5);
  else group.append('path').attr('d', waves).attr('fill', 'none')
    .attr('stroke', 'currentColor').attr('stroke-width', 2.5).attr('stroke-linecap', 'round');
}

export function symbol(seat) {
  const svg = select(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    .attr('viewBox', '-10 -10 20 20').attr('width', 20).attr('height', 20)
    .attr('fill', 'currentColor').attr('aria-hidden', 'true');
  mark(svg, seat);
  return svg.node();
}

// Project each face and its symbol in the same basis as the solo board.
function draw(mesh, pose) {
  for (const [side, { normal, across, down }] of Object.entries(SIDES)) {
    const centre = pose.point(normal.map(v => v / 2));
    const vector = pose.normal(normal);
    const visible = dot(vector, CAMERA.map((v, i) => v - centre[i])) > 0;
    const face = mesh.select(`.face-${side}`).attr('display', visible ? null : 'none');
    if (!visible) continue;
    const point = (x, y) => project(pose.point(normal.map((v, i) => v / 2 + x * across[i] + y * down[i])));
    const [x, y] = point(0, 0);
    const [ax, ay] = point(.5, 0);
    const [bx, by] = point(0, .5);
    const tone = color(COLORS[START_FACES[side]].paint).darker(.5 * (1 - vector[2]));
    face.select('polygon').attr('points', CORNERS.map(([u, v]) => point(u / 2, v / 2)).join(' ')).attr('fill', tone);
    face.select('text').attr('transform', `matrix(${(ax-x)/24} ${(ay-y)/24} ${(bx-x)/24} ${(by-y)/24} ${x} ${y})`);
  }
}

function create(layer, badges, seat) {
  const group = layer.append('g').attr('data-die', seat);
  const mesh = group.append('g').attr('class', 'arena-mesh');
  for (const [side, key] of Object.entries(START_FACES)) {
    const face = mesh.append('g').attr('class', `face-${side}`);
    face.append('polygon');
    face.append('text').text(COLORS[key].mark);
  }
  const badge = badges.append('g').attr('class', 'arena-badge');
  badge.append('rect').attr('y', -12).attr('height', 24).attr('rx', 12).attr('fill', identities[seat].paint);
  mark(badge.append('g'), seat);
  badge.append('text').attr('x', 10).text('You');
  return { mesh, badge };
}

export function createDice(root, settings) {
  let dice;
  function renderDice(players, seat) {
    if (!dice) {
      const layer = select(root).select('svg[data-arena-board], svg').append('g')
        .attr('class', 'arena-dice').attr('aria-hidden', 'true');
      const badges = layer.append('g');
      dice = [create(layer, badges, 0), create(layer, badges, 1)];
      badges.raise();
    }
    const overlap = players[0].x === players[1].x && players[0].y === players[1].y;
    for (const player of players) {
      const die = dice[player.seat];
      const from = die.player;
      const local = player.seat === seat;
      const changed = !from || from.moves !== player.moves || die.overlap !== overlap;
      if (!changed && die.player.faces.top === player.faces.top) continue;
      const direction = from && player.moves === from.moves + 1 && directions.find(dir =>
        from.x + DIRECTIONS[dir].x === player.x && from.y + DIRECTIONS[dir].y === player.y);
      die.roll = direction && settings().motion && !document.hidden && !overlap
        ? { from, direction, start: performance.now() } : null;
      die.overlap = overlap;
      die.player = player;
      die.badge.select('rect').attr('x', local ? -30 : -13).attr('width', local ? 60 : 26)
        .attr('stroke', local ? 'white' : '#241833');
      die.badge.select('g').attr('transform', `translate(${local ? -16 : 0},0)`);
      die.badge.select('text').attr('display', local ? null : 'none');
      drawDie(die, 0);
    }
  }

  function drawDie({ mesh, badge, roll, player, overlap }, t) {
    const pose = roll ? diePose(roll.from, roll.direction, t) : diePose(player);
    const [x, y] = project(pose.point([0, 0, 0]));
    const offset = overlap ? (player.seat ? 19 : -19) : 0;
    const scale = overlap ? .51 : .79;
    mesh.attr('transform', `translate(${x + offset},${y - 2}) scale(${scale}) translate(${-x},${-y})`);
    const bx = Math.max(32, Math.min(528, x + offset * 1.28));
    badge.attr('transform', `translate(${bx},${y - (overlap ? 33 : 44)})`);
    draw(mesh, pose);
  }

  function frame(time) {
    for (const die of dice ?? []) {
      if (!die.roll) continue;
      const t = Math.max(0, (time - die.roll.start) / 150);
      if (t >= 1 || !settings().motion) die.roll = null;
      drawDie(die, t);
    }
  }
  function snap() {
    for (const die of dice ?? []) {
      die.roll = null;
      drawDie(die, 1);
    }
  }
  return { renderDice, frame, snap };
}
