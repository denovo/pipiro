import { color, interpolateRgb, polygonHull, select, timer } from 'd3';
import { COLORS, DIRECTIONS, RECIPES, SIZE, START_FACES } from './rules.js';
import { CAMERA, CORNERS, SIDES, diePose, dot, flipPose, onBoard, project, spinPose } from './scene.js';
import { SPECIALS } from './solo.js';
import { createHintLayer } from './zen/layer.js';

const ROLL_MS = 235;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const skipRoll = () => reducedMotion.matches && document.documentElement.dataset.ambientMotion !== 'on';
const faceColors = Object.fromEntries(Object.entries(COLORS).map(([name, { paint }]) => [name, color(paint)]));
const cubeCorners = [-.5, .5].flatMap((z) => CORNERS.map(([x, y]) => [x / 2, y / 2, z]));
const keyLight = [-.38, -.57, .73];
const frost = color('#bcffff');

export const blendPaint = RECIPES.map(({ face, tile, tileRatio }) =>
  interpolateRgb.gamma(2.2)(COLORS[face].paint, COLORS[tile].paint)(tileRatio));

const cycle = (count, point) => Array.from({ length: count }, (_, index) => point(index * 2 * Math.PI / count, index));
const disc = (radius, x = 0, y = 0) => cycle(14, (angle) => [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]);
const marks = {
  coral: [disc(.20)],
  aqua: [-.12, 0, .12].map((y) => {
    const wave = Array.from({ length: 11 }, (_, i) => [-.22 + i * .044, y + .047 * Math.sin(i * Math.PI / 5)]);
    return [...wave, ...wave.map(([x, py]) => [x, py + .049]).reverse()];
  }),
  gold: [cycle(8, (angle, i) => {
    const radius = i % 2 ? .086 : .26;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  })],
  iris: [[[0, -.25], [.236, .16], [-.236, .16]]],
  orchid: [[[0, -.25], [.24, 0], [0, .25], [-.24, 0]]],
  leaf: [disc(.092), ...cycle(5, (angle) => disc(.104, .14 * Math.cos(angle), .14 * Math.sin(angle)))],
  check: [[[-.25, .005], [-.18, -.061], [-.055, .064], [.17, -.202], [.249, -.141], [-.051, .22]]],
  blend: [[[0, -.25], [.073, -.073], [.25, 0], [.073, .073], [0, .25], [-.073, .073], [-.25, 0], [-.073, -.073]]],
};
const facePoint = (side, u, v) => side.normal.map((value, axis) => value / 2 + u * side.across[axis] + v * side.down[axis]);
const path = (points) => `M${points.map((point) => point.map((value) => value.toFixed(2)).join(',')).join('L')}Z`;
const markPath = (name, place) => marks[name]?.map((outline) => path(outline.map(([x, y]) => place(x, y)))).join('') ?? '';

function groundMark({ x, y }, name) {
  return markPath(name, (u, v) => project(onBoard(x + u, y + v, .009)));
}

function groundSquare(x, y, size, round, z = 0) {
  const p = (u, v) => project(onBoard(x + u, y + v, z));
  const r = size / 2;
  const s = r - round;
  return `M${p(-s, -r)} L${p(s, -r)} Q${p(r, -r)} ${p(r, -s)} L${p(r, s)} Q${p(r, r)} ${p(s, r)}
    L${p(-s, r)} Q${p(-r, r)} ${p(-r, s)} L${p(-r, -s)} Q${p(-r, -r)} ${p(-s, -r)}Z`;
}

function stripes({ x, y }) {
  const half = .29;
  return [-.42, -.28, -.14, 0, .14, .28, .42].map((offset) => {
    const start = Math.max(-half, offset - half);
    const end = Math.min(half, offset + half);
    return `M${project(onBoard(x + start, y + offset - start))} L${project(onBoard(x + end, y + offset - end))}`;
  }).join(' ');
}

function drawPlinth(svg) {
  const low = -.72;
  const high = SIZE - 1 - low;
  const corners = [[low, low], [high, low], [high, high], [low, high]];
  const top = corners.map(([x, y]) => project(onBoard(x, y)));
  const base = corners.map(([x, y]) => project(onBoard(x, y, -.27)));
  svg.append('path').attr('class', 'plinth-shadow').attr('d', path(base));
  svg.append('path').attr('class', 'plinth-east').attr('d', path([top[1], top[2], base[2], base[1]]));
  svg.append('path').attr('class', 'plinth-front').attr('d', path([top[2], top[3], base[3], base[2]]));
  svg.append('path').attr('class', 'plinth-top').attr('d', path(top));
  return path(top);
}

