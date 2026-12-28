import './style.css';
import './splash.css';
import { tumble } from './tumble.js';
import './migrate.js';
import { select } from 'd3';
import { blendPaint, createBoard } from './board.js';
import {
  COLORS, COMBO_POINTS, COMBO_ROLLS, DIRECTIONS, MATCH_GOAL, MIX_GOAL, MIX_POINTS, RECIPES,
  SIZE, cleared, makeBoard, roll,
} from './rules.js';
import { swipeDirection } from './scene.js';
import { setupTour } from './tour.js';
import { createAurora } from './aurora.js';
import { setupFullscreen } from './fullscreen.js';
import { FLOW_LENGTH, LEVEL_SIZE, MAX_FLIPS, PUZZLES, RECHARGE, RUSH_MS, SPECIALS, WORLDS, evolve, multiplier, soloRoll, startSolo } from './solo.js';
import { setupCollection } from './collection.js';
import { setupSound } from './sound.js';
import { setupPairing } from './pairing.js';
import { setupZen } from './zen/ui.js';
import { describe, preview } from './zen/hints.js';
import { setupHold } from './zen/hold.js';
import { setupArena } from './arena/client.js';
import { createComputerMatch } from './computer/match.js';
import { setupComputerMenu } from './computer/menu.js';

const byId = (id) => document.getElementById(id);
const svg = byId('board');
const drawing = createBoard(svg);
byId('open-settings').addEventListener('click', () => byId('settings').showModal());
const enterOnRoll = setupFullscreen();
const aurora = createAurora(svg.closest('.arena'));
const sound = setupSound(byId('sound-toggle'), byId('music-toggle'), aurora.shuffle);
const collection = setupCollection(renderGame);
const motionButton = byId('motion-toggle');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const motionKey = 'pipiro-ambient-motion';
let motionChoice = 'on';
try {
  if (localStorage.getItem(motionKey) === 'off') motionChoice = 'off';
} catch {
  // Keep the default when storage is unavailable.
}

function applyMotion() {
  const enabled = motionChoice === 'on';
  document.documentElement.dataset.ambientMotion = motionChoice;
  aurora.motion(enabled);
  motionButton.setAttribute('aria-pressed', String(enabled));
  motionButton.title = enabled ? 'Pause background animation' : 'Enable background and roll animations';
  if (!enabled) drawing.clearReward();
}

motionButton.addEventListener('click', () => {
  motionChoice = motionChoice === 'on' ? 'off' : 'on';
  applyMotion();
  try {
    localStorage.setItem(motionKey, motionChoice);
  } catch {
    // Keep the selection for the current visit.
  }
});
applyMotion();

const lobby = byId('lobby');
const pairing = setupPairing(connect, lobbyStatus);
const help = byId('help');
const codeInput = byId('room-code');
const rollButtons = [...document.querySelectorAll('[data-direction]')];
const previews = new Map();
for (const button of rollButtons) {
  const preview = document.createElement('span');
  preview.className = 'move-preview';
  preview.setAttribute('aria-hidden', 'true');
  const swatches = Array.from({ length: 2 }, () => document.createElement('span'));
  preview.append(...swatches);
  button.append(preview);
  previews.set(button, swatches);
}
const scoreText = (score) => String(score).padStart(4, '0');
const colors = (face) => COLORS[face].name;
const idleStatus = 'Swipe or tap a lit tile';

const sessions = new Map();
let practice = startSolo();
const endless = () => !room && practice.mode !== 'Puzzle';
const nextRoll = direction => room ? roll(board, player, direction) : soloRoll(board, player, direction, practice.mode);
let board = practice.board;
let player = practice.player;
let room = null;
let socket = null;
let computer = null;
let pending = [];
let moveId = 0;
let receivedAt = 0;
let landing = null;
let queuedDirection = null;
let lastSecond;
let clockTimer;
let active = true;
let reward = null;
let previewsByDirection = new Map();
let gesture;
let priorFaces;
const staticPreview = import.meta.env.MODE === 'pages';
const zen = setupZen({
  inZen: () => !room && !computer && practice.mode === 'Zen',
  busy: () => Boolean(landing),
  load: (state = practice) => resetCube(state.board, state.player),
  refresh: renderGame, setStatus, ticks, drawing, cancelGesture,
});
const hold = setupHold(rollButtons, {
  enabled: () => zen.canPreview,
  show(direction) {
    const move = previewsByDirection.get(direction);
    if (!zen.canPreview || !move) return false;
    zen.activity();
    drawing.placeCube(move.pose);
    priorFaces = byId('face-status').textContent;
    byId('face-status').textContent = describe(move, board, zen.teaching);
    return true;
  },
  restore() {
    drawing.placeCube(player);
    byId('face-status').textContent = priorFaces;
    zen.scheduleHint();
  },
});
const arena = setupArena({
  enterOnRoll, sound,
  settings: () => ({
    motion: motionChoice === 'on' && !motionPreference.matches,
    sound: byId('sound-toggle').getAttribute('aria-pressed') === 'true',
    music: byId('music-toggle').getAttribute('aria-pressed') === 'true',
  }),
  send: sendMove,
  suspend() {
    clearTimeout(clockTimer);
    clearRollPresentation();
    gesture = null;
    pending = [];
    active = false;
    byId('lobby-button-label').textContent = computer ? 'Leave match' : 'Leave room';
  },
  leave() {
    abandonRoom();
    openLobby();
  },
});

