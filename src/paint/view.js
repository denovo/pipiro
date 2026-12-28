import { select } from 'd3';
import { SIZE, DIRECTIONS } from '../arena/contract.js';
import { identities } from '../arena/dice.js';
import { onBoard, project } from '../scene.js';
import './paint.css';

const cells = Array.from({ length: SIZE * SIZE }, (_, id) => ({
  id, x: id % SIZE, y: Math.floor(id / SIZE),
}));
const point = (x, y, z = 0) => project(onBoard(x, y, z));
function plane({ x, y }) {
  const [cx, cy] = point(x, y);
  const [ax, ay] = point(x + .5, y);
  const [bx, by] = point(x, y + .5);
  return `matrix(${(ax-cx)/25} ${(ay-cy)/25} ${(bx-cx)/25} ${(by-cy)/25} ${cx} ${cy})`;
}

function board(root) {
  const svg = select(root).append('svg').attr('viewBox', '0 -18 560 456')
    .attr('data-arena-board', '').attr('role', 'img');
  const defs = svg.append('defs');
  for (const [id, stops] of [
    ['rim', ['#ffad99', '#dbc4ff', '#83f4ff']],
    ['base', ['#4c2b66', '#7c719b', '#272342', '#6d6b9b']],
    ['tile', ['#4d4774', '#373153', '#2c2948']],
    ['shine', ['#ffffff65', '#ffffff05', '#35186430']],
  ]) {
    defs.append('linearGradient').attr('id', `paint-${id}`).attr('x2', '75%').attr('y2', '100%')
      .selectAll('stop').data(stops).join('stop')
      .attr('offset', (_, i) => i / (stops.length - 1)).attr('stop-color', d => d);
  }
  const edge = [[-.67, -.67], [6.67, -.67], [6.67, 6.67], [-.67, 6.67]];
  for (const z of [-.27, 0]) {
    svg.append('polygon').attr('points', edge.map(([x, y]) => point(x, y, z)).join(' '))
      .attr('stroke-linejoin', 'round').attr('stroke-width', z ? 6 : 4)
      .attr('stroke', z ? '#19152f' : 'url(#paint-rim)').attr('fill', z ? 'url(#paint-base)' : '#18152d');
  }
  const tiles = svg.append('g').selectAll('g').data(cells, d => d.id).join('g')
    .attr('data-cell', d => d.id).attr('transform', plane);
  const square = group => group.append('rect').attr('x', -23).attr('y', -23).attr('width', 46).attr('height', 46).attr('rx', 5);
  square(tiles).attr('fill', 'url(#paint-tile)').attr('stroke', '#776594');
  tiles.append('circle').attr('r', 1.8).attr('fill', '#9586b6');
  const ink = tiles.append('g').attr('class', 'paint-ink');
  square(ink);
  square(ink).attr('fill', 'url(#paint-shine)');
  ink.append('path').attr('class', 'paint-texture');
  tiles.append('text').attr('class', 'paint-hint');
  return { svg, tiles, wells: svg.append('g') };
}

function drawWells(layer, wells, now, motion) {
  const visible = wells.filter(w => w.phase === 'warning' || w.phase === 'active');
  const icons = layer.selectAll('.paint-well').data(visible, w => `${w.cell}:${w.phase}`).join(enter => {
    const icon = enter.append('g').attr('class', 'paint-well')
      .attr('transform', w => plane(cells[w.cell])).attr('data-phase', w => w.phase);
    icon.append('circle').attr('r', 20).attr('fill', '#211539').attr('stroke', '#fff');
    icon.append('circle').attr('class', 'paint-ring').attr('r', 16).attr('pathLength', 1)
      .attr('fill', 'none').attr('stroke-dasharray', 1).attr('transform', 'rotate(-90)');
    icon.append('path').attr('d', 'M-9 0H9 M0 -9V9').attr('stroke-linecap', 'round');
    return icon;
  });
  icons.each(function (well) {
    const ring = this.querySelector('.paint-ring');
    const [animation] = ring.getAnimations();
    if (!motion) return animation?.cancel();
    const warning = well.phase === 'warning';
    const duration = warning ? 2000 : well.until - well.at;
    const progress = animation ?? ring.animate([{ strokeDashoffset: '0' }, { strokeDashoffset: '1' }],
      { duration, fill: 'forwards' });
    progress.currentTime = Math.max(0, duration + now - (warning ? well.at : well.until));
  });
}

