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

function nearWell() {
  const match = harness(paint, { options: { wells: true } });
  for (const [i, direction] of ['right', 'right', 'up'].entries()) {
    match.advance(103000 + i * 240);
    match.send(0, { kind: 'move', direction });
  }
  return match;
}

test('both waves warn for 2s, activate for 8s, expire before equal-time input and catch up once', () => {
  const match = nearWell();
  assert.equal(match.nextWake(), 116000);
  const state = match.read().state;
  const late = paint.advance(state, 200000);
  assert.deepEqual(late.events.map(e => e.at), [116000, 118000, 126000, 141000, 143000, 151000].flatMap(t => [t, t]));
  assert.equal(paint.nextWake(late.state), null);
  assert.deepEqual(paint.advance(late.state, 200000).events, []);
  for (const [at, triggers] of [[117999, false], [118000, true], [125999, true], [126000, false],
    [142999, false], [143000, true], [150999, true], [151000, false]]) {
    const { state: next, events } = paint.act(state, move('up'), at);
    invariant(next);
    assert.equal(events.some(e => e.kind === 'splash'), triggers);
    assert.equal(next.owners[3], triggers ? 0 : null);
  }
});

test('no automatic splash, one splash per well per wave, even with a stationary opponent', () => {
  const match = nearWell();
  const step = (seat, direction) => match.send(seat, { kind: 'move', direction });
  match.advance(105000);
  step(0, 'up');
  for (const [i, direction] of ['left', 'up', 'up'].entries()) {
    match.advance(106000 + i * 240);
    step(1, direction);
  }
  const before = match.read().state;
  const active = match.advance(118000);
  assert.deepEqual(active.state.owners, before.owners);
  assert.deepEqual(active.state.wells.map(w => w.phase), ['active', 'active', 'pending', 'pending']);
  step(0, 'down');
  match.advance(118240);
  const after = step(0, 'up');
  assert.equal(after.state.owners[11], 0);
  assert.deepEqual(after.state.players[1], before.players[1]);
  const claims = after.events.filter(e => e.kind === 'claim');
  assert.equal(new Set(claims.map(e => e.cell)).size, claims.length);
  assert.deepEqual(after.state.wells.map(w => w.phase), ['spent', 'active', 'pending', 'pending']);
  assert.equal(step(1, 'left').events.some(e => e.kind === 'splash'), false);
  match.advance(143000);
  step(0, 'down');
  match.advance(143240);
  const again = step(0, 'up');
  assert.equal(again.events.filter(e => e.kind === 'splash').length, 1);
  invariant(again.state);
});