function sendMove(message) {
  if (computer) computer.send(message);
  else if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function cancelPairing() {
  cancelConnection();
  pairing.cancel();
  lobbyStatus('');
}

setupComputerMenu({
  cancelPairing,
  start(mode, rival) {
    if (room || computer) return;
    cancelPairing();
    cancelGesture();
    computer = createComputerMatch(mode, rival, {
      onRoom, onLobby: arena.onLobby,
      onState(state) {
        arena.onState(state);
        if (state.result && lobby.open) renderLobby();
      },
    });
    computer.start();
  },
});

function swatch(paint, mark, label, striped = false) {
  const chip = document.createElement('span');
  chip.className = striped ? 'swatch well' : 'swatch';
  chip.style.setProperty('--paint', paint);
  chip.textContent = mark;
  chip.title = label;
  chip.setAttribute('aria-hidden', 'true');
  return chip;
}

const recipeRows = select('#recipes').selectAll('li').data(RECIPES).join('li').attr('class', 'recipe');
recipeRows.each(function ({ face, tile, name }, index) {
  const row = select(this);
  row.append('span').attr('class', 'sr-only').text(`${colors(face)} face down on striped ${colors(tile)} makes `);
  const input = row.append('span').attr('class', 'swatches').attr('aria-hidden', 'true');
  input.node().append(swatch(COLORS[face].paint, COLORS[face].mark, colors(face)));
  input.append('span').attr('class', 'recipe-operator').text('+');
  input.node().append(swatch(COLORS[tile].paint, COLORS[tile].mark, `${colors(tile)} striped tile`, true));
  input.append('span').attr('class', 'recipe-operator').text('=');
  const output = row.append('span').attr('class', 'recipe-name');
  output.node().append(swatch(blendPaint[index], '✧', name), name);
  row.append('span').attr('class', 'recipe-points').text(`+${MIX_POINTS}`);
});

function ticks(id, total, count) {
  select(`#${id}`).selectAll('span').data(Array.from({ length: total }, (_, index) => index))
    .join('span').attr('class', (index) => index < count ? 'tick done' : 'tick');
}

function opponent() {
  return room?.players[1 - room.seat]?.game ?? room?.departed;
}

function renderGame() {
  if (arena.active) return;
  sound.gameplay(active && (Boolean(room) || player.moves > 0));
  const onScreen = landing ?? player;
  const friend = opponent();
  const playable = active && !cleared(player);
  const predicting = playable && !landing && !zen.done;
  previewsByDirection = new Map();
  const rewards = new Map();
  for (const { dataset: { direction } } of rollButtons) {
    const next = predicting || !zen.available() ? nextRoll(direction) : null;
    const move = preview(board, direction, next);
    previewsByDirection.set(direction, move);
    if (predicting && move?.willScore) rewards.set(move.tileId, next.event);
  }
  drawing.drawTiles(board, onScreen, room?.players.length === 2 ? friend : null, playable && !zen.done, rewards);
  const puzzle = !room && practice.mode === 'Puzzle';
  const world = WORLDS[((onScreen.level ?? 1) - 1) % WORLDS.length];
  aurora.theme(room ? 'Aurora' : puzzle ? WORLDS[practice.puzzle] : world, room ? null : collection.accent);
  byId('score-label').textContent = puzzle ? 'ROLLS' : 'YOUR SCORE';
  byId('score').textContent = puzzle ? onScreen.moves : scoreText(onScreen.score);
  byId('solo-mode').hidden = byId('collection-button').hidden = Boolean(room);
  byId('mode-value').hidden = !room;
  if (puzzle) byId('mode-label').textContent = `${practice.puzzle + 1} · ${PUZZLES[practice.puzzle].name}`;
  if (!room && practice.mode === 'Zen') byId('mode-label').textContent = `${world} · Lv ${onScreen.level}`;
  byId('rival-score').textContent = scoreText(friend?.score ?? 0);
  byId('rival-hud').hidden = !room;
  byId('new-board').hidden = Boolean(room);
  const goal = endless() ? LEVEL_SIZE : MATCH_GOAL;
  const count = endless() ? onScreen.total % LEVEL_SIZE : onScreen.matches.length;
  byId('goal-title').textContent = endless() ? `${world} · Level ${onScreen.level}` : 'Clear the board';
  byId('match-label').textContent = endless() ? `${world} · ${onScreen.level}` : 'Colour matches';
  byId('match-count').textContent = `${count} / ${goal}`;
  byId('mix-label').textContent = endless() ? 'Blends' : 'Bonus blends';
  byId('mix-count').textContent = endless() ? onScreen.blends : `${onScreen.mixes.length} / ${MIX_GOAL}`;
  ticks('match-ticks', goal, count);
  ticks('mix-ticks', endless() ? 0 : MIX_GOAL, onScreen.mixes.length);
  const made = ({ name, tile }) => endless() ? collection.found(name) : onScreen.mixes.some(id => board[id].color === tile);
  recipeRows.classed('done', made);
  recipeRows.select('.recipe-points').text(recipe => made(recipe) ? '✓ Made' : `+${MIX_POINTS}`);
  renderMeter(onScreen);

  const { top, bottom } = onScreen.faces;
  byId('face-status').textContent = `${COLORS[top].mark} ${colors(top)} on top · ${colors(bottom)} below`;
  const tile = board[onScreen.y * SIZE + onScreen.x];
  const surface = tile.kind ? `${colors(tile.color)} ${tile.kind === 'mix' ? 'striped' : 'match'} tile` : 'empty tile';
  byId('board-state').textContent =
    `Row ${onScreen.y + 1}, column ${onScreen.x + 1}, ${surface}. ${colors(top)} is on top; ${colors(bottom)} is underneath.`;
  renderDirections(playable && !zen.done, previewsByDirection);
  const flip = byId('flip');
  const flipMove = !room && predicting ? preview(board, 'flip', nextRoll('flip')) : null;
  flip.hidden = Boolean(room);
  if (!room) {
    const charges = onScreen.flow ? 'Free' : `${onScreen.flips}/${MAX_FLIPS}`;
    const label = flipMove ? `Flip to put ${colors(bottom)} on top${flipMove.willScore && !zen.teaching ? ` for ${flipMove.points} points` : ''}`
      : !onScreen.flips && !onScreen.flow ? zen.teaching ? 'Reset step for more Flips' : rechargeHint(onScreen) : 'Flip';
    flip.disabled = !flipMove;
    flip.classList.toggle('can-score', Boolean(flipMove?.willScore));
    flip.title = label;
    flip.setAttribute('aria-label', `${label} · ${charges}`);
    if (byId('flip-count').textContent !== charges) byId('flip-count').textContent = charges;
  }
  zen.render({ board, player: onScreen, playable,
    moves: [...previewsByDirection.values()].filter(Boolean), flip: flipMove });
}

function rechargeHint(state) {
  const left = RECHARGE - state.total % RECHARGE;
  return `${left} more ${left === 1 ? 'match' : 'matches'} for a Flip`;
}

function renderMeter(onScreen) {
  const { chain, flow, window } = onScreen;
  svg.closest('.game-panel').classList.toggle('flowing', Boolean(flow));
  if (endless()) {
    byId('combo-meter').classList.toggle('armed', chain > 0);
    byId('meter-title').textContent = flow ? 'Flow' : `Flow · ${chain} / 5`;
    const next = `×${multiplier(chain)} → ${chain === 4 ? 'Flow' : `×${multiplier(chain + 1)}`} in ${window} ${window === 1 ? 'roll' : 'rolls'}`;
    byId('combo-status').textContent = flow ? `×6 points · ${flow} rolls left`
      : chain ? `${next}${onScreen.combo ? ` · Blend +75 (${onScreen.combo})` : ''}` : 'Flow: 5 scores, up to 6 rolls apart';
    ticks('combo-ticks', flow ? FLOW_LENGTH : 5, flow || chain);
    return;
  }
  if (!room) {
    const remaining = MATCH_GOAL + MIX_GOAL - onScreen.matches.length - onScreen.mixes.length;
    byId('meter-title').textContent = PUZZLES[practice.puzzle].name;
    byId('combo-meter').classList.toggle('armed', remaining === 0);
    byId('combo-status').textContent = `${remaining} tiles left · Best ${collection.best(practice.puzzle) ?? '—'} rolls`;
    ticks('combo-ticks', MATCH_GOAL + MIX_GOAL, MATCH_GOAL + MIX_GOAL - remaining);
    return;
  }
  byId('meter-title').textContent = 'Match → blend';
  const combo = onScreen.combo;
  byId('combo-meter').classList.toggle('armed', combo > 0);
  const comboStatus = byId('combo-status');
  const comboText = combo > 0 ? `${combo} ${combo === 1 ? 'roll' : 'rolls'} left to blend for +${COMBO_POINTS}.`
    : onScreen.mixes.length === MIX_GOAL ? 'All blends made.'
    : onScreen.matches.length === MATCH_GOAL ? 'No matches left to start a combo.'
    : `Blend within ${COMBO_ROLLS} rolls of a match for +${COMBO_POINTS}.`;
  if (comboStatus.textContent !== comboText) comboStatus.textContent = comboText;
  ticks('combo-ticks', COMBO_ROLLS, combo);

}

function renderDirections(playable, previewsByDirection) {
  for (const button of rollButtons) {
    const direction = button.dataset.direction;
    const next = previewsByDirection.get(direction);
    button.setAttribute('aria-disabled', String(!playable || !next));
    button.dataset.reward = playable && next?.willScore ? (next.combo ? 'combo' : next.kind) : '';
    const faces = next ? [next.top, next.bottom] : [];
    previews.get(button).forEach((chip, index) => {
      const color = COLORS[faces[index]];
      chip.style.backgroundColor = color?.paint ?? '';
      chip.textContent = color?.mark ?? '·';
    });
    const label = next ? describe(next, zen.available() ? board : null, zen.teaching) :
      `Roll ${direction}${landing || !playable ? '' : ': edge of the board'}`;
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

function setStatus(text) {
  if (byId('play-status').textContent !== text) byId('play-status').textContent = text;
}

function overlay(label, title, text, action) {
  byId('board-overlay').hidden = !title;
  byId('overlay-label').textContent = label;
  byId('overlay-title').textContent = title;
  byId('overlay-text').textContent = text;
  byId('overlay-action').textContent = action ?? '';
  byId('overlay-action').hidden = !action;
}

function updateClock(force = false) {
  clearTimeout(clockTimer);
  if (arena.active) return;
  byId('retry-puzzle').hidden = true;
  if (!room) {
    byId('lobby-button-label').textContent = 'Multiplayer';
    const rush = practice.mode === 'Rush';
    const ms = practice.deadline ? Math.max(0, practice.deadline - Date.now()) : RUSH_MS;
    if (rush) {
      byId('mode-label').textContent = `${Math.ceil(ms / 1000)}s left`;
      if (practice.deadline && ms && !document.hidden) clockTimer = setTimeout(updateClock, ms % 1000 || 1000);
    }
    const wasActive = active;
    active = ms > 0 && !cleared(landing ?? player);
    if (!active) {
      if (!practice.finished) {
        practice.finished = true;
        collection.record(practice);
        sound.finish();
      }
      if (rush) {
        overlay('RUSH · 60 SECONDS', 'Time’s up!', `${player.score} points · Best ${collection.rush}`, 'Play again');
      } else {
        byId('retry-puzzle').hidden = false;
        overlay(PUZZLES[practice.puzzle].name, 'All clear!', `${player.moves} rolls · Best ${collection.best(practice.puzzle)}`,
          practice.puzzle === PUZZLES.length - 1 ? 'First puzzle' : 'Next puzzle');
      }
    } else if (force) {
      overlay('', '', '');
      if (!reward && !zen.available()) setStatus(rush && !practice.deadline ? 'First move starts 60 seconds'
        : practice.mode === 'Puzzle' ? `Fewest rolls · Best ${collection.best(practice.puzzle) ?? '—'}` : idleStatus);
    }
    if (active !== wasActive) renderGame();
    return;
  }
  const now = room ? room.now + (performance.now() - receivedAt) : 0;
  const canRace = room?.phase === 'racing' && now >= room.startsAt && now < room.endsAt;
  const wasActive = active;
  active = canRace;
  const seconds = canRace ? Math.ceil((room.endsAt - now) / 1000) : null;
  const countdown = room?.phase === 'racing' && now < room.startsAt ? Math.ceil((room.startsAt - now) / 1000) : null;
  const stamp = seconds ?? (countdown === null ? null : -countdown);
  if (stamp !== null && !document.hidden) {
    const remaining = (canRace ? room.endsAt : room.startsAt) - now;
    clockTimer = setTimeout(updateClock, Math.ceil(remaining - (Math.abs(stamp) - 1) * 1000));
  }
  if (force || stamp !== lastSecond || wasActive !== active) {
    lastSecond = stamp;
    byId('rival-hud').querySelector('.stat-label').textContent = computer?.rival.name.toUpperCase() ?? 'FRIEND';
    byId('lobby-button-label').textContent = computer ? 'Match menu' : 'Race room';
    byId('mode-label').textContent = computer ? 'CPU RACE' : 'FRIEND RACE';
    byId('mode-value').textContent = seconds === null ? 'Race' : `${seconds}s left`;
    if (active) {
      overlay('', '', '');
      if (!wasActive || !reward) setStatus(idleStatus);
    } else if (room.phase === 'waiting') {
      const ready = room.players.length === 2;
      const title = arena.title;
      byId('lobby-button-label').textContent = `${title} room`;
      overlay(`FRIEND ${title.toUpperCase()}`, ready ? 'Both players in' : 'Room ready',
        ready ? 'Open the room to get ready together.' : `Share room code ${room.code} to invite a friend.`,
        'Open room');
      setStatus(ready ? 'Both players are in the room.' : 'Waiting for a friend to join.');
    } else if (countdown !== null) {
      overlay('GET READY', String(countdown), computer ? `You vs ${computer.rival.name} · ${computer.rival.difficulty}` : 'Both players start on the same board.');
      setStatus('Race starting.');
    } else if (room.phase === 'finished' && !landing) {
      const { result } = room;
      const rival = computer?.rival.name;
      const title = result.left ? 'Friend left' : result.winner === null ? 'It’s a tie!' :
        result.winner === room.seat ? 'You win!' : `${rival ?? 'Friend'} wins!`;
      const detail = result.left ? 'This race has ended. Return to solo or create a new room.' :
        `${player.score} points for you · ${opponent()?.score ?? 0} for ${rival ?? 'your friend'}.`;
      overlay('RACE COMPLETE', title, detail, computer ? 'Rematch' : room.players.length === 2 ? 'Race room' : 'Back to solo');
      setStatus(`${title} ${detail}`);
    } else if (!landing) {
      overlay('TIME IS UP', 'Finish!', 'Adding up the final scores.');
      setStatus('Time is up. Adding up the scores.');
    }
  }
  if (wasActive !== active) renderGame();
}

function takeTurn(direction) {
  if (arena.active) return;
  updateClock();
  if (!active || cleared(player) || zen.done || document.querySelector('dialog[open]')) return;
  cancelGesture();
  zen.activity();
  const flipping = direction === 'flip';
  if (flipping && (room || landing)) return;
  const next = nextRoll(direction);
  if (flipping && !next) setStatus(zen.teaching ? 'No Flips left. Reset step to try again.' : rechargeHint(player));
  if (!next) return zen.scheduleHint();
  enterOnRoll();
  if (landing) {
    queuedDirection = direction;
    return;
  }
  let discovery;
  if (room) {
    if (!computer && socket?.readyState !== WebSocket.OPEN) return;
    const id = ++moveId;
    pending.push({ id, direction });
    sendMove({ type: 'roll', id, direction, round: room.round });
  } else if (!zen.teaching) {
    if (practice.mode === 'Rush' && !practice.deadline) {
      practice.deadline = Date.now() + RUSH_MS;
      updateClock();
    }
    if (endless()) practice.board = evolve(board, player, next);
    practice.player = next;
    discovery = collection.discover(next.event);
  }
  sound.start(flipping);
  landing = player;
  player = next;
  drawing.animateRoll(landing, next, direction, () => {
    const before = landing;
    landing = null;
    sound.land(before, next);
    if (zen.teaching) {
      const state = zen.landed(next, direction);
      board = state.board;
      player = state.player;
      drawing.placeCube(player);
    }
    if (!room && !zen.teaching) board = practice.board;
    if ((next.event || flipping) && document.documentElement.dataset.ambientMotion === 'on' && (!zen.available() || !motionPreference.matches)) {
      const tile = board[next.y * SIZE + next.x];
      drawing.showReward(tile, next.event ?? { color: next.faces.top }, flipping);
    }
    if (zen.teaching) {
      if (zen.done) queuedDirection = null;
    } else if (next.event) {
      reward = next.event;
      const name = discovery ? `${discovery} unlocked${zen.available() && reward.combo ? ' · Combo' : ''}` : reward.special ? SPECIALS[reward.special].name
        : reward.kind === 'match' ? `${colors(reward.color)} match` : `${RECIPES[reward.recipe].name} ${reward.combo ? 'combo' : 'blend'}`;
      const earned = reward.kind === 'spin' ? 'Vortex · Turned clockwise' : `${name} · +${reward.points}${next.flips > before.flips ? ' · +1 Flip' : ''}`;
      const debut = Object.values(SPECIALS).find(s => before.total < s.unlock && next.total >= s.unlock);
      if (zen.available()) zen.scored(before, next, earned, debut);
      else if (debut) setStatus(`${debut.symbol} ${debut.name} unlocked · See help`);
      else setStatus(room && cleared(player) && room.phase === 'racing' ? `${earned} · Board cleared!` : earned);
    } else if (zen.available()) zen.scored(before, next, null);
    else if (flipping) setStatus(`Flipped · ${colors(next.faces.top)}`);
    else if (!room && nextRoll('flip')?.event) setStatus('Tap the cube to score!');
    else if (!room && before.event === null) setStatus(idleStatus);
    updateClock(!active || cleared(player));
    renderGame();
    const queued = queuedDirection;
    queuedDirection = null;
    if (queued) takeTurn(queued);
  });
  renderGame();
}

function clearRollPresentation() {
  landing = null;
  queuedDirection = null;
  reward = null;
  drawing.placeCube(player);
  drawing.clearReward();
}

function resetCube(nextBoard, nextPlayer) {
  if (zen.teaching && !zen.available()) zen.exit();
  zen.reset();
  board = nextBoard;
  player = nextPlayer;
  clearRollPresentation();
  updateClock(true);
  renderGame();
}

function newPractice(puzzle = practice.puzzle) {
  zen.exit();
  practice = startSolo(practice.mode, puzzle);
  resetCube(practice.board, practice.player);
}

for (const surface of document.querySelectorAll('.arena, .game-controls')) {
  surface.addEventListener('contextmenu', event => event.preventDefault());
  surface.addEventListener('selectstart', event => event.preventDefault());
}

function cancelGesture() {
  gesture = null;
  hold.cancel();
}
window.addEventListener('resize', cancelGesture);
window.addEventListener('orientationchange', cancelGesture);
window.addEventListener('blur', cancelGesture);
function neighbour(tile) {
  if (!tile) return;
  const cell = board[Number(tile.dataset.cell)];
  return Object.keys(DIRECTIONS).find(key =>
    player.x + DIRECTIONS[key].x === cell.x && player.y + DIRECTIONS[key].y === cell.y);
}
svg.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0 || !active) return;
  gesture = {
    id: event.pointerId, x: event.clientX, y: event.clientY, tile: event.target.closest('[data-cell]'),
    cube: !room && drawing.hitsCube(event.clientX, event.clientY),
  };
  zen.activity();
  if (!gesture.cube && zen.canPreview) hold.begin(neighbour(gesture.tile));
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener('pointermove', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 9) {
    if (hold.held) return cancelGesture();
    hold.cancel();
    gesture.tile = gesture.cube = null;
  }
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 21) return;
  // Start the roll as soon as the swipe is clear, without waiting for finger-up.
  gesture = null;
  takeTurn(swipeDirection(player, dx, dy));
});
svg.addEventListener('pointerup', (event) => {
  if (gesture?.id !== event.pointerId) return;
  const { x, y, tile, cube } = gesture;
  const held = hold.held;
  cancelGesture();
  zen.scheduleHint();
  if (held) return;
  const dx = event.clientX - x;
  const dy = event.clientY - y;
  const distance = Math.max(Math.abs(dx), Math.abs(dy));
  if (distance >= 21) {
    takeTurn(swipeDirection(player, dx, dy));
  } else if (cube && distance <= 9) {
    takeTurn('flip');
  } else if (tile && distance <= 9) {
    const direction = neighbour(tile);
    if (direction) takeTurn(direction);
  }
});
for (const type of ['lostpointercapture', 'pointercancel']) {
  svg.addEventListener(type, event => {
    if (gesture?.id === event.pointerId) {
      cancelGesture();
      zen.scheduleHint();
    }
  });
}

