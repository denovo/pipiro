import * as race from '../race.js';
import { VERSION, validCommand } from '../../src/arena/contract.js';
import { modes, enabled, options } from './registry.js';
import { startRound, reduceRound, snapshot, wakeAt } from './round.js';

// Only this record crosses the storage boundary. A null capability means an
// upgraded Worker socket still owes its create/join; [] is a legacy player.
export function createRoom(code, legacy = race.newRoom(code)) {
  return {
    version: VERSION, race: legacy, game: null, mode: 'race', revision: 0,
    ready: [false, false], caps: legacy.players.map(() => []),
  };
}

export function canJoin(room) {
  return room?.race.phase === 'waiting' && !room.game && room.caps.length === 1;
}

function capabilities(message) {
  return message.arenaVersion === VERSION && Array.isArray(message.modes)
    ? Object.keys(modes).filter(id => message.modes.includes(id)) : [];
}

function available(room, env) {
  return ['race', ...enabled(env).filter(id => room.caps.every(cap => cap === null || cap.includes(id)))];
}

function resetReady(room) {
  room.revision++;
  room.ready = [false, false];
}

function checkSelection(room, env) {
  if (!room.game && !available(room, env).includes(room.mode)) {
    room.mode = 'race';
    resetReady(room);
    return true;
  }
  return false;
}

export function allocate(room, message, env) {
  race.addPlayer(room.race);
  room.caps.push(message ? capabilities(message) : null);
  resetReady(room);
  return { race: true, lobby: true, fallback: checkSelection(room, env) };
}

export function deadline({ race, game }) {
  if (game) return wakeAt(modes[game.mode], game);
  return race.phase === 'racing' ? race.endsAt : null;
}

function step(room, now, seat, message, leaving) {
  if (!room.game) {
    if (room.race.phase === 'racing' && now >= room.race.endsAt) {
      race.completeRound(room.race);
      return { race: true };
    }
    return {};
  }
  const { game, events } = reduceRound(modes[room.mode], room.game, now, seat, message, leaving);
  if (game === room.game) return {};
  room.game = game;
  if (game.result) resetReady(room);
  return { state: true, events, lobby: !!game.result };
}

export function depart(room, seat, now) {
  const update = step(room, now, seat, null, true);
  resetReady(room);
  if (room.game) {
    // Never renumber the remaining player or change a decided result.
    room.caps[seat] = [];
    return { ...update, state: true, lobby: true };
  }
  room.caps.splice(seat, 1);
  race.leave(room.race, seat);
  return { race: true };
}

export function receive(room, seat, message, now, env) {
  const update = step(room, now, seat, message);
  if (checkSelection(room, env)) update.lobby = update.fallback = true;
  if (!message || update.state && room.game.result) return update;
  const { type, mode, ready, revision, round } = message;
  if (room.caps[seat] === null && type === (seat ? 'join' : 'create')) {
    room.caps[seat] = capabilities(message);
    return { ...update, lobby: true, fallback: checkSelection(room, env) || update.fallback };
  }
  if (room.mode === 'race' && (type === 'start' || type === 'roll')) {
    if (race.play(room.race, seat, message)) update.race = true;
    return update;
  }
  if (!room.caps[seat]?.length || !validCommand(message)) return update;
  if (type === 'arenaSync') return { ...update, sync: seat };
  if (revision !== room.revision || room.race.phase !== 'waiting') return update;
  const choices = available(room, env);
  if (type === 'arenaSelect' && !room.game && seat === 0 && choices.includes(mode) && mode !== room.mode) {
    room.mode = mode;
    resetReady(room);
    return { lobby: true };
  }
  if (room.mode === 'race' || (room.game && !room.game.result) ||
    room.caps.length !== 2 || !room.caps.every(cap => cap?.includes(room.mode))) return update;
  if (!choices.includes(room.mode)) return { lobby: true };
  if (type === 'arenaReady') {
    room.ready[seat] = ready;
    return { lobby: true };
  }
  if (type === 'arenaStart' && seat === 0 && room.ready.every(Boolean) && round === (room.game?.round ?? 0)) {
    room.game = startRound(modes[room.mode], {
      seed: crypto.randomUUID(), round: round + 1, now, options: options(room.mode, env),
    });
    resetReady(room);
    return { lobby: true, state: true };
  }
  return update;
}

export function broadcast(room, clients, update, now, env) {
  const { mode, revision, ready, caps, game } = room;
  const { code } = room.race;
  clients.forEach((socket, seat) => {
    if (socket?.readyState !== 1) return;
    if (update.race) socket.send(race.snapshot(room.race, seat));
    if (!caps[seat]?.length) return;
    const sync = update.sync === seat;
    if (update.lobby || sync) {
      socket.send(JSON.stringify({
        type: 'arenaLobby', code, mode, availableModes: available(room, env), revision, ready,
        seat, seats: clients.flatMap((client, i) => client ? [i] : []),
        fallback: !!update.fallback,
      }));
    }
    if (game && (update.state || sync)) {
      socket.send(JSON.stringify(snapshot(modes[mode], game, code, seat, now, update.events)));
    }
  });
}
