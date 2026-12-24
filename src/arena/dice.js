import { select, color } from 'd3';
import { COLORS, START_FACES, DIRECTIONS } from '../rules.js';
import { CAMERA, CORNERS, SIDES, diePose, dot, project } from '../scene.js';

export const identities = [COLORS.coral, COLORS.aqua];
const directions = Object.keys(DIRECTIONS);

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

function create(layer, seat) {
  const group = layer.append('g').attr('data-die', seat);
  const mesh = group.append('g').attr('class', 'arena-mesh');
  for (const [side, key] of Object.entries(START_FACES)) {
    const face = mesh.append('g').attr('class', `face-${side}`);
    face.append('polygon');
    face.append('text').text(COLORS[key].mark);
  }
  const badge = group.append('g').attr('class', 'arena-badge');
  badge.append('rect').attr('y', -11).attr('height', 22).attr('rx', 11).attr('fill', identities[seat].paint);
  badge.append('text');
  return { mesh, badge };
}

export function createDice(root, settings) {
  let dice;
  function renderDice(players, seat) {
    if (!dice) {
      const layer = select(root).select('svg[data-arena-board], svg').append('g')
        .attr('class', 'arena-dice').attr('aria-hidden', 'true');
      dice = [create(layer, 0), create(layer, 1)];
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
      die.badge.select('rect').attr('x', local ? -27 : -12).attr('width', local ? 54 : 24)
        .attr('stroke', local ? 'white' : '#241833');
      die.badge.select('text').text(identities[player.seat].mark + (local ? ' You' : ''));
      drawDie(die, 0);
    }
  }

  function drawDie({ mesh, badge, roll, player, overlap }, t) {
    const pose = roll ? diePose(roll.from, roll.direction, t) : diePose(player);
    const [x, y] = project(pose.point([0, 0, 0]));
    const offset = overlap ? (player.seat ? 19 : -19) : 0;
    const scale = overlap ? .51 : .79;
    mesh.attr('transform', `translate(${x + offset},${y - 2}) scale(${scale}) translate(${-x},${-y})`);
    badge.attr('transform', `translate(${x + offset * 1.2},${y - (overlap ? 31 : 41)})`);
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
  return { renderDice, frame };
}