const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', f: 'flip', F: 'flip' };
const zenKeys = { w: 'up', a: 'left', s: 'down', d: 'right' };
document.addEventListener('keydown', (event) => {
  if (arena.active) return;
  const direction = keys[event.key] ?? (zen.available() && zenKeys[event.key.toLowerCase()]);
  if (!direction || event.target.matches('select, input, textarea') || document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey) return;
  if (direction === 'flip' && (room || event.repeat)) return;
  event.preventDefault();
  takeTurn(direction);
});
byId('flip').addEventListener('click', () => takeTurn('flip'));
for (const button of rollButtons) {
  button.addEventListener('click', () => takeTurn(button.dataset.direction));
}
byId('new-board').addEventListener('click', () => newPractice());
byId('retry-puzzle').addEventListener('click', () => newPractice());
byId('solo-mode').addEventListener('change', ({ target }) => {
  if (room || arena.active) return;
  zen.exit();
  sessions.set(practice.mode, practice);
  practice = sessions.get(target.value) ?? startSolo(target.value);
  resetCube(practice.board, practice.player);
  target.blur();
});

function inviteUrl(code) {
  const url = new URL(location.href);
  url.searchParams.set('room', code);
  return url.href;
}

function lobbyStatus(text, error = false) {
  byId('lobby-status').textContent = text;
  byId('lobby-status').classList.toggle('error', error);
  if (error && lobby.open) byId('lobby-status').scrollIntoView({ block: 'nearest' });
}

