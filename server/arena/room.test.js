import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, broadcast, canJoin, createRoom, deadline, depart, receive } from './room.js';
import { harness } from '../../src/arena/fixture.js';
import * as paint from '../../src/paint/rules.js';

const caps = { arenaVersion: 1, modes: ['paint', 'unknown'] };
const select = (revision, mode = 'paint') => ({ type: 'arenaSelect', revision, mode });
const ready = revision => ({ type: 'arenaReady', revision, ready: true });
const start = (revision, round = 0) => ({ type: 'arenaStart', revision, round });
const move = (id, round = 1) => ({ type: 'arenaAction', round, id, kind: 'move', direction: 'right' });

function setup() {
  const room = createRoom('PPR234');
  const send = (seat, command, now = 100000, env = {}) => receive(room, seat, command, now, env);
  allocate(room, caps, {});
  send(0, select(1));
  allocate(room, caps, {});
  function begin(now = 100000) {
    const { revision } = room;
    for (const seat of [0, 1]) send(seat, ready(revision), now);
    send(0, start(revision, room.game?.round), now);
  }
  return { room, send, begin };
}

test('host selects, both agree on the same revision; only host can start', () => {
  const { room, send, begin } = setup();
  assert.equal(room.mode, 'paint');
  send(1, select(3, 'race'));
  send(0, { type: 'start' });
  assert.equal(room.race.phase, 'waiting');
  assert.equal(room.mode, 'paint');
  send(1, ready(3));
  assert.deepEqual(room.ready, [false, true]);
  send(0, start(3));
  assert.equal(room.game, null);
  send(0, select(3, 'race'));
  send(0, ready(4));
  send(0, select(4, 'pop'));
  assert.equal(room.mode, 'race');
  send(0, select(4));
  send(0, ready(3));
  assert.deepEqual(room.ready, [false, false]);
  send(0, ready(5));
  send(1, ready(5));
  send(1, start(5));
  assert.equal(room.game, null);
  begin();
  assert.deepEqual(room.ready, [false, false]);
  assert.equal(canJoin(room), false);
  assert.equal(deadline(room), 103000);
});

test('capability handshake tolerates Worker allocation before create/join and legacy Race', () => {
  for (const legacy of [false, true]) {
    const room = createRoom('PPR234');
    const send = (seat, command) => receive(room, seat, command, Date.now(), {});
    allocate(room, null, {});
    send(0, { type: 'create', ...caps });
    send(0, select(1));
    allocate(room, null, {});
    assert.equal(room.mode, 'paint');
    send(0, ready(room.revision));
    assert.equal(room.ready[0], false);
    const update = send(1, { type: 'join', ...legacy ? {} : caps });
    assert.equal(room.mode, legacy ? 'race' : 'paint');
    const inbox = [[], []];
    broadcast(room, inbox.map(box => ({ readyState: 1, send: data => box.push(JSON.parse(data)) })), update, 0, {});
    assert.equal(inbox[0][0].fallback, legacy);
    if (legacy) {
      assert.deepEqual(inbox[1], []);
      send(0, { type: 'start' });
      assert.equal(room.race.endsAt - room.race.startsAt, 75000);
    } else assert.equal(inbox[1][0].mode, 'paint');
  }
});

test('pure receive log matches harness, including blocked acks, late wake and rematch', () => {
  const { room, send, begin } = setup();
  const demo = harness(paint);
  begin();
  for (const [at, id, ack, moves] of [[102999, 1, 0, 0], [103000, 1, 1, 1],
    [103000, 1, 1, 1], [103239, 2, 2, 1], [103240, 3, 3, 2]]) {
    const update = send(0, move(id), at);
    demo.clock.set(at);
    const expected = demo.dispatch(0, move(id));
    assert.deepEqual(room.game.state, expected.state);
    assert.deepEqual(update.events ?? [], expected.events);
    assert.equal(room.game.ack[0], ack);
    assert.equal(room.game.state.players[0].moves, moves);
  }
  for (const bad of [{ ...move(4), seat: 1 }, { ...move(4), kind: 'drop' }, { ...move(4), type: 'roll' }]) {
    send(0, bad, 104000);
    assert.equal(room.game.ack[0], 3);
  }
  assert.equal(deadline(room), 163000);
  send(0, move(5), 163000);
  const final = structuredClone(room.game);
  assert.equal(final.ack[0], 3);
  assert.equal(final.result.winner, 0);
  assert.equal(deadline(room), null);
  for (let i = 0; i < 2; i++) assert.deepEqual(send(null, null, 180000), {});
  send(0, start(3), 180000);
  assert.deepEqual(room.game, final);
  begin(180000);
  send(0, move(6), 183000);
  assert.equal(room.game.round, 2);
  assert.deepEqual(room.game.ack, [0, 0]);
});

