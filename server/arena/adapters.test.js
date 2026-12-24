import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { attachRooms } from '../rooms.js';
import { addPlayer, newRoom } from '../race.js';
import { DurableRoom } from './durable.js';
import { fakeClock, harness } from '../../src/arena/fixture.js';
import * as paint from '../../src/paint/rules.js';

const caps = { arenaVersion: 1, modes: ['paint'] };
const action = (id, direction, round = 1) => ({ type: 'arenaAction', round, kind: 'move', id, direction });
const sync = { type: 'arenaSync' };

function inbox() {
  const pending = [], buffer = [];
  return {
    push(data) {
      const value = JSON.parse(data);
      if (pending.length) pending.shift()(value);
      else buffer.push(value);
    },
    async until(type, predicate = () => true) {
      for (;;) {
        const value = buffer.shift() ?? await new Promise(resolve => pending.push(resolve));
        if (value.type === type && predicate(value)) return value;
      }
    },
  };
}

async function nodeAdapter(t, clock) {
  const server = createServer();
  attachRooms(server, { now: clock.now, env: {} });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return async code => {
    const box = inbox();
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/rooms${code ? `?code=${code}` : ''}`);
    socket.on('message', box.push);
    t.after(() => socket.terminate());
    await once(socket, 'open');
    return {
      ...box,
      send: message => socket.send(JSON.stringify(message)),
      close: async () => { socket.close(); await once(socket, 'close'); },
    };
  };
}

function durableAdapter(t, clock, env = {}) {
  const sockets = new Set();
  const records = new Map();
  const ctx = {
    storage: {
      get: key => structuredClone(records.get(key)),
      put: (key, value) => records.set(key, structuredClone(value)),
      delete: key => records.delete(key),
      setAlarm: time => { ctx.alarm = time; },
      deleteAlarm: () => { ctx.alarm = null; },
    },
    getWebSockets: () => [...sockets],
    acceptWebSocket: socket => sockets.add(socket),
  };
  let room = new DurableRoom(ctx, env, clock.now);
  async function connect(code, legacy) {
    const box = inbox();
    let attachment = legacy;
    const socket = {
      readyState: 1, send: box.push,
      serializeAttachment: value => { attachment = value; },
      deserializeAttachment: () => attachment,
    };
    if (legacy) sockets.add(socket);
    else if (room.accepts(!!code)) await room.connect(socket, code ?? 'PPR234');
    else box.push('{"type":"unavailable"}');
    return {
      ...box, attachment: () => attachment,
      send: message => room.message(socket, JSON.stringify(message)),
      close: () => { sockets.delete(socket); return room.close(socket); },
    };
  }
  connect.restore = async () => {
    room = new DurableRoom(ctx, env, clock.now);
    await room.restore();
  };
  connect.wake = () => room.alarm();
  connect.check = time => assert.equal(ctx.alarm, time);
  connect.empty = () => assert.equal(records.size, 0);
  return connect;
}

async function pair(connect) {
  const a = await connect();
  await a.send({ type: 'create', ...caps });
  const { code, revision } = await a.until('arenaLobby');
  await a.send({ type: 'arenaSelect', mode: 'paint', revision });
  await a.until('arenaLobby', m => m.mode === 'paint');
  const b = await connect(code);
  await b.send({ type: 'join', code, ...caps });
  const lobby = await b.until('arenaLobby');
  assert.equal(lobby.mode, 'paint');
  return { a, b, lobby };
}

async function begin(a, b, revision, round = 0) {
  for (const client of [a, b]) await client.send({ type: 'arenaReady', ready: true, revision });
  await a.until('arenaLobby', m => m.ready.every(Boolean));
  await a.send({ type: 'arenaStart', round, revision });
  for (const client of [a, b]) await client.until('arenaState', m => m.phase === 'countdown' && m.round === round + 1);
}

for (const [name, adapter] of [['Node ws', nodeAdapter], ['Worker storage', durableAdapter]]) {
  test(`${name}: replay the same command log as the reducer across restoration, finish and rematch`, { timeout: 5000 }, async t => {
    const clock = fakeClock();
    const demo = harness(paint, { clock });
    const connect = await adapter(t, clock);
    const { a, b, lobby } = await pair(connect);
    await begin(a, b, lobby.revision);
    connect.check?.(103000);
    const third = await connect(lobby.code);
    await third.send({ type: 'join', code: lobby.code, ...caps });
    await third.until('unavailable');
    await third.close();
    for (const [at, seat, command] of [
      [102999, 0, action(1, 'right')], [103000, 0, action(1, 'right')], [103000, 0, action(1, 'up')],
      [103239, 0, action(2, 'right')], [103240, 0, action(3, 'right')],
      [103240, 1, action(1, 'left')], [103480, 1, action(2, 'left')], [163000, 0, action(4, 'up')],
    ]) {
      clock.set(at);
      const old = demo.read();
      const expected = demo.dispatch(seat, command);
      const client = seat ? b : a;
      await client.send(command);
      if (old.seq === expected.seq) await client.send(sync);
      const actual = await client.until('arenaState');
      assert.deepEqual(actual, { ...expected, seat, code: lobby.code });
      if (old.seq !== actual.seq) {
        const other = await (seat ? a : b).until('arenaState');
        assert.deepEqual(other, { ...actual, seat: 1 - seat });
      }
      if (at === 103239) {
        await connect.restore?.();
        connect.check?.(163000);
      }
    }
    connect.check?.(null);
    await connect.wake?.();
    await connect.wake?.();
    await a.send(sync);
    const final = await a.until('arenaLobby');
    await begin(a, b, final.revision, 1);
    await connect.wake?.();
    connect.check?.(166000);
    clock.set(166000);
    await b.send(action(99, 'up'));
    const state = await b.until('arenaState');
    assert.deepEqual(state.ack, [0, 0]);
    await a.close();
    const left = await b.until('arenaState', m => !!m.result);
    assert.equal(left.result.reason, 'left');
    assert.equal(left.seat, 1);
    await connect.restore?.();
    await b.close();
    connect.check?.(null);
    connect.empty?.();
    const late = await connect(lobby.code);
    await late.send({ type: 'join', code: lobby.code });
    await late.until('unavailable');
    await late.close();
  });

  test(`${name}: original clients play Race without arena messages`, { timeout: 5000 }, async t => {
    const connect = await adapter(t, { now: Date.now });
    const a = await connect();
    await a.send({ type: 'create' });
    const { code } = await a.until('room');
    const b = await connect(code);
    await b.send({ type: 'join', code });
    await a.until('room', m => m.players.length === 2);
    await a.send({ type: 'start' });
    const racing = await b.until('room', m => m.phase === 'racing');
    assert.equal(racing.endsAt - racing.startsAt, 75000);
    await a.close();
    assert.equal((await b.until('room', m => m.phase === 'finished')).result.left, true);
    await b.close();
  });
}

test('quiet Worker restores past both deadlines, retries once-decided alarm and keeps result on exit', async t => {
  const clock = fakeClock();
  const connect = durableAdapter(t, clock);
  const { a, b, lobby } = await pair(connect);
  await begin(a, b, lobby.revision);
  assert.deepEqual(a.attachment(), { seat: 0 });
  clock.set(200000);
  await connect.restore();
  await connect.wake();
  await connect.wake();
  connect.check(null);
  const final = await b.until('arenaState');
  assert.deepEqual(final.result, { winner: null, reason: 'draw' });
  await a.close();
  assert.deepEqual(await b.until('arenaState'), final);
  await b.close();
  connect.empty();
});

test('legacy Race attachments migrate on first wake', async t => {
  const connect = durableAdapter(t, fakeClock());
  const room = newRoom('PPR234');
  addPlayer(room);
  const a = await connect(null, { seat: 0, room });
  await connect.restore();
  assert.deepEqual(a.attachment(), { seat: 0 });
  const b = await connect(room.code);
  assert.equal((await b.until('room')).players.length, 2);
  await a.close();
  await b.close();
  connect.empty();
});

test('hibernating during a well wave keeps the selected flags, reschedules and never replays it', async t => {
  const clock = fakeClock();
  const env = { PAINT_WELLS: '1' };
  const connect = durableAdapter(t, clock, env);
  const { a, b, lobby } = await pair(connect);
  await begin(a, b, lobby.revision);
  env.PAINT_WELLS = '0';
  clock.set(116000);
  await connect.restore();
  connect.check(118000);
  const warning = await a.until('arenaState');
  assert.deepEqual(warning.events.map(e => e.phase), ['warning', 'warning']);
  await connect.wake();
  connect.check(118000);
  clock.set(118000);
  await connect.wake();
  connect.check(126000);
  const active = await a.until('arenaState');
  assert.deepEqual(active.events.map(e => e.phase), ['active', 'active']);
  clock.set(150000);
  await connect.restore();
  connect.check(151000);
  const restored = await a.until('arenaState');
  assert.deepEqual(restored.events.map(e => e.at), [126000, 126000, 141000, 141000, 143000, 143000]);
  await a.send(sync);
  const current = await a.until('arenaState');
  assert.equal(current.seq, restored.seq);
  assert.deepEqual(current.events, []);
  await a.close();
  await b.close();
  connect.empty();
});
