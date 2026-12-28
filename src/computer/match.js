import * as race from '../../server/race.js';
import { reduceRound, snapshot, startRound, wakeAt } from '../../server/arena/round.js';
import * as paint from '../paint/rules.js';
import { cleared, makeBoard } from '../rules.js';
import { paintMove, raceMove } from './strategy.js';

// Seat zero is always the human. Use the same round logic as online games,
// but deliver updates directly to the two existing board controllers.
export function createComputerMatch(mode, rival, { onRoom, onLobby, onState }) {
  const code = 'CPU';
  const raceRoom = mode === 'race' ? race.newRoom(code) : null;
  if (raceRoom) {
    race.addPlayer(raceRoom);
    race.addPlayer(raceRoom);
  }
  let board, game, heading, timer, closed = false;
  const finished = () => raceRoom ? raceRoom.phase === 'finished' : Boolean(game?.result);

  function publishRace() {
    onRoom(JSON.parse(race.snapshot(raceRoom, 0)));
  }

  function updatePaint(now, seat, action) {
    const update = reduceRound(paint, game, now, seat, action);
    if (seat === 0 && update.game.state.players[0].moves > game.state.players[0].moves) {
      heading = action.direction;
    }
    game = update.game;
    onState(snapshot(paint, game, code, 0, now, update.events));
  }

  function schedule() {
    clearTimeout(timer);
    if (closed || finished()) return;
    const now = Date.now();
    const { startsAt, endsAt } = raceRoom ?? game;
    const interval = rival.delay * (game ? .81 : 1) * (.84 + Math.random() * .32);
    const done = raceRoom && cleared(raceRoom.players[1].game);
    const moveAt = done ? endsAt : Math.max(startsAt, now) + interval;
    const due = Math.min(moveAt, raceRoom ? endsAt : wakeAt(paint, game));
    timer = setTimeout(() => {
      if (closed || finished()) return;
      const at = Date.now();
      if (raceRoom) {
        if (at >= endsAt) race.completeRound(raceRoom);
        else {
          const bot = raceRoom.players[1];
          const direction = raceMove(board, bot.game, rival);
          race.play(raceRoom, 1, { type: 'roll', round: raceRoom.round, id: bot.lastMoveId + 1, direction });
        }
        publishRace();
      } else if (at >= moveAt && at < endsAt) {
        const direction = paintMove(game.state, rival, at, heading);
        updatePaint(at, 1, { type: 'arenaAction', kind: 'move', round: game.round, id: game.ack[1] + 1, direction });
      } else {
        updatePaint(at);
      }
      schedule();
    }, Math.max(0, Math.ceil(due - now)));
  }

  function start() {
    if (closed || ((game || raceRoom?.round) && !finished())) return;
    if (raceRoom) {
      race.play(raceRoom, 0, { type: 'start' });
      board = makeBoard(raceRoom.seed);
      publishRace();
    } else {
      heading = null;
      const now = Date.now();
      game = startRound(paint, { seed: '', round: (game?.round ?? 0) + 1, now });
      onLobby({ code, mode, seat: 0, revision: game.round, computer: rival.name });
      onState(snapshot(paint, game, code, 0, now));
    }
    schedule();
  }

  function send(message) {
    if (closed) return;
    if (message.type === 'arenaStart') return start();
    if (raceRoom) {
      race.play(raceRoom, 0, message);
      // Let takeTurn finish its predicted move before acknowledging it.
      queueMicrotask(() => { if (!closed) publishRace(); });
    } else if (message.type === 'arenaSync') {
      // A sync can originate inside the animation frame. Finish that frame
      // before onState cancels and replaces its next scheduled callback.
      queueMicrotask(() => { if (!closed) updatePaint(Date.now()); });
    } else {
      updatePaint(Date.now(), 0, message);
    }
  }

  return {
    rival, start, send, finished,
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
