import { select } from 'd3';
import { COLORS, SIZE } from '../rules.js';
import { onBoard, project } from '../scene.js';

export function createHintLayer(die, square, mark) {
  // Above the die's cast shadow but below its mesh. Only the mesh animates.
  const layer = die.insert('g', 'g').attr('class', 'zen-hints')
    .attr('aria-hidden', 'true').attr('pointer-events', 'none');

  function chip(group, x, y, face, radius, bottom = false, check = false) {
    const [cx, cy] = project(onBoard(x, y, .02));
    const badge = group.append('g').attr('transform', `translate(${cx},${cy})`);
    badge.append('circle').attr('r', radius).attr('fill', COLORS[face].paint)
      .attr('stroke', '#21142e').attr('stroke-width', 2);
    badge.append('path').attr('fill', '#21142e')
      .attr('d', mark(check ? 'check' : face, (u, v) => [u * radius * 2.65, v * radius * 2.65]));
    if (bottom) badge.append('path').attr('d', `M-7,${radius + 2}h14`)
      .attr('stroke', '#fff').attr('stroke-width', 3).attr('stroke-linecap', 'round');
  }

  return (moves, target) => {
    layer.selectAll('.practice-ring').data(target ? [target] : []).join('path')
      .attr('class', 'practice-ring').attr('d', t => square(t.x, t.y, .96, .1));
    if (!moves.length) {
      layer.selectAll('.zen-move').remove();
      return;
    }
    const compact = layer.node().ownerSVGElement.getScreenCTM()?.a < .82;
    layer.selectAll('.zen-move').data(moves, m => m.tileId).join('g')
      .attr('class', 'zen-move').each(function (move) {
        const { tileId, top, bottom, kind, willScore, combo, direction } = move;
        const key = [top, bottom, kind, willScore, combo, direction, compact, move.pose.faces.up].join('/');
        if (this.dataset.pose === key) return;
        this.dataset.pose = key;
        const group = select(this);
        group.selectAll('*').remove();
        const x = tileId % SIZE, y = Math.floor(tileId / SIZE);
        // The die obscures the near edge of the two far neighbours.
        const dx = direction === 'left' ? -.37 : .37;
        const dy = direction === 'up' ? -.37 : .34;
        if (!kind) {
          const far = direction === 'up';
          chip(group, x + (far ? .38 : direction === 'left' ? -.2 : 0), y + (far ? -.4 : 0), top, 12);
          group.attr('opacity', .85);
          return;
        }
        group.attr('opacity', 1);
        const stripe = kind === 'mix';
        if (willScore) {
          group.append('path').attr('d', square(x, y, .86, .11)).attr('fill', 'none')
            .attr('stroke', combo ? '#ffda78' : '#fff').attr('stroke-width', 2.7);
          const single = compact || direction === 'up' || !stripe;
          chip(group, x + dx, y + dy, stripe ? bottom : top, 10, single && stripe, true);
          if (single) return;
        }
        chip(group, x + (willScore ? -dx : dx), y + dy, stripe ? bottom : top, 9, stripe);
      });
  };
}
