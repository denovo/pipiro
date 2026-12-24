import { DIRECTIONS, SIZE, START_FACES, roll } from '../rules.js';

export { DIRECTIONS, SIZE, START_FACES };
export const VERSION = 1;
export const COUNTDOWN_MS = 3000;
export const MOVE_MS = 240;
export const PHASES = ['waiting', 'countdown', 'playing', 'finished'];
export const ACTIONS = ['move', 'drop'];
export const cellId = (x, y) => y * SIZE + x;

// Use solo's rotation without ever passing a mode tile to its scoring rules.
const blank = Array.from({ length: SIZE * SIZE }, () => ({}));
export function stepPose({ x, y, faces }, direction) {
  const next = roll(blank, { x, y, faces, moves: 0, combo: 0 }, direction);
  return next && { x: next.x, y: next.y, faces: next.faces };
}

const index = n => Number.isSafeInteger(n) && n >= 0;
export function validCommand(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return false;
  const { type, revision, mode, round, ready, id, kind, direction } = message;
  const only = (...fields) => Object.keys(message).every(key => key === 'type' || fields.includes(key));
  switch (type) {
    case 'arenaSelect': return index(revision) && typeof mode === 'string' && only('revision', 'mode');
    case 'arenaReady': return index(revision) && typeof ready === 'boolean' && only('revision', 'ready');
    case 'arenaStart': return index(revision) && index(round) && only('revision', 'round');
    case 'arenaSync': return only();
    case 'arenaAction':
      if (!index(round) || !round || !index(id) || !id || !ACTIONS.includes(kind)) return false;
      return kind === 'move'
        ? typeof direction === 'string' && Object.hasOwn(DIRECTIONS, direction) && only('round', 'id', 'kind', 'direction')
        : only('round', 'id', 'kind');
    default: return false;
  }
}

export function compareState(next, current) {
  if (!current) return 1;
  return next.round - current.round || next.seq - current.seq;
}