function renderLobby() {
  byId('lobby-entry').hidden = Boolean(room || computer);
  byId('lobby-room').hidden = !room || Boolean(computer);
  byId('computer-match').hidden = !computer;
  if (computer) {
    const { name, difficulty } = computer.rival;
    const done = computer.finished();
    byId('lobby-title').textContent = `You vs ${name}`;
    byId('computer-status').textContent = `${difficulty} · ${done ? 'Match complete.' : 'Time keeps running. Leaving ends this match.'}`;
    byId('computer-continue').textContent = done ? 'Rematch' : 'Keep playing';
    byId('computer-change').hidden = !done;
    return;
  }
  byId('lobby-title').textContent = arena.active ? 'Leave room?' : room ? 'Play a friend' : 'Multiplayer';
  if (!room) return;
  if (arena.active) {
    byId('room-description').textContent = arena.finished ? 'Leave to play solo or create a new room.'
      : 'Time keeps running. Leaving ends the match for both players.';
    byId('room-invite').hidden = byId('start-race').hidden = true;
    return;
  }
  const paired = room.players.length === 2;
  const waiting = room.phase === 'waiting';
  const finished = room.phase === 'finished';
  byId('room-invite').hidden = !waiting || paired;
  byId('invite-link').value = inviteUrl(room.code);
  pairing.roomReady(room, byId('invite-link').value);
  byId('room-description').textContent = waiting
    ? (paired ? `Room ${room.code} · Both players are here.` : `Room ${room.code} · Send your friend the link or room code.`)
    : (finished ? (paired ? 'Race complete. The host can start a rematch.' : 'Your friend has left the room.') : 'Race in progress.');
  const start = byId('start-race');
  start.hidden = arena.mode !== 'race' || room.seat !== 0 || !paired || (!waiting && !finished);
  start.textContent = finished ? 'Start rematch' : 'Start race';
}

