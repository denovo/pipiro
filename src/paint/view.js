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
  return { svg, tiles };
}

const dots = [-12, 0, 12].flatMap(x => [-12, 0, 12].map(y => `M${x},${y}h.1`)).join('');
const waves = [-10, 0, 10].map(y => `M-16,${y}q8,-8 16,0t16,0`).join('');
export function mount({ root, settings, renderDice, announce }) {
  const { svg, tiles } = board(root);
  const status = select(root).append('p').attr('class', 'paint-status');
  let previous;

  function render({ state, events, seat, phase }) {
    const { players, owners, counts } = state;
    const me = players[seat];
    const other = players[1 - seat];
    const animate = settings().motion && settings().sound && !document.hidden;
    const claims = events.filter(event => event.kind === 'claim');
    const stolen = claims.some(event => event.from !== null);
    const local = claims.some(event => event.seat === seat);
    const summary = `You ${counts[seat]}, friend ${counts[1-seat]}. Row ${me.y+1}, column ${me.x+1}.`;
    svg.attr('aria-label', `Paint. ${summary} Friend at row ${other.y+1}, column ${other.x+1}.`);
    tiles.each(function ({ id, x, y }) {
      const owner = owners[id];
      const group = select(this);
      const change = previous?.[id] !== owner;
      if (change) {
        const ink = group.select('.paint-ink');
        group.attr('data-owner', owner);
        if (owner !== null && animate && claims.some(claim => claim.cell === id)) {
          if (previous?.[id] != null) {
            const old = ink.clone(true).lower().raise().node();
            ink.raise();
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
    if (!status.text() || claims.length) {
      const label = stolen ? (local ? 'Stolen! +1' : 'Friend stole a tile · −1')
        : local ? 'Painted! +1' : 'Own the most squares when time runs out.';
      status.text(label);
      if (stolen || local) announce(`${label}. ${summary}`);
    }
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