const dots = [-12, 0, 12].flatMap(x => [-12, 0, 12].map(y => `M${x},${y}h.1`)).join('');
const waves = [-10, 0, 10].map(y => `M-16,${y}q8,-8 16,0t16,0`).join('');
export function mount({ root, serverNow, settings, renderDice, announce, rival = 'Friend' }) {
  const { svg, tiles, wells } = board(root);
  const status = select(root).append('p').attr('class', 'paint-status');
  let previous;

  function render({ state, events, seat, phase }) {
    const { players, owners, counts } = state;
    const me = players[seat];
    const other = players[1 - seat];
    const { motion, sound } = settings();
    const animate = motion && sound && !document.hidden;
    const claims = events.filter(event => event.kind === 'claim');
    const stolen = claims.some(event => event.from !== null);
    const local = claims.some(event => event.seat === seat);
    const summary = `You ${counts[seat]}, ${rival} ${counts[1-seat]}. Row ${me.y+1}, column ${me.x+1}.`;
    svg.attr('aria-label', `Paint. ${summary} ${rival} at row ${other.y+1}, column ${other.x+1}.`);
    tiles.each(function ({ id, x, y }) {
      const owner = owners[id];
      const group = select(this);
      const change = previous?.[id] !== owner;
      if (change) {
        const ink = group.select('.paint-ink');
        group.attr('data-owner', owner);
        if (owner !== null && animate && claims.some(claim => claim.cell === id)) {
          if (previous?.[id] != null) {
            const old = ink.node().cloneNode(true);
            old.removeAttribute('class');
            ink.node().before(old);
            old.animate([{ opacity: 1 }, { opacity: 0 }], 140).onfinish = () => old.remove();
          }
          ink.node().animate([{ transform: 'scale(.1)' }, { transform: 'scale(1)' }],
            { duration: 140, easing: 'ease-out' });
        }
        ink.attr('display', owner === null ? 'none' : null).attr('fill', identities[owner]?.paint ?? 'none');
        ink.select('path').attr('d', owner ? waves : dots).attr('stroke-width', owner ? 4 : 6);
      }
      const direction = phase !== 'finished' && Object.values(DIRECTIONS).find(step => me.x + step.x === x && me.y + step.y === y);
      group.classed('paint-near', !!direction);
      group.select('.paint-hint').text(direction?.arrow ?? '');
    });
    previous = owners;
    if (stolen && animate) {
      for (const score of root.parentElement.querySelectorAll('.arena-score strong')) {
        score.animate([{ color: '#fff', transform: 'scale(1.2)' }, { transform: 'scale(1)' }], 240);
      }
    }
    drawWells(wells, state.wells, serverNow(), motion && phase !== 'finished');
    const splash = events.find(event => event.kind === 'splash');
    const warning = state.wells.find(w => w.phase === 'warning');
    const active = state.wells.some(w => w.phase === 'active');
    const label = splash ? (splash.seat === seat ? `Splash! +${claims.length}` : `${rival} splashed paint!`)
      : stolen ? (local ? 'Stolen! +1' : `${rival} stole a tile · −1`)
        : warning ? 'Paint wells opening soon'
          : active ? 'Roll onto a + to splash paint'
            : local ? 'Painted! +1' : 'Own the most squares when time runs out.';
    status.text(label);
    if (stolen || local || warning || splash) announce(`${label}. ${summary}`, stolen);
    renderDice(players, seat);
  }
  return {
    render,
    destroy() {
      for (const animation of root.getAnimations({ subtree: true })) animation.cancel();
      root.replaceChildren();
    },
  };
}