function openLobby() {
  if (staticPreview) return;
  renderLobby();
  if (!lobby.open) lobby.showModal();
}

function abandonRoom() {
  pairing.cancel();
  computer?.close();
  computer = null;
  arena.reset();
  const prior = socket;
  socket = null;
  prior?.close();
  room = null;
  pending = [];
  moveId = 0;
  if (new URLSearchParams(location.search).has('room')) {
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }
  resetCube(practice.board, practice.player);
  renderLobby();
  if (!lobby.open) byId('open-lobby').focus();
}

function onRoom(message) {
  const previous = room;
  const newBoard = !previous || message.seed !== previous.seed || message.round !== previous.round;
  room = message;
  receivedAt = performance.now();
  const mine = room.players[room.seat];
  if (newBoard) {
    pending = [];
    moveId = 0;
    resetCube(makeBoard(room.seed), mine.game);
    if (room.phase === 'racing' && lobby.open) lobby.close();
  } else {
    pending = room.phase === 'racing' ? pending.filter(({ id }) => id > mine.lastMoveId) : [];
    const authoritative = pending.reduce((state, { direction }) => roll(board, state, direction) ?? state, mine.game);
    const changed = authoritative.moves !== player.moves || authoritative.score !== player.score ||
      authoritative.x !== player.x || authoritative.y !== player.y || authoritative.combo !== player.combo ||
      Object.keys(player.faces).some((side) => player.faces[side] !== authoritative.faces[side]);
    player = authoritative;
    if (changed) {
      clearRollPresentation();
      setStatus(idleStatus);
    }
    updateClock(previous.phase !== room.phase || previous.players.length !== room.players.length);
    renderGame();
  }
  if (newBoard || previous.phase !== room.phase || previous.players.length !== room.players.length) {
    lobbyStatus('');
    renderLobby();
  }
}

