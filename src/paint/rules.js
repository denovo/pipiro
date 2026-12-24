import { SIZE, START_FACES, cellId, stepPose } from '../arena/contract.js';

export const id = 'paint';
export const durationMs = 60000;

function counts(owners) {
  const totals = [0, 0];
  for (const owner of owners) if (owner !== null) totals[owner]++;
  return totals;
}

export function init({ round, startsAt, endsAt, seats }) {
  const owners = Array(SIZE * SIZE).fill(null);
  const players = seats.map(seat => {
    const x = round % 2 === seat ? 5 : 1;
    owners[cellId(x, 3)] = seat;
    return { seat, x, y: 3, faces: { ...START_FACES }, moves: 0 };
  });
  return { startsAt, endsAt, players, owners, counts: counts(owners), wells: [] };
}

export function act(state, { seat, kind, direction }, now) {
  const reject = reason => ({ state, events: [], accepted: false, reason });
  if (now < state.startsAt || now >= state.endsAt) return reject('inactive');
  const player = state.players[seat];
  if (!player || player.seat !== seat || kind !== 'move') return reject('invalid');
  const pose = stepPose(player, direction);
  if (!pose) return reject('blocked');
  const players = [...state.players];
  players[seat] = { ...player, ...pose, moves: player.moves + 1 };
  const owners = [...state.owners];
  const events = [];
  const cell = cellId(pose.x, pose.y);
  const from = owners[cell];
  if (from !== seat) {
    owners[cell] = seat;
    events.push({ at: now, kind: 'claim', seat, cell, from });
  }
  return {
    state: { ...state, players, owners, counts: counts(owners) },
    events, accepted: true, reason: null,
  };
}

export function advance(state) {
  return { state, events: [], accepted: true, reason: null };
}

export function nextWake() { return null; }

export function outcome(state, now) {
  if (now < state.endsAt) return null;
  const [a, b] = state.counts;
  return a === b ? { winner: null, reason: 'draw' } : { winner: Number(a < b), reason: 'time' };
}

export function publicState(state) { return state; }
