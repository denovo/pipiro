import { COMBO_ROLLS, DIRECTIONS, SIZE, cleared, roll } from '../rules.js';
import { cellId } from '../arena/contract.js';

export const rivals = {
  pico: { name: 'Pico', difficulty: 'Easy', delay: 1650, mistake: .42, raceDepth: 2, paintDepth: 1 },
  zig: { name: 'Zig', difficulty: 'Medium', delay: 1250, mistake: .23, raceDepth: 4, paintDepth: 3 },
  nova: { name: 'Nova', difficulty: 'Hard', delay: 660, mistake: .025, raceDepth: 12, paintDepth: 5 },
};

const directions = Object.keys(DIRECTIONS);
function nearby(player) {
  return directions.filter(dir => {
    const x = player.x + DIRECTIONS[dir].x, y = player.y + DIRECTIONS[dir].y;
    return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  });
}

function wander(player, random) {
  const legal = nearby(player);
  return legal[Math.floor(random() * legal.length)];
}

function canBlend(board, player, remaining = COMBO_ROLLS) {
  return directions.some(dir => {
    const next = roll(board, player, dir);
    return next && (next.event?.combo || (remaining > 1 && canBlend(board, next, remaining - 1)));
  });
}

export function raceMove(board, player, rival, random = Math.random) {
  if (cleared(player)) return null;
  if (random() < rival.mistake) return wander(player, random);
  // Search only until a scoring landing. Before that, the shortest path to
  // the same position and cube orientation always has at least as much combo time.
  const queue = [{ player, depth: 0 }];
  const seen = new Set();
  let best = 0, choice;
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    const steps = node.depth + 1;
    for (const dir of directions) {
      const next = roll(board, node.player, dir);
      if (!next) continue;
      const first = node.first ?? dir;
      if (next.event) {
        const setup = rival === rivals.nova && next.event.kind === 'match' && next.combo && canBlend(board, next);
        const value = (next.event.points + (setup ? 70 : 0)) / (steps + 1);
        if (value > best) {
          best = value;
          choice = first;
        }
      } else if (steps < rival.raceDepth) {
        const key = `${cellId(next.x, next.y)}:${next.faces.top}:${next.faces.up}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ player: next, first, depth: steps });
      }
    }
  }
  return choice ?? wander(player, random);
}

export function paintMove(state, rival, now, heading, random = Math.random) {
  const [human, bot] = state.players;
  if (random() < rival.mistake) return wander(bot, random);
  const losing = state.counts[1] < state.counts[0];
  const late = state.endsAt - now < 12000;
  const steal = rival === rivals.pico ? 1 : late || losing ? 2.5 : 1.55;
  const predicted = heading && nearby(human).includes(heading)
    ? cellId(human.x + DIRECTIONS[heading].x, human.y + DIRECTIONS[heading].y) : null;
  // Compare short routes, counting each capture once. Nova also cuts across
  // the other player's likely path, using only their last visible movement.
  const visited = new Set();
  let best = -Infinity, choice;
  function search(pos, depth, score, first) {
    for (const dir of nearby(pos)) {
      const x = pos.x + DIRECTIONS[dir].x, y = pos.y + DIRECTIONS[dir].y;
      const cell = cellId(x, y);
      if (visited.has(cell)) continue;
      const owner = state.owners[cell];
      let gain = owner === 0 ? steal : owner === null ? 1 : 0;
      if (rival === rivals.nova && predicted === cell && depth === 1) gain += 1.25;
      const value = score + gain * .72 ** depth;
      const route = first ?? dir;
      if (depth + 1 < rival.paintDepth) {
        visited.add(cell);
        search({ x, y }, depth + 1, value, route);
        visited.delete(cell);
      } else {
        const rank = value + random() * .15;
        if (rank > best) {
          best = rank;
          choice = route;
        }
      }
    }
  }
  search(bot, 0, 0);
  return choice ?? wander(bot, random);
}
