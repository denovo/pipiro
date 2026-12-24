import test from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTIONS, START_FACES, stepPose, validCommand, compareState } from './contract.js';
import { fakeClock, sample } from './fixture.js';

test('pose is independent of the board and reversible on all four axes of travel', () => {
  const pose = { x: 3, y: 3, faces: { ...START_FACES } };
  for (const [direction, { opposite }] of Object.entries(DIRECTIONS)) {
    const rolled = stepPose(pose, direction);
    assert.equal(rolled.faces.top, START_FACES[opposite]);
    assert.equal(rolled.faces.bottom, START_FACES[direction]);
    assert.deepEqual(stepPose(rolled, opposite), pose);
  }
  assert.equal(stepPose({ ...pose, x: 0 }, 'left'), null);
  assert.equal(stepPose(pose, 'constructor'), null);
  assert.deepEqual(pose.faces, START_FACES);
});

test('only the socket can supply a seat; no untrusted gameplay fields', () => {
  const move = { type: 'arenaAction', kind: 'move', direction: 'up', round: 1, id: 1 };
  assert.ok(validCommand(move));
  for (const fields of [{ seat: 1 }, { id: 0 }, { id: 1.1 }, { direction: '__proto__' },
    { id: Number.MAX_SAFE_INTEGER + 1 }, { kind: 'drop' }, { score: 99 }, { direction: ['up'] }]) {
    assert.equal(validCommand({ ...move, ...fields }), false);
  }
  assert.ok(validCommand({ type: 'arenaAction', kind: 'drop', round: 1, id: 1 }));
});

test('a late snapshot cannot supersede a rematch or replay a sequence', () => {
  const clock = fakeClock();
  assert.equal(clock.now(), sample.now);
  clock.set(sample.endsAt);
  assert.throws(() => clock.set(sample.now));
  assert.ok(compareState({ ...sample, seq: 80 }, { ...sample, round: 2 }) < 0);
  assert.equal(compareState(sample, sample), 0);
  assert.deepEqual(JSON.parse(JSON.stringify(sample)), sample);
});
