import { mount } from '../paint/view.js';

export const modes = {};
if (import.meta.env.MODE !== 'pages' && import.meta.env.VITE_ARENA_PAINT !== '0') {
  modes.paint = {
    title: 'Paint', mount,
    description: 'Own the most squares after 60 seconds.',
    rules: 'Roll anywhere to paint. Roll over their tiles to steal them.',
    totals: state => state.counts,
    feedback(sound, { events, seat }) {
      if (events.some(event => event.kind === 'claim' && event.seat === seat)) {
        sound.land({}, { event: { kind: 'claim', color: seat ? 'aqua' : 'coral' } });
      }
    },
  };
}
