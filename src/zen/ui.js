import { COLORS, RECIPES, SIZE } from '../rules.js';
import { LEVEL_SIZE, WORLDS } from '../solo.js';
import { advance, checkpoint, idleHint, stepCount } from './lesson.js';
import { finishIntro, openingStep, readHints, saveHints, saveStep } from './preferences.js';
import { recipeText, requirement } from './hints.js';
import './zen.css';

const el = id => document.getElementById(id);
const visible = () => !document.hidden && !document.querySelector('dialog[open]');
const world = level => WORLDS[(level - 1) % WORLDS.length];

export function setupZen({ inZen, busy, load, refresh, setStatus, ticks, drawing, cancelGesture }) {
  const options = new URLSearchParams(location.search);
  const enabled = key => options.get(key) !== 'off';
  const available = () => enabled('zen') && inZen() &&
    (!location.search || !new URLSearchParams(location.search).has('room'));
  const hints = el('zen-hints');
  const layout = document.querySelector('.game-layout');
  const touch = matchMedia('(pointer: coarse)');
  let lesson = null;
  let replay = false;
  let pending = enabled('lesson') && available() ? openingStep() : null;
  let idleTimer, levelTimer, completedLevel, feedback;
  hints.value = readHints();
  hints.onchange = () => saveHints(hints.value);
  el('zen-pad').checked = true;
  el('zen-pad').onchange = refresh;
  touch.addEventListener('change', refresh);
  for (const recipe of RECIPES) {
    const line = document.createElement('p');
    line.textContent = recipeText(recipe);
    el('help-recipes').append(line);
  }

  function start(step, isReplay) {
    replay = isReplay;
    lesson = checkpoint(step);
    load(lesson);
  }

  function exit() {
    if (lesson && !replay && lesson.phase !== 'done') finishIntro('skipped');
    pending = lesson = null;
  }

  function reset() {
    clearTimeout(idleTimer);
    clearTimeout(levelTimer);
    feedback = completedLevel = null;
    cancelGesture();
    drawing.drawHints([]);
  }

  function resumeZen() {
    exit();
    load();
  }

  el('practice-replay').onclick = () => {
    if (!available() || busy() || lesson) return;
    el('help').close();
    start(0, true);
  };
  el('skip-practice').onclick = resumeZen;
  el('play-zen').onclick = resumeZen;
  el('reset-step').onclick = () => {
    if (lesson && !busy()) start(lesson.step, replay);
  };

  function scheduleHint() {
    clearTimeout(idleTimer);
    if (!lesson || lesson.phase === 'done' || busy() || !visible()) return;
    idleTimer = setTimeout(() => {
      if (lesson && visible() && !busy()) setStatus(idleHint(lesson));
    }, 4000);
  }

  function visibilityChanged() {
    cancelGesture();
    clearTimeout(idleTimer);
    if (lesson && (el('lobby').open || !available())) return resumeZen();
    if (!visible()) {
      drawing.drawHints([]);
      return;
    }
    if (pending !== null && available() && !busy()) {
      const step = pending;
      pending = null;
      start(step, false);
    } else if (available() || layout.classList.contains('zen')) refresh();
  }

  // Observe native dialogs (including the splash and existing tutorial) so
  // nothing has to hook the lobby, its transport, or any dialog's close button.
  function ready() {
    const menus = new MutationObserver(visibilityChanged);
    for (const dialog of document.querySelectorAll('dialog')) menus.observe(dialog, { attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', visibilityChanged);
    document.addEventListener('focusin', scheduleHint);
    window.addEventListener('popstate', visibilityChanged);
    visibilityChanged();
  }

  function landed(next, direction) {
    const prior = lesson.step;
    lesson = advance(lesson, next, direction);
    if (!replay) {
      if (lesson.phase === 'done') finishIntro('completed');
      else if (lesson.step !== prior) saveStep(lesson.step);
    }
    return lesson;
  }

  function scored(before, next, earned, debut) {
    feedback = earned;
    if (debut) feedback += ` · ${debut.name} unlocked`;
    if (next.level > before.level) {
      completedLevel = before.level;
      clearTimeout(levelTimer);
      levelTimer = setTimeout(() => {
        completedLevel = null;
        refresh();
      }, 1500);
    }
  }

  function goal(player) {
    const max = lesson ? stepCount : LEVEL_SIZE;
    const count = lesson ? lesson.step + 1 : completedLevel ? max : player.total % max;
    const title = lesson ? 'Practice' : world(completedLevel || player.level);
    const label = `${title} · ${count}/${max}${lesson ? '' : ' matches'}${completedLevel ? ' ✓' : ''}`;
    const meter = el('zen-goal');
    meter.setAttribute('aria-label', title);
    meter.setAttribute('aria-valuenow', String(count));
    meter.setAttribute('aria-valuemax', String(max));
    meter.setAttribute('aria-valuetext', completedLevel ? `${title} complete` : label);
    meter.classList.toggle('complete', Boolean(completedLevel));
    el('zen-count').textContent = label;
    ticks('zen-ticks', max, count);
  }

  function guidance(board, player, moves, flip) {
    if (lesson) return lesson.prompt;
    if (feedback) return feedback;
    const tile = player.moves && player.event === null && board[player.y * SIZE + player.x];
    if (flip?.willScore) {
      return tile?.kind === 'mix' ? `Flip for ${requirement(tile)}` :
        `${COLORS[player.faces.bottom].name} underneath · Flip to match on top.`;
    }
    if (tile?.kind) return requirement(tile);
    const blend = moves.find(m => m.kind === 'mix' && m.willScore);
    if (blend && showMoves()) return recipeText(RECIPES.find(r => r.face === blend.bottom));
    return 'Match solid tiles with the top face.';
  }

  const showMoves = () => enabled('hints') && hints.value !== 'off';

  function render({ board, player, playable, moves, flip }) {
    const zen = available();
    const teaching = Boolean(zen && lesson);
    const hud = zen && (teaching || enabled('goal'));
    const done = lesson?.phase === 'done';
    layout.classList.toggle('zen', hud);
    layout.classList.toggle('teaching', teaching);
    layout.classList.toggle('show-lab', hud && !teaching && player.level >= 2);
    layout.classList.toggle('compact-pad', zen && touch.matches && !el('zen-pad').checked);
    el('zen-pad-setting').hidden = !zen || !touch.matches;
    el('zen-hints-setting').hidden = !zen || !enabled('hints');
    el('practice-help').hidden = !zen || teaching || !enabled('lesson');
    el('practice-replay').disabled = busy();
    el('zen-goal').hidden = !hud;
    el('practice-actions').hidden = !teaching;
    if (!zen) {
      drawing.drawHints([]);
      return;
    }
    if (hud) {
      el('mode-label').textContent = teaching ? 'Learn' : `Level ${player.level}`;
      goal(player);
    }
    if (teaching) {
      el('skip-practice').hidden = done;
      el('play-zen').hidden = !done;
      el('reset-step').hidden = done ? !lesson.offerFlip : lesson.phase === 'start';
      el('reset-step').disabled = busy();
      el('reset-step').textContent = done ? 'Try Flip' : 'Reset step';
      if (lesson.feedback && lesson.phase === 'start') el('face-status').textContent = lesson.feedback;
      if (lesson.phase === 'flip') el('face-status').textContent = 'Flip costs one charge · F or Flip';
      if (done) el('face-status').textContent = lesson.offerFlip ? 'Iris matched! Want to try Flip?' : 'Iris matched on top!';
    } else if (player.level === 2 && !player.blends && !completedLevel) {
      el('face-status').textContent = 'Stripes use the bottom face · Recipes in Help';
    }
    clearTimeout(idleTimer);
    if (!playable || busy() || pending !== null || !visible()) {
      drawing.drawHints([]);
      return;
    }
    setStatus(guidance(board, player, moves, flip));
    const shown = showMoves() ? moves.filter(m => hints.value === 'guided' || m.willScore) : [];
    const highlight = lesson?.phase === 'retry' ? lesson.origin : lesson?.target;
    drawing.drawHints(done ? [] : shown, done ? null : board[highlight]);
    scheduleHint();
  }

  return {
    available, ready, render, reset, exit, landed, scored,
    get teaching() { return Boolean(lesson); },
    get done() { return lesson?.phase === 'done'; },
    get canPreview() { return available() && showMoves() && visible() && !busy() && !this.done; },
    activity() { clearTimeout(idleTimer); },
    scheduleHint,
  };
}
