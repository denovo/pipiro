import { DIRECTIONS, MOVE_MS, SIZE } from './contract.js';
import { swipeDirection } from '../scene.js';

const keys = { ArrowUp: 'up', ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down',
  w: 'up', a: 'left', s: 'down', d: 'right' };

export function bindInput({ surface, pad, current, playable, send, enterOnRoll }) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let gesture, pending, id = 0, lastMove = -Infinity;
  for (const direction of ['left', 'up', 'down', 'right']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.dataset.roll = direction;
    button.setAttribute('aria-label', `Roll ${direction}`);
    button.textContent = DIRECTIONS[direction].arrow;
    pad.append(button);
  }

  function act(action) {
    if (!playable() || document.querySelector('dialog[open]')) return;
    const now = performance.now();
    if (action.kind === 'move') {
      if (pending || now - lastMove < MOVE_MS) return;
      lastMove = now;
      pending = { id: id + 1, at: now, moves: me().moves };
    }
    enterOnRoll();
    send({ type: 'arenaAction', round: current().round, id: ++id, ...action });
  }
  const roll = direction => act({ kind: 'move', direction });
  const me = () => current().state.players[current().seat];
  surface.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.roll) roll(button.dataset.roll);
    if (button?.dataset.arenaAction === 'drop') act({ kind: 'drop' });
  }, options);
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      if (!event.repeat) roll(keys[event.key]);
    } else if (event.code === 'Space' && !event.target.closest('button') && surface.querySelector('[data-arena-action="drop"]')) {
      event.preventDefault();
      if (!event.repeat) act({ kind: 'drop' });
    }
  }, options);
  for (const type of ['contextmenu', 'selectstart']) surface.addEventListener(type, e => e.preventDefault(), options);
  surface.addEventListener('pointerdown', event => {
    const board = event.target.closest('[data-arena-board]');
    if (!board || !playable() || !event.isPrimary || event.button !== 0) return;
    gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      cell: Number(event.target.closest('[data-cell]')?.dataset.cell),
    };
    board.setPointerCapture(event.pointerId);
  }, options);
  surface.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const { x, y, cell } = gesture;
    gesture = null;
    const dx = event.clientX - x, dy = event.clientY - y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (distance >= 21) roll(swipeDirection(me(), dx, dy));
    else if (distance <= 9 && Number.isInteger(cell)) {
      const dir = Object.keys(DIRECTIONS).find(dir => me().x + DIRECTIONS[dir].x === cell % SIZE &&
        me().y + DIRECTIONS[dir].y === Math.floor(cell / SIZE));
      if (dir) roll(dir);
    }
  }, options);
  surface.addEventListener('lostpointercapture', () => { gesture = null; }, options);
  return {
    act,
    stale: time => pending && time - pending.at > 2000,
    ack(value, moves) {
      if (pending && value >= pending.id) {
        if (moves === pending.moves) lastMove = -Infinity;
        pending = null;
      }
      id = Math.max(id, value);
    },
    clear() { gesture = pending = null; },
    destroy() { controller.abort(); pad.replaceChildren(); },
  };
}