function connect(command, nearbyHost = false) {
  if (staticPreview || socket || room || computer) return;
  if (!nearbyHost) pairing.cancel();
  codeInput.removeAttribute('aria-invalid');
  lobbyStatus('Connecting to the room…');
  const url = new URL('/rooms', location.href);
  if (command.type === 'join') url.searchParams.set('code', command.code);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const connection = new WebSocket(url);
  socket = connection;
  const timeout = setTimeout(() => {
    if (socket === connection && !room) connection.close();
  }, 7000);
  connection.addEventListener('open', () => {
    if (socket === connection) connection.send(JSON.stringify({ ...command, ...arena.capabilities }));
  });
  connection.addEventListener('message', ({ data }) => {
    if (socket !== connection) return;
    clearTimeout(timeout);
    const message = JSON.parse(data);
    if (message.type === 'arenaState') {
      arena.onState(message);
    } else if (message.type === 'arenaLobby') {
      arena.onLobby(message);
      if (!arena.active && room?.phase === 'waiting') {
        updateClock(true);
        renderLobby();
      }
    } else if (message.type === 'room' && !arena.active) {
      if (message.phase !== 'waiting' && room?.phase === 'waiting') arena.reset();
      onRoom(message);
    } else if (message.type === 'unavailable') {
      socket = null;
      connection.close();
      codeInput.setAttribute('aria-invalid', 'true');
      lobbyStatus('We couldn’t join that room. Check the code or create a room.', true);
    }
  });
  connection.addEventListener('close', () => {
    clearTimeout(timeout);
    if (socket !== connection) return;
    pairing.cancel();
    const hadRoom = Boolean(room);
    if (hadRoom) abandonRoom();
    else socket = null;
    const text = hadRoom ? 'Connection lost. Create or join a new room to play again.' :
      'We couldn’t connect to the room. Try again, or close this window to play solo.';
    if (!help.open && !tour.open) openLobby();
    lobbyStatus(text, true);
    if (help.open || tour.open) setStatus(text);
  });
}

