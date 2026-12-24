import { SIZE, START_FACES, cellId, stepPose } from '../arena/contract.js';

export const id = 'paint';
export const durationMs = 60000;

function counts(owners) {
  const totals = [0, 0];
  for (const owner of owners) if (owner !== null) totals[owner]++;
  return totals;
}

export function init({ round, startsAt, endsAt, seats, options = {} }) {
  const owners = Array(SIZE * SIZE).fill(null);
  const players = seats.map(seat => {
    const x = round % 2 === seat ? 5 : 1;
    owners[cellId(x, 3)] = seat;
    return { seat, x, y: 3, faces: { ...START_FACES }, moves: 0 };
  });
  const wells = options.wells ? [15000, 40000].flatMap(offset => [1, 5].map(y => ({
    cell: cellId(3, y), at: startsAt + offset, until: startsAt + offset + 8000, phase: 'pending',
  }))) : [];
  return { startsAt, endsAt, players, owners, counts: counts(owners), wells };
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
  const tick = advance(state, now);
  const events = tick.events;
  const cell = cellId(pose.x, pose.y);
  const targets = [cell];
  const wells = tick.state.wells.map(well => {
    if (well.phase !== 'active' || well.cell !== cell) return well;
    events.push({ at: now, kind: 'splash', seat, cell });
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const x = pose.x + dx, y = pose.y + dy;
      if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) targets.push(cellId(x, y));
    }
    return { ...well, phase: 'spent' };
  });
  for (const target of targets) {
    const from = owners[target];
    if (from === seat) continue;
    owners[target] = seat;
    events.push({ at: now, kind: 'claim', seat, cell: target, from });
  }
  return {
    state: { ...state, players, owners, counts: counts(owners), wells },
    events, accepted: true, reason: null,
  };
}

function due(well) {
  if (well.phase === 'pending') return well.at - 2000;
  if (well.phase === 'warning') return well.at;
  if (well.phase === 'active') return well.until;
  return null;
}

export function nextWake(state) {
  let first = null;
  for (const well of state.wells) {
    const at = due(well);
    if (at !== null && (first === null || at < first)) first = at;
  }
  return first;
}

export function advance(state, now) {
  const events = [];
  let at;
  while ((at = nextWake(state)) !== null && at <= now && at < state.endsAt) {
    const wells = state.wells.map(well => {
      if (due(well) !== at) return well;
      const phase = at === well.until ? 'expired' : at === well.at ? 'active' : 'warning';
      events.push({ kind: 'well', phase, at, cell: well.cell });
      return { ...well, phase };
    });
    state = { ...state, wells };
  }
  return { state, events, accepted: true, reason: null };
}

export function outcome(state, now) {
  if (now < state.endsAt) return null;
  const [a, b] = state.counts;
  return a === b ? { winner: null, reason: 'draw' } : { winner: Number(a < b), reason: 'time' };
}

export function publicState(state) { return state; }
