import { COUNTDOWN_MS, MOVE_MS, VERSION, validCommand } from '../../src/arena/contract.js';

export function startRound(rules, { seed, round, options = {}, now }) {
  const startsAt = now + COUNTDOWN_MS;
  const endsAt = startsAt + rules.durationMs;
  return {
    seed, round, startsAt, endsAt, mode: rules.id, phase: 'countdown', seq: 1,
    ack: [0, 0], moveAt: [startsAt, startsAt], result: null,
    state: rules.init({ seed, round, startsAt, endsAt, seats: [0, 1], options }),
  };
}

export function wakeAt(rules, game) {
  if (game.phase === 'countdown') return game.startsAt;
  if (game.phase !== 'playing') return null;
  return Math.min(game.endsAt, rules.nextWake(game.state) ?? game.endsAt);
}

// One serial receive batch. Events live only in the outbound packet, never in storage.
export function reduceRound(rules, game, now, seat, command, leaving = false) {
  let next = game;
  const events = [];
  function finish(result) {
    if (result) next = { ...next, phase: 'finished', result };
  }
  if (game.phase === 'countdown' && now >= game.startsAt) next = { ...game, phase: 'playing' };
  if (next.phase === 'playing') {
    if (now >= wakeAt(rules, next)) {
      const tick = rules.advance(next.state, Math.min(now, next.endsAt - 1));
      next = { ...next, state: tick.state };
      events.push(...tick.events);
      finish(rules.outcome(next.state, now));
    }
    if (!next.result && now < next.endsAt && command?.type === 'arenaAction' && validCommand(command) &&
      command.round === game.round && command.id > game.ack[seat] &&
      (command.kind === 'move' || rules.id === 'pop')) {
      const { id, kind, direction } = command;
      next = { ...next, ack: [...game.ack] };
      next.ack[seat] = id;
      if (kind !== 'move' || now >= game.moveAt[seat]) {
        const action = rules.act(next.state, { seat, kind, direction, id }, now);
        if (action.accepted) {
          next.state = action.state;
          events.push(...action.events);
          if (kind === 'move') {
            next.moveAt = [...game.moveAt];
            next.moveAt[seat] = now + MOVE_MS;
          }
          finish(rules.outcome(next.state, now));
        }
      }
    }
  }
  if (leaving && !next.result) finish({ winner: null, reason: 'left' });
  if (next !== game) next.seq++;
  return {
    game: next,
    events: events.map((event, i) => ({ at: now, ...event, id: `${next.round}:${next.seq}:${i}` })),
  };
}

export function snapshot(rules, game, code, seat, now, events = []) {
  const { mode, round, seq, phase, startsAt, endsAt, ack, state, result } = game;
  return {
    type: 'arenaState', version: VERSION, code, mode, seat, round, seq, phase, now,
    startsAt, endsAt, ack, state: rules.publicState(state), events, result,
  };
}