byId('open-help').addEventListener('click', () => help.showModal());
byId('open-lobby').addEventListener('click', openLobby);
byId('computer-continue').onclick = () => {
  lobby.close();
  if (computer.finished()) computer.start();
};
byId('computer-change').onclick = () => {
  abandonRoom();
  byId('choose-computer').focus();
};
byId('computer-exit').onclick = () => {
  abandonRoom();
  lobby.close();
};
function cancelConnection() {
  if (socket && !room) {
    socket.close();
    socket = null;
    lobbyStatus('');
  }
}
lobby.addEventListener('close', cancelConnection);
byId('stop-nearby').addEventListener('click', cancelConnection);
for (const button of document.querySelectorAll('.close-dialog')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
byId('create-room').addEventListener('click', () => {
  codeInput.removeAttribute('aria-invalid');
  connect({ type: 'create' });
});
byId('join-room').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    codeInput.setAttribute('aria-invalid', 'true');
    lobbyStatus('A room code has six letters or numbers. Copy it from your friend’s invite.', true);
    codeInput.focus();
    return;
  }
  connect({ type: 'join', code });
});
codeInput.addEventListener('input', () => {
  if (!codeInput.hasAttribute('aria-invalid')) return;
  codeInput.removeAttribute('aria-invalid');
  lobbyStatus('');
});
byId('copy-link').addEventListener('click', async () => {
  const field = byId('invite-link');
  try {
    await navigator.clipboard.writeText(field.value);
    lobbyStatus('Invite link copied.');
  } catch {
    field.focus();
    field.select();
    lobbyStatus('Copy the selected invite link and send it to your friend.');
  }
});
byId('start-race').addEventListener('click', () => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'start' }));
});
byId('leave-race').addEventListener('click', () => {
  abandonRoom();
  lobbyStatus('');
  lobby.close();
});
byId('overlay-action').addEventListener('click', () => {
  if (arena.active) return;
  if (!room) newPractice(practice.mode === 'Puzzle' ? (practice.puzzle + 1) % PUZZLES.length : 0);
  else if (computer && computer.finished()) computer.start();
  else if (room.phase === 'finished' && room.players.length < 2) abandonRoom();
  else openLobby();
});

resetCube(board, player);
document.addEventListener('visibilitychange', () => updateClock(true));
const tour = setupTour();
if (staticPreview) {
  byId('open-lobby').hidden = true;
  byId('race-help').hidden = true;
}
const invite = !staticPreview && new URLSearchParams(location.search).get('room');
if (invite) {
  codeInput.value = invite.toUpperCase();
  const showInvite = () => {
    openLobby();
    codeInput.focus();
  };
  if (tour.open) tour.addEventListener('close', showInvite, { once: true });
  else showInvite();
} else if (!motionPreference.matches && motionChoice !== 'off' && !tour.open) {
  const splash = byId('splash');
  const skip = () => splash.close();
  splash.addEventListener('click', skip);
  splash.addEventListener('animationend', event => {
    if (event.target === splash) skip();
  });
  motionPreference.addEventListener('change', skip);
  // Never leave the board blocked if animations are disabled by the browser.
  const fallback = setTimeout(skip, 3000);
  splash.addEventListener('close', () => {
    clearTimeout(fallback);
    motionPreference.removeEventListener('change', skip);
    splash.remove();
  }, { once: true });
  splash.showModal();
  tumble(splash.querySelector('.splash-cube'));
}
zen.ready();