test('new-start switch never cancels live games; quiet rooms settle on late restoration', () => {
  const disabled = { ARENA_PAINT: '0' };
  const first = setup();
  first.send(0, ready(3), 100000, disabled);
  assert.equal(first.room.mode, 'race');
  const { room, send, begin } = setup();
  begin();
  const restored = JSON.parse(JSON.stringify(room));
  receive(restored, null, null, 180000, disabled);
  assert.deepEqual(restored.game.result, { winner: null, reason: 'draw' });
  send(0, move(1), 120000, disabled);
  assert.deepEqual(room.game.state.counts, [2, 1]);
  send(null, null, 163000, disabled);
  send(0, ready(room.revision), 163001, disabled);
  assert.equal(room.ready[0], false);
  assert.equal(room.game.result.winner, 0);
});

test('departures at each phase keep stable identities and freeze the first decision', () => {
  for (const at of [0, 101000, 112000, 163000, 180000]) {
    const { room, begin, send } = setup();
    if (at) begin();
    if (at >= 112000) send(1, { ...move(1), direction: 'left' }, 110000);
    if (at > 163000) send(null, null, 163000);
    depart(room, 0, at);
    assert.equal(canJoin(room), false);
    assert.equal(deadline(room), null);
    if (!at) assert.equal(room.race.result.left, true);
    else {
      assert.deepEqual(room.game.result, at < 163000 ? { winner: null, reason: 'left' } : { winner: 1, reason: 'time' });
      assert.equal(room.game.state.players[1].seat, 1);
    }
  }
});

test('blocked edge consumes the ID but a fresh move can succeed at the same instant', () => {
  const { room, send, begin } = setup();
  begin();
  send(0, { ...move(1), direction: 'left' }, 103000);
  const before = structuredClone(room.game.state);
  assert.equal(send(0, { ...move(2), direction: 'left' }, 103240).state, true);
  assert.equal(room.game.ack[0], 2);
  send(0, move(2), 103240);
  assert.deepEqual(room.game.state, before);
  send(0, move(3), 103240);
  assert.equal(room.game.state.players[0].moves, 2);
});

test('mode-specific deadlines precede equal-time actions and stop at the first terminal batch', () => {
  // A test-only contract probe, independent of the actual Pop plugin.
  const rules = {
    id: 'pop', durationMs: 75000,
    init: () => ({ due: null, ended: false }),
    act: (state, { kind }, now) => ({
      state: { ...state, due: now + 2000 }, events: [{ kind }], accepted: true,
    }),
    nextWake: state => state.due,
    advance: (state, now) => now >= state.due
      ? { state: { ended: true, due: null }, events: [{ kind: 'batch', at: state.due }] }
      : { state, events: [] },
    outcome: (state, now) => state.ended ? { winner: 0, reason: 'lastStanding' }
      : now >= 178000 ? { winner: null, reason: 'draw' } : null,
    publicState: state => state,
  };
  for (const at of [103000, 176000]) {
    const demo = harness(rules);
    demo.advance(at);
    demo.send(0, { kind: 'drop' });
    assert.equal(demo.nextWake(), at + 2000);
    demo.clock.set(at + 2000);
    const end = demo.send(1, { kind: 'move', direction: 'left' });
    assert.deepEqual(end.ack, [1, 0]);
    assert.equal(end.result.reason, at === 103000 ? 'lastStanding' : 'draw');
    assert.deepEqual(end.events.map(e => e.kind), at === 103000 ? ['batch'] : []);
    assert.equal(demo.nextWake(), null);
  }
});
