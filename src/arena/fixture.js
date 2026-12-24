// Test/demo imports only. No public route or simulated remote seat in the app.
import { START_FACES, cellId } from './contract.js';
import { reduceRound, snapshot, startRound, wakeAt } from '../../server/arena/round.js';

const players = [0, 1].map(seat => ({ seat, x: seat ? 5 : 1, y: 3, moves: 0, faces: { ...START_FACES } }));
const owners = Array(49).fill(null);
for (const player of players) owners[cellId(player.x, player.y)] = player.seat;
export const sample = {
  type: 'arenaState', version: 1, code: 'PPR234', mode: 'paint', seat: 0, round: 1, seq: 1,
  phase: 'countdown', now: 100000, startsAt: 103000, endsAt: 163000, ack: [0, 0],
  state: { startsAt: 103000, endsAt: 163000, players, owners, counts: [1, 1], wells: [] },
  events: [], result: null,
};

export function fakeClock(now = 100000) {
  return {
    now: () => now,
    set(at) {
      if (!Number.isSafeInteger(at) || at < now) throw new RangeError('Expected a monotonic millisecond timestamp');
      now = at;
    },
  };
}

export function harness(rules, { clock = fakeClock(), seed = 'fixture', options = {} } = {}) {
  let game, events, ids;
  const read = (seat = 0) => structuredClone(snapshot(rules, game, sample.code, seat, clock.now(), events));
  function start() {
    game = startRound(rules, { now: clock.now(), round: (game?.round ?? 0) + 1, seed, options });
    events = [];
    ids = [0, 0];
    return read();
  }
  function dispatch(seat, command) {
    ({ game, events } = reduceRound(rules, game, clock.now(), seat, command));
    return read();
  }
  start();
  return {
    clock, read, start, dispatch, nextWake: () => wakeAt(rules, game),
    advance(at) { clock.set(at); return dispatch(); },
    send(seat, action) {
      return dispatch(seat, { type: 'arenaAction', round: game.round, id: ++ids[seat], ...action });
    },
  };
}

// mountDemo({root, rules, mount, renderDice, announce, settings}); call destroy on teardown.
// Advance explicitly with demo.advance(103000). WASD/Q vs arrows/Enter.
export function mountDemo({ root, rules, mount, seat = 0, renderDice = () => {}, announce = () => {},
  settings = () => ({ motion: false, sound: false, music: false }), ...options }) {
  const match = harness(rules, options);
  const render = () => view.render(match.read(seat));
  function send(action, who = seat) {
    match.send(who, action);
    render();
  }
  const view = mount({ root, send, settings, renderDice, announce, serverNow: match.clock.now });
  const keys = [['w', 'a', 's', 'd', 'q'], ['arrowup', 'arrowleft', 'arrowdown', 'arrowright', 'enter']];
  function keydown(event) {
    if (event.repeat) return;
    keys.forEach((set, who) => {
      const i = set.indexOf(event.key.toLowerCase());
      if (i < 0) return;
      event.preventDefault();
      send(i === 4 ? { kind: 'drop' } : { kind: 'move', direction: ['up', 'left', 'down', 'right'][i] }, who);
    });
  }
  function click(event) {
    if (event.target.closest('[data-arena-action="drop"]')) send({ kind: 'drop' });
  }
  render();
  window.addEventListener('keydown', keydown);
  root.addEventListener('click', click);
  return {
    match, render,
    advance(at) { match.advance(at); render(); },
    destroy() {
      window.removeEventListener('keydown', keydown);
      root.removeEventListener('click', click);
      view.destroy();
    },
  };
}