function glassGradient(defs, id, x2, y2, stops) {
  defs.append('linearGradient').attr('id', id)
    .attr('x1', '0%').attr('y1', '0%').attr('x2', x2).attr('y2', y2)
    .selectAll('stop').data(stops).join('stop')
    .attr('offset', ([offset]) => offset)
    .attr('stop-color', ([, paint]) => paint)
    .attr('stop-opacity', ([, , opacity]) => opacity ?? 1);
}

function addMaterials(svg) {
  const defs = svg.append('defs');
  glassGradient(defs, 'plinth-glass', '92%', '100%', [
    [0, '#2c1b45'], [.34, '#12112b'], [.61, '#191f39'], [.83, '#15142c'], [1, '#231839'],
  ]);
  glassGradient(defs, 'chrome-edge', '100%', '100%', [
    [0, '#d5aaff'], [.2, '#fbe4fd'], [.38, '#9ca5e8'], [.55, '#8ce4da'], [.69, '#f0d9ff'],
    [.81, '#a38abf'], [1, '#f9b8cd'],
  ]);
  glassGradient(defs, 'chrome-side', '25%', '100%', [
    [0, '#4b3863'], [.38, '#a495c1'], [.48, '#6b5d8d'], [.69, '#29223d'], [.86, '#585579'], [1, '#8d75a8'],
  ]);
  glassGradient(defs, 'grid-glass', '75%', '100%', [
    [0, '#f0e5ff', .21], [.44, '#7882ac', .08], [1, '#120e22', .39],
  ]);
  glassGradient(defs, 'tile-glaze', '82%', '100%', [
    [0, '#fff1fd', .46], [.43, '#e5f8ff', .15], [.49, '#fff', 0], [1, '#4c4aa0', .27],
  ]);
  glassGradient(defs, 'prism', '100%', '60%', [
    [0, '#ff99c3'], [.32, '#ffe68a'], [.65, '#83ffe5'], [1, '#b69eff'],
  ]);
  glassGradient(defs, 'die-sheen', '95%', '100%', [
    [0, '#f9edff', .72], [.3, '#edeeff', .23], [.45, '#fff7ff', .48], [.52, '#fff', 0],
    [.82, '#463b8a', .3], [1, '#a4eff2', .47],
  ]);
  const topPath = drawPlinth(svg);
  defs.append('clipPath').attr('id', 'board-surface').append('path').attr('d', topPath);
}

