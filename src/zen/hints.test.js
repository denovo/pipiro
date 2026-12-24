import test from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTIONS, SIZE, roll } from '../rules.js';
import { evolve, soloRoll, startSolo } from '../solo.js';
import { preview } from './hints.js';

test('all 24 orientations at corners, edges and centre agree with committed landings', () => {
  const { board, player } = startSolo();
  const orientations = new Map([[JSON.stringify(player.faces), player.faces]]);
  for (const faces of orientations.values()) {
    for (const direction of Object.keys(DIRECTIONS)) {
      const next = roll(board, { ...player, faces }, direction);
      orientations.set(JSON.stringify(next.faces), next.faces);
    }
  }
  assert.equal(orientations.size, 24);
  const positions = [0, 3, SIZE - 1];
  for (const faces of orientations.values()) for (const x of positions) for (const y of positions) {
    const p = { ...player, x, y, faces };
    for (const direction of Object.keys(DIRECTIONS)) {
      const hint = preview(board, direction, soloRoll(board, p, direction));
      const actual = soloRoll(board, p, direction);
      if (!actual) assert.equal(hint, null);
      else {
        assert.ok(Object.isFrozen(hint));
        assert.equal(hint.tileId, actual.y * SIZE + actual.x);
        assert.equal(hint.top, actual.faces.top);
        assert.equal(hint.bottom, actual.faces.bottom);
        assert.equal(hint.points, actual.score - p.score);
        assert.equal(hint.willScore, actual.score > p.score);
      }
    }
  }
});

test('specials, stripes, Flow and no charge: preview is repeatable without evolving the board', t => {
  t.mock.method(Math, 'random', () => assert.fail('preview consumed randomness'));
  for (const [special, points] of [['prism', 600], ['vortex', 0], ['link', 1800], ['crystal', 1800], ['radiance', 1200]]) {
    const { board, player } = startSolo();
    Object.assign(board[25], { special, partner: 32 });
    Object.assign(board[32], { kind: 'match', color: 'aqua' });
    Object.assign(player, { flips: 0, linked: 25, chain: 5, flow: 2 });
    const before = structuredClone({ board, player });
    const predict = direction => preview(board, direction, soloRoll(board, player, direction));
    const right = predict('right');
    assert.equal(right.points, points);
    assert.equal(right.willScore, points > 0);
    assert.deepEqual(right, predict('right'));
    assert.equal(predict('up').requiredFace, 'gold');
    assert.equal(predict('up').points, 900);
    assert.ok(predict('flip'));
    assert.deepEqual({ board, player }, before);
    player.flow = 0;
    assert.equal(predict('flip'), null);
  }
});

test('stock Zen still opens at +100 then pays the full ×2 combo for Moonstone', () => {
  let { board, player } = startSolo();
  for (const [direction, points] of [['right', 100], ['left', 0], ['up', 450]]) {
    const hint = preview(board, direction, soloRoll(board, player, direction));
    const next = soloRoll(board, player, direction);
    assert.equal(hint.points, points);
    assert.equal(next.score - player.score, points);
    board = evolve(board, player, next);
    player = next;
  }
  assert.equal(player.event.combo, true);
  assert.equal(player.total, 1);
  assert.equal(player.score, 550);
});
