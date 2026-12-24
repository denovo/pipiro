import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FLIPS, soloRoll, startSolo } from '../solo.js';
import { advance, checkpoint, stepCount } from './lesson.js';
import { finishIntro, openingStep, readHints, saveHints, saveStep } from './preferences.js';

const move = (state, direction) => advance(state, soloRoll(state.board, state.player, direction), direction);

test('five canonical checkpoints, one intended miss, then a charged Flip and recharge', () => {
  let state = checkpoint();
  const stock = startSolo();
  for (const [i, [direction, x, y, top, bottom]] of [
    ['right', 4, 3, 'aqua', 'coral'], ['down', 4, 4, 'gold', 'iris'],
    ['left', 3, 4, 'orchid', 'leaf'], ['down', 3, 5, 'coral', 'aqua'],
    ['right', 4, 5, 'gold', 'iris'],
  ].entries()) {
    assert.equal(state.step, i);
    assert.deepEqual(state.player, checkpoint(i).player);
    assert.equal(new Set(state.board).size, 49);
    assert.deepEqual(state.board.filter(t => t.kind), [
      { id: y * 7 + x, x, y, kind: 'match', color: i === 4 ? bottom : top },
    ]);
    const next = soloRoll(state.board, state.player, direction);
    assert.deepEqual([next.x, next.y, next.faces.top, next.faces.bottom], [x, y, top, bottom]);
    assert.equal(next.event?.points ?? 0, i === 4 ? 0 : 100);
    state = advance(state, next, direction);
    assert.equal(state.player.score + state.player.flow + state.player.chain, 0);
  }
  assert.equal(state.phase, 'flip');
  const done = move(state, 'flip');
  assert.equal(done.phase, 'done');
  assert.equal(done.offerFlip, false);
  assert.equal(done.player.total, 5);
  assert.equal(done.player.faces.top, 'iris');
  assert.equal(done.player.flips, MAX_FLIPS);
  assert.deepEqual(startSolo(), stock);
});

test('exploration, edge, exhaustion and reset never advance the checkpoint', () => {
  for (let i = 0; i < stepCount; i++) {
    const start = checkpoint(i);
    let state = start;
    while (state.player.y > 0) state = move(state, 'up');
    assert.equal(state.phase, 'retry');
    assert.equal(move(state, 'up'), state);
    for (let n = 0; n < MAX_FLIPS; n++) state = move(state, 'flip');
    assert.equal(move(state, 'flip'), state);
    assert.match(state.prompt, /No Flips/);
    assert.deepEqual(checkpoint(state.step), start);
  }
});

test('alternative solutions count, with a canonical next pose or optional Flip demo', () => {
  const next = ['up', 'right', 'right', 'down', 'left'].reduce(move, checkpoint());
  assert.match(next.feedback, /Next challenge/);
  assert.deepEqual(next.player.faces, checkpoint(1).player.faces);
  const done = ['up', 'up', 'right', 'down', 'down'].reduce(move, checkpoint(4));
  assert.equal(done.phase, 'done');
  assert.equal(done.offerFlip, true);
});

test('resume, skip, returning profiles and independent preferences tolerate broken storage', t => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  for (let i = 0; i < stepCount; i++) {
    data.clear();
    saveStep(i);
    assert.equal(openingStep(), i);
    saveHints('off');
    finishIntro('skipped');
    finishIntro('completed');
    assert.equal(data.get('pipiro-zen-intro-v1'), 'skipped');
    assert.equal(openingStep(), null);
    assert.equal(readHints(), 'off');
  }
  data.clear();
  for (const profile of [{ rush: 42 }, { found: ['Moonstone'] }, { best: { Orbit: 23 } }]) {
    data.set('pipiro-collection-v1', JSON.stringify(profile));
    assert.equal(openingStep(), null);
  }
  data.set('pipiro-collection-v1', '{');
  saveStep(999);
  assert.equal(openingStep(), 0);
  storage.getItem = storage.setItem = () => { throw new Error('unavailable'); };
  finishIntro('completed');
  saveHints('off');
  assert.equal(openingStep(), 0);
  assert.equal(readHints(), 'guided');
});
