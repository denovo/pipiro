import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, sample } from '../arena/fixture.js';
import { DIRECTIONS, stepPose } from '../arena/contract.js';
import * as paint from './rules.js';

const move = (direction, seat = 0) => ({ seat, kind: 'move', direction });
const initial = () => harness(paint).read().state;
function invariant({ owners, counts }) {
  assert.equal(owners.length, 49);
  const totals = [0, 1, null].map(value => owners.filter(owner => owner === value).length);
  assert.deepEqual(counts, totals.slice(0, 2));
  assert.equal(counts[0] + counts[1] + totals[2], 49);
}

test('spawn, worked example with overlap, revisit and mirrored rematch', () => {
  const match = harness(paint);
  assert.deepEqual(match.read(), sample);
  let at = 103000;
  for (const [seat, direction, expected] of [
    [0, 'right', [2, 1]], [1, 'left', [2, 2]], [1, 'left', [2, 3]],
    [0, 'right', [3, 2]], [0, 'left', [3, 2]],
  ]) {
    match.advance(at);
    const { state } = match.send(seat, { kind: 'move', direction });
    assert.deepEqual(state.counts, expected);
    invariant(state);
    at += 240;
  }
  assert.equal(match.read().state.owners[24], 0);
  assert.equal(match.read().events.length, 0);
  assert.equal(match.advance(163000).result.winner, 0);
  const { players, counts, owners } = match.start().state;
  assert.deepEqual(players.map(p => [p.seat, p.x, p.moves]), [[0, 5, 0], [1, 1, 0]]);
  assert.deepEqual(counts, [1, 1]);
  assert.equal(owners[26], 0);
});

test('same timestamp respects receive order; sharing and swapping do not block claims', () => {
  const match = harness(paint);
  const step = seat => match.send(seat, { kind: 'move', direction: seat ? 'left' : 'right' });
  match.advance(103000);
  step(0);
  step(1);
  match.advance(103240);
  assert.equal(step(0).state.owners[24], 0);
  assert.equal(step(1).events[0].from, 0);
  assert.equal(match.read().state.owners[24], 1);
  match.advance(103480);
  step(0);
  match.advance(103720);
  match.send(0, { kind: 'move', direction: 'left' });
  const { state } = match.send(1, { kind: 'move', direction: 'right' });
  assert.deepEqual(state.players.map(p => p.x), [3, 4]);
  assert.deepEqual(state.owners.slice(24, 26), [0, 1]);
  invariant(state);
});

test('no off-board, invalid or out-of-time claims; full board still waits for time', () => {
  const state = initial();
  const edge = paint.act(state, move('left'), 103000).state;
  for (const action of [move('left'), move('toString'), move('right', 4), { seat: 0, kind: 'drop' }]) {
    assert.equal(paint.act(edge, action, 104000).state, edge);
  }
  assert.equal(paint.act(state, move('up'), 102999).accepted, false);
  assert.equal(paint.act(state, move('up'), 163000).accepted, false);
  const full = { ...state, owners: Array(49).fill(1), counts: [0, 49] };
  assert.equal(paint.outcome(full, 162999), null);
  assert.equal(paint.outcome(full, 163000).winner, 1);
  assert.deepEqual(harness(paint).advance(163000).result, { winner: null, reason: 'draw' });
});

test('seeded legal walks preserve inputs and occupancy after every move', () => {
  let seed = 119;
  const random = n => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let walk = 0; walk < 20; walk++) {
    let state = initial();
    for (let at = 103000; at < 163000; at += 240) {
      const seat = random(9) % 2;
      const legal = Object.keys(DIRECTIONS).filter(key => stepPose(state.players[seat], key));
      const before = structuredClone(state);
      const next = paint.act(state, move(legal[random(legal.length)], seat), at);
      assert.ok(next.accepted);
      assert.deepEqual(state, before);
      state = next.state;
      invariant(state);
    }
  }
});