export function createBoard(element, { demo = false } = {}) {
  const svg = select(element);
  if (!demo) addMaterials(svg);
  const grid = svg.append('g').attr('aria-hidden', 'true');
  const link = svg.append('path').attr('class', 'tile-link');
  // Keep moving geometry on its own surface so WebKit can reuse the painted grid.
  const stage = demo ? svg : select(element.parentNode).insert('svg', '#board-overlay')
    .attr('class', 'roll-layer').attr('viewBox', svg.attr('viewBox')).attr('aria-hidden', 'true');
  const effects = stage.append('g').attr('class', 'effects').attr('aria-hidden', 'true')
    .attr('clip-path', 'url(#board-surface)');
  const tileState = [];
  let cells;
  let lastBoard;
  const local = createDie(false);
  const drawHints = demo ? undefined : createHintLayer(local.layer, groundSquare, markPath);
  let ghost;
  let lastOpponent;
  let sparkle;

  function createDie(rival) {
    const layer = stage.append('g').attr('class', 'cube-layer').classed('ghost', rival).attr('aria-hidden', 'true');
    const shadow = layer.append('path').attr('class', 'die-shadow').attr('clip-path', 'url(#board-surface)');
    const mesh = layer.append('g');
    const faces = Object.entries(SIDES).map(([side, geometry]) => {
      const name = START_FACES[side];
      const group = mesh.append('g').attr('data-face', name).attr('display', 'none');
      const edge = group.append('path').attr('class', 'die-edge');
      const face = group.append('path').attr('class', 'die-face');
      const sheen = group.append('path').attr('class', 'die-sheen');
      const mark = group.append('path').attr('class', 'die-mark');
      return { name, geometry, group, edge, face, sheen, mark, visible: false };
    });
    return { layer, shadow, faces, rival, animation: null };
  }

  function drawCube({ faces, shadow, rival }, pose) {
    const cast = polygonHull(cubeCorners.map((corner) => {
      const [x, y, z] = pose.point(corner);
      return project([x + z * .36, y + z * .52, 0]);
    }));
    shadow.attr('d', cast ? path(cast) : null);

    for (const part of faces) {
      const { name, geometry } = part;
      const normal = pose.normal(geometry.normal);
      const faceCenter = pose.point(facePoint(geometry, 0, 0));
      const towardCamera = CAMERA.map((component, index) => component - faceCenter[index]);
      const visible = dot(normal, towardCamera) > 0;
      if (part.visible !== visible) {
        part.visible = visible;
        part.group.attr('display', visible ? null : 'none');
      }
      if (!visible) continue;
      const paint = rival ? frost : faceColors[name];
      const light = dot(normal, keyLight);
      const shade = Math.max(0, rival ? .72 - .96 * light : .32 - .4 * light);
      const place = (u, v) => project(pose.point(facePoint(geometry, u, v)));
      const outline = path(CORNERS.map(([u, v]) => place(u * .5, v * .5)));
      const inset = path(CORNERS.map(([u, v]) => place(u * .449, v * .449)));
      part.edge.attr('d', outline).attr('fill', paint.darker(shade + .52).formatHex());
      part.face.attr('d', inset).attr('fill', paint.darker(shade).formatHex());
      part.sheen.attr('d', inset).attr('opacity', .58 + .24 * Math.max(0, light));
      part.mark.attr('d', markPath(name, place));
    }
  }

  function updateGhost(opponent) {
    if (!opponent) {
      ghost?.animation?.stop();
      ghost?.layer.remove();
      ghost = lastOpponent = null;
      return;
    }
    const from = lastOpponent;
    if (from?.moves === opponent.moves && from.x === opponent.x && from.y === opponent.y) return;
    if (!ghost) {
      ghost = createDie(true);
      local.layer.raise();
    }
    lastOpponent = opponent;
    // Only animate consecutive server positions. A missed update or rematch snaps to the live pose.
    const direction = from && opponent.moves === from.moves + 1 && Object.keys(DIRECTIONS).find((key) =>
      from.x + DIRECTIONS[key].x === opponent.x && from.y + DIRECTIONS[key].y === opponent.y);
    if (direction && !skipRoll() && !document.hidden) {
      animateDie(ghost, from, opponent, direction);
    } else {
      placeDie(ghost, opponent);
    }
  }

  function bindTiles(board) {
    return grid.selectAll('g').data(board, ({ id }) => id).join((enter) => {
      const cell = enter.append('g').attr('data-cell', ({ id }) => id);
      cell.append('path').attr('class', 'board-cell').attr('d', ({ x, y }) => groundSquare(x, y, .94, .065));
      const surface = ({ x, y }) => groundSquare(x, y, .68, .085);
      cell.append('path').attr('class', 'tile-surface').attr('d', surface);
      cell.append('path').attr('class', 'tile-glaze').attr('d', surface);
      cell.append('path').attr('class', 'tile-stripe').attr('d', stripes);
      cell.append('path').attr('class', 'tile-mark');
      cell.append('text').attr('class', 'special-mark');
      return cell;
    });
  }

  function drawTiles(board, player, opponent, playable, rewards) {
    if (lastBoard !== board) {
      lastBoard = board;
      cells = bindTiles(board);
      const pair = board.filter(t => t.special === 'link');
      link.attr('d', pair.length === 2 ? `M${pair.map(t => project(onBoard(t.x + .32, t.y - .32))).join('L')}` : null);
    }
    cells.each(function (tile) {
      const current = tile.x === player.x && tile.y === player.y;
      const nearby = playable && Math.abs(tile.x - player.x) + Math.abs(tile.y - player.y) === 1;
      const mixed = player.mixes.includes(tile.id);
      const matched = player.matches.includes(tile.id);
      const reward = nearby ? rewards.get(tile.id) : null;
      const highlight = reward?.combo ? 'combo' : reward?.kind ?? null;
      const prev = tileState[tile.id];
      const changed = !prev || prev.tile !== tile || prev.mixed !== mixed || prev.matched !== matched;
      if (!changed && prev.current === current && prev.nearby === nearby && prev.highlight === highlight) return;
      tileState[tile.id] = { tile, current, nearby, mixed, matched, highlight };
      const cell = select(this);
      const base = cell.select('.board-cell').classed('current', current).classed('neighbour', nearby)
        .attr('data-reward', highlight);
      if (!changed) return;
      if (tile.kind && prev && !prev.tile.kind && document.documentElement.dataset.ambientMotion === 'on') {
        this.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 380 });
      }
      base.classed('coloured', Boolean(tile.kind) && !matched);
      const recipe = mixed ? RECIPES.findIndex((entry) => entry.tile === tile.color) : -1;
      const mark = matched ? 'check' : mixed ? 'blend' : tile.color;
      const wildcard = tile.special === 'prism' || tile.special === 'vortex';
      cell.select('.tile-surface').attr('fill', wildcard ? 'url(#prism)' : mixed ? blendPaint[recipe] : COLORS[tile.color]?.paint ?? 'none')
        .attr('display', !tile.kind || matched ? 'none' : null);
      cell.select('.tile-glaze').attr('display', !tile.kind || matched ? 'none' : null);
      cell.select('.tile-stripe').attr('display', tile.kind === 'mix' && !mixed ? null : 'none');
      cell.select('.tile-mark').classed('collected-mark', matched).attr('d', wildcard ? '' : groundMark(tile, mark));
      const [cx, cy] = project(onBoard(tile.x + (wildcard ? 0 : .32), tile.y - (wildcard ? 0 : .32)));
      cell.select('.special-mark').attr('x', cx).attr('y', cy).classed('wild', wildcard)
        .text(SPECIALS[tile.special]?.symbol ?? '');
    });
    updateGhost(opponent);
  }

  function placeDie(die, player) {
    die.animation?.stop();
    die.animation = null;
    drawCube(die, diePose(player));
  }

  function animateDie(die, from, to, direction, landed) {
    die.animation?.stop();
    const still = skipRoll();
    const flipping = direction === 'flip';
    const duration = still ? 110 : demo ? 740 : flipping ? 460 : ROLL_MS;
    const spin = !still && to.event?.kind === 'spin' ? 260 : 0;
    if (still || die.animation) drawCube(die, diePose(still ? to : from));
    die.animation = timer((elapsed) => {
      if (elapsed >= duration + spin) {
        placeDie(die, to);
        landed?.();
        return;
      }
      if (elapsed >= duration) {
        drawCube(die, spinPose(to, (elapsed - duration) / spin));
      } else if (!still) {
        const time = elapsed / duration;
        const angle = demo ? time * time * (3 - 2 * time) : .86 * time + .14 * time ** 2;
        drawCube(die, flipping ? flipPose(from, time) : diePose(from, direction, angle));
      }
    });
  }

  function clearReward() {
    sparkle?.stop();
    sparkle = null;
    effects.selectAll('*').remove();
  }

  function showReward(tile, event, flipped = false) {
    clearReward();
    const recipe = RECIPES[event.recipe];
    const paint = recipe ? blendPaint[event.recipe] : COLORS[event.color].paint;
    const rings = [{ paint: color(paint).brighter(.58).formatHex(), delay: 0 }];
    if (recipe) rings.push({ paint: event.combo ? '#ffe3ab' : COLORS[recipe.face].paint, delay: 170 });
    const wash = effects.append('path').attr('class', 'reward-wash').attr('fill', paint);
    const ripples = effects.selectAll('.reward-ring').data(rings).join('path')
      .attr('class', 'reward-ring').attr('stroke', ({ paint }) => paint).style('color', ({ paint }) => paint);
    if (flipped) {
      const [x, y] = project(onBoard(tile.x, tile.y, .35));
      const paints = Object.values(COLORS);
      for (let i = 0; i < 18; i++) {
        const a = i * Math.PI / 9;
        const radius = 46 + (i % 4) * 9;
        const dx = radius * Math.cos(a), dy = radius * Math.sin(a) * .65;
        const dot = effects.append('circle').attr('cx', x).attr('cy', y)
          .attr('r', 2 + i % 3).attr('fill', paints[i % paints.length].paint);
        dot.node().animate([
          { transform: 'translate(0,0)', opacity: 1 },
          { transform: `translate(${dx * .7}px,${dy * .7 - 28}px)`, opacity: 1 },
          { transform: `translate(${dx}px,${dy}px)`, opacity: 0 },
        ], { duration: 470 + (i % 4) * 60, easing: 'ease-out', fill: 'forwards' });
      }
    }
    sparkle = timer((elapsed) => {
      const progress = Math.min(elapsed / 1080, 1);
      wash.attr('d', groundSquare(tile.x, tile.y, 1.05 + progress * .56, .14))
        .attr('opacity', Math.sin(progress * Math.PI) * .26);
      ripples.each(function ({ delay }) {
        const phase = Math.max(0, Math.min((elapsed - delay) / 900, 1));
        const ease = 1 - (1 - phase) ** 2;
        select(this).attr('d', groundSquare(tile.x, tile.y, 1 + ease * 1.12, .12))
          .attr('opacity', Math.sin(phase * Math.PI) * .82);
      });
      if (progress === 1) clearReward();
    });
  }

  return {
    drawTiles, showReward, clearReward, drawHints,
    hitsCube(x, y) {
      const matrix = local.layer.node().getScreenCTM();
      if (!matrix) return false;
      const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
      return local.faces.some(face => face.visible && face.edge.node().isPointInFill(point));
    },
    placeCube: (player) => placeDie(local, player),
    animateRoll: (from, to, direction, landed) => animateDie(local, from, to, direction, landed),
  };
}
