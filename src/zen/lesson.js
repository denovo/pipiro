import { COLORS, SIZE } from '../rules.js';
import { LEVEL_SIZE, soloRoll, startSolo } from '../solo.js';

const steps = [
  ['right', 'aqua', 'Tap the glowing tile or swipe right.', 'Waves match on top!'],
  ['down', 'gold', 'Bring the star to the top.', 'Star on top!'],
  ['left', 'orchid', 'Which roll puts the diamond on top?', 'Diamond matched!'],
  ['down', 'coral', 'Match the circle.', 'Circle matched.'],
  ['right', 'iris', 'Roll right, then flip.'],
];
export const stepCount = steps.length;

// Derive the canonical route once, using blank cells so no scores carry over.
const blank = () => Array.from({ length: SIZE ** 2 }, (_, id) => ({
  id, x: id % SIZE, y: Math.floor(id / SIZE),
}));
const path = [startSolo().player];
for (const [direction] of steps) path.push(soloRoll(blank(), path.at(-1), direction));

export function checkpoint(step = 0) {
  const { x, y } = path[step + 1];
  const target = y * SIZE + x;
  const board = blank();
  Object.assign(board[target], { kind: 'match', color: steps[step][1] });
  const player = { ...path[step], faces: { ...path[step].faces }, matches: [], mixes: [], total: step };
  const origin = player.y * SIZE + player.x;
  return { step, board, player, origin, target, phase: 'start', prompt: steps[step][2] };
}

// Called only when the animation has settled. Never evolve, record or carry a
// scoring window into another exercise, even after an alternative solution.
export function advance(lesson, next, direction) {
  const { step, target } = lesson;
  if (!next || lesson.phase === 'done') return lesson;
  const player = { ...lesson.player, x: next.x, y: next.y, faces: next.faces,
    moves: next.moves, flips: next.flips, total: next.total };
  if (next.event?.kind === 'match' && next.event.tile === target) {
    if (step === stepCount - 1) {
      return { ...lesson, player, phase: 'done', offerFlip: direction !== 'flip',
        prompt: `Ready for Zen · Match ${LEVEL_SIZE} to change worlds` };
    }
    const following = checkpoint(step + 1);
    const changed = Object.keys(next.faces).some(side => next.faces[side] !== following.player.faces[side]);
    following.player.flips = player.flips || following.player.flips;
    following.feedback = steps[step][3] + (changed ? ' Next challenge.' : '');
    return following;
  }
  const onTarget = next.y * SIZE + next.x === target;
  if (onTarget && next.faces.bottom === lesson.board[target].color && player.flips) {
    return { ...lesson, player, phase: 'flip',
      prompt: `${COLORS[next.faces.bottom].name} is underneath. Tap the cube to flip it up.` };
  }
  const reason = !player.flips ? 'No Flips left.' : onTarget ? `Put ${COLORS[lesson.board[target].color].name} on top.` : '';
  return { ...lesson, player, phase: 'retry', prompt: `${reason} Try from the glowing square`.trim() };
}

export function idleHint({ step, phase }) {
  if (phase === 'retry') return 'Reset step to try the same roll again.';
  if (phase === 'flip') return 'Use Flip or press F. It costs one charge.';
  return `Roll ${steps[step][0]} ${step === stepCount - 1 ? 'to put Iris underneath' : `to put ${COLORS[steps[step][1]].name} on top`}.`;
}
