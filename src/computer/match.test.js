import test from 'node:test';
import assert from 'node:assert/strict';
import { createComputerMatch } from './match.js';
import { paintMove, raceMove, rivals } from './strategy.js';
import { cleared, makeBoard, roll, startPlayer } from '../rules.js';
import { init } from '../paint/rules.js';
import { cellId } from '../arena/contract.js';

test('Nova finds scoring routes through actual cube rotations and collects blends', () => {
  for (const seed of ['first-roll', 'computer', 'rematch']) {
    const board = makeBoard(seed);
    let player = startPlayer();
    for (let i = 0; i < 100 && !cleared(player); i++) {
      const direction = raceMove(board, player, rivals.nova, () => .5);
      player = roll(board, player, direction);
      assert.ok(player, 'all planned moves must be legal');
    }
    assert.ok(cleared(player));
    assert.equal(raceMove(board, player, rivals.nova), null);
  }
});

test('Paint uses the visible human heading to cut across a likely route', () => {
  const state = init({ startsAt: 0, endsAt: 60000, seats: [0, 1], round: 1 });
  Object.assign(state.players[0], { x: 4, y: 5 });
  assert.equal(paintMove(state, rivals.nova, 10000, 'right', () => .5), 'down');
  state.owners[cellId(5, 2)] = 0;
  assert.equal(paintMove(state, rivals.zig, 55000, null, () => .5), 'up');
});

for (const mode of ['race', 'paint']) {
  test(`${mode}: countdown, both seats, timeout, rematch and cleanup`, async t => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100000 });
    const frames = [];
    const capture = frame => frames.push(frame);
    const match = createComputerMatch(mode, rivals.zig, { onRoom: capture, onState: capture, onLobby() {} });
    const latest = () => frames.at(-1);
    const moves = seat => mode === 'race' ? latest().players[seat].game.moves : latest().state.players[seat].moves;
    match.start();
    const { startsAt, endsAt, round } = latest();
    const move = { type: mode === 'race' ? 'roll' : 'arenaAction', round, id: 1, direction: 'right' };
    if (mode === 'paint') move.kind = 'move';
    match.send(move);
    await Promise.resolve();
    assert.equal(moves(0), 0);
    t.mock.timers.tick(startsAt - Date.now());
    match.send(move);
    await Promise.resolve();
    assert.equal(moves(0), 1);
    assert.equal(moves(1), 0);
    if (mode === 'race') assert.equal(latest().players[0].game.score, 100);
    else assert.deepEqual(latest().state.counts, [2, 1]);
    t.mock.timers.tick(2000);
    assert.equal(moves(1), 1);
    t.mock.timers.tick(endsAt - Date.now());
    assert.ok(match.finished());
    assert.equal(latest().phase, 'finished');
    assert.ok(latest().result);
    match.start();
    assert.equal(latest().round, round + 1);
    assert.equal(moves(0) + moves(1), 0);
    t.mock.timers.tick(3000);
    match.send(move);
    await Promise.resolve();
    assert.equal(moves(0), 0, 'ignore moves from the previous round');
    match.close();
    const count = frames.length;
    t.mock.timers.tick(90000);
    assert.equal(frames.length, count);
  });
}
