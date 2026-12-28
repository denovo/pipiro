import './arena.css';
import { VERSION, compareState, SIZE } from './contract.js';
import { createDice, identities, symbol } from './dice.js';
import { bindInput } from './input.js';
import { modes } from './registry.js';

const get = id => document.getElementById(`arena-${id}`);
const race = { title: 'Race', description: 'Score the most points on matching boards in 75 seconds.' };
const catalog = { race, ...modes };
const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const dialog = document.getElementById('lobby');
const surface = document.getElementById('shared-arena');
const button = (title, onClick, style = 'primary-button') => {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = style;
  element.textContent = title;
  element.onclick = onClick;
  return element;
};

export function setupArena({ send, suspend, leave, settings, sound, enterOnRoll }) {
  let lobby, state, view, input, dice, frameId, received, syncing, lastAnnounced, lastClock;
  const root = get('mode');
  const serverNow = () => state.now + performance.now() - received;
  const playable = () => state?.phase === 'playing' && !document.hidden && !syncing && serverNow() < state.endsAt;
  const ready = button('Ready', () => send({
    type: 'arenaReady', revision: lobby.revision, ready: !lobby.ready[lobby.seat],
  }));
  const start = button('', () => send({ type: 'arenaStart', revision: lobby.revision, round: state?.round ?? 0 }));
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const cog = get('settings');
  cog.append(document.querySelector('#open-settings svg').cloneNode(true));
  cog.onclick = () => document.getElementById('settings').showModal();
  get('back').onclick = leave;

  for (const [id, { title, description }] of Object.entries(catalog)) {
    const choice = button('', () => send({ type: 'arenaSelect', mode: id, revision: lobby.revision }), 'arena-choice');
    const label = document.createElement('strong');
    label.textContent = title;
    choice.append(label, description);
    choice.dataset.mode = id;
    get('choices').append(choice);
  }

  function renderLobby() {
    if (lobby.computer) {
      get('rematch').hidden = !state?.result;
      if (state?.result) {
        text(start, 'Rematch');
        start.hidden = false;
        get('rematch').replaceChildren(start);
      }
      return;
    }
    const { seat, mode, ready: flags, availableModes, seats } = lobby;
    const selected = catalog[mode];
    const paired = seats.length === 2;
    const enabled = availableModes.includes(mode);
    const choosing = !state && availableModes.length > 1 && seat === 0;
    get('choices').hidden = !choosing;
    for (const choice of get('choices').children) {
      choice.hidden = !availableModes.includes(choice.dataset.mode);
      choice.setAttribute('aria-pressed', String(choice.dataset.mode === mode));
    }
    get('brief').hidden = !!state || (!paired && !lobby.fallback) || (mode === 'race' && choosing);
    get('brief').querySelector('h3').hidden = choosing;
    text(get('brief').querySelector('h3'), selected.title);
    text(get('brief').querySelector('p'), lobby.fallback
      ? 'That game isn’t available for both players. You can play Race together.'
      : [selected.rules, !choosing && selected.description].filter(Boolean).join(' '));
    get('seats').replaceChildren();
    if (mode !== 'race') {
      for (const i of [seat, 1 - seat]) {
        const chip = document.createElement('span');
        chip.style.color = identities[i].paint;
        chip.append(symbol(i), `${i === seat ? 'You' : 'Friend'} · ${identities[i].name}`);
        get('seats').append(chip);
      }
    }
    get('consent').hidden = !!state || mode === 'race' || !paired;
    get('rematch').hidden = !state?.result || !paired;
    const target = state ? get('rematch') : get('consent');
    if (ready.parentNode !== target || start.parentNode !== target) target.append(message, ready, start);
    const both = flags.every(Boolean);
    text(message, !enabled ? 'This game is unavailable. Start a new room to play Race.'
      : both ? (seat ? 'Ready · Waiting for host' : 'Both ready')
        : flags[seat] ? 'Waiting for your friend' : flags[1 - seat] ? 'Friend is ready' : 'Ready to play?');
    ready.hidden = !enabled || (!seat && both);
    ready.className = flags[seat] ? 'secondary-button' : 'primary-button';
    text(ready, flags[seat] ? 'Not ready' : state ? 'Ready again' : 'Ready');
    start.hidden = !enabled || seat !== 0 || !both;
    text(start, state ? 'Start rematch' : `Start ${selected.title}`);
    if (!start.hidden && document.activeElement === ready) start.focus();
  }

  function announce(value, force = false) {
    const time = performance.now();
    if (force || time - lastAnnounced > 550) {
      text(get('live'), value);
      lastAnnounced = time;
    }
  }

  function sync() {
    input.clear();
    syncing = performance.now();
    send({ type: 'arenaSync' });
  }
  function visibility() {
    if (!state) return;
    input.clear();
    if (!document.hidden) sync();
  }
  function frame(time) {
    const now = serverNow();
    const countdown = state.phase === 'countdown';
    const seconds = Math.max(0, Math.ceil(((countdown ? state.startsAt : state.endsAt) - now) / 1000));
    if (!document.hidden && !state.result &&
      (syncing ? time - syncing > 4000 : input.stale(time) || (seconds === 0 && time - received > 1000))) sync();
    const stamp = `${state.phase}:${seconds}:${!!syncing}`;
    if (stamp !== lastClock) {
      lastClock = stamp;
      text(get('clock'), state.result ? 'End' : countdown ? String(seconds || 'Go') :
        `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
      const last = !countdown && !state.result && seconds <= 10;
      surface.classList.toggle('last-ten', last);
      text(get('title'), last ? 'Final 10' : catalog[state.mode].title);
      const status = syncing ? 'Syncing board…' : countdown ? 'Get ready · Roll when the clock starts' :
        seconds === 0 ? 'Time’s up · Checking result…' : '';
      text(get('status'), status);
      surface.classList.toggle('arena-busy', !!status);
      get('pad').inert = !playable();
      if (countdown) announce(`Get ready. ${seconds || 'Go'}`, true);
      else if (last && seconds === 10) announce('Ten seconds left', true);
    }
    dice.frame(time);
    if (!state.result) frameId = requestAnimationFrame(frame);
  }

  function scores() {
    const { seat, mode, result } = state;
    const rival = lobby.computer ?? 'Friend';
    const counts = modes[mode].totals(state.state);
    const you = counts[seat], friend = counts[1 - seat];
    for (const [name, i] of [['you', seat], ['friend', 1 - seat]]) {
      const block = get(name);
      const identity = identities[i];
      block.style.setProperty('--seat', identity.paint);
      const label = name === 'you' ? 'You' : rival;
      if (!block.children.length) block.append(document.createElement('span'), document.createElement('strong'));
      if (block.dataset.seat !== String(i) || block.firstChild.textContent !== label) {
        block.dataset.seat = i;
        block.firstChild.replaceChildren(symbol(i), label);
      }
      text(block.lastChild, String(counts[i]));
      block.setAttribute('aria-label', `${label}, ${identity.name}, ${counts[i]}`);
      const bar = get('bar').children[Number(i !== seat)];
      bar.style.backgroundColor = identity.paint;
      bar.style.width = `${counts[i] * 100 / (SIZE * SIZE)}%`;
    }
    get('bar').hidden = mode !== 'paint';
    get('result').hidden = !result;
    get('controls').hidden = !!result;
    if (!result) return;
    const left = result.reason === 'left';
    const won = result.winner === seat;
    const label = left ? 'Friend left' : result.winner === null ? 'Draw' : won ? 'You win' : `${rival} wins`;
    const score = won ? `${you}–${friend}` : `${friend}–${you}`;
    text(get('outcome'), left ? label : `${label} · ${score}`);
    text(get('totals'), left ? 'Round cancelled' : `You ${you} · ${rival} ${friend}`);
    if (!document.querySelector('dialog[open]')) get('outcome').focus({ preventScroll: true });
    announce(get('outcome').textContent, true);
  }

  function unmount() {
    cancelAnimationFrame(frameId);
    input?.destroy();
    view?.destroy();
    root.replaceChildren();
    for (const id of ['live', 'status', 'outcome', 'totals']) text(get(id), '');
    for (const animation of surface.getAnimations({ subtree: true })) animation.cancel();
    view = input = dice = state = syncing = lastClock = null;
  }

  function onState(next) {
    if (next.version !== VERSION || !Object.hasOwn(modes, next.mode) || next.code !== lobby?.code) return;
    const order = compareState(next, state);
    if (order < 0 || (!order && (!syncing || next.now < state.now))) return;
    const fresh = state?.round !== next.round;
    const recovering = !!syncing || document.hidden || (!fresh && next.seq > state.seq + 1);
    const changedPhase = fresh || state.phase !== next.phase;
    if (fresh) {
      unmount();
      suspend();
      surface.hidden = cog.hidden = false;
      document.documentElement.classList.add('arena-open');
      if (dialog.open) dialog.close();
      surface.focus({ preventScroll: true });
      lastAnnounced = -Infinity;
      state = next;
      received = performance.now();
      input = bindInput({ surface, pad: get('pad'), current: () => state, playable, send, enterOnRoll });
      dice = createDice(root, settings);
      const { mount, rules, description } = catalog[next.mode];
      text(get('help'), `${rules} ${description} Swipe, tap a neighbouring tile or use the arrows. Time keeps running.`);
      view = mount({ root, send: input.act, serverNow, settings, renderDice: dice.renderDice, announce, rival: lobby.computer });
    }
    received = performance.now();
    syncing = null;
    state = recovering || !order ? { ...next, events: [] } : next;
    input.ack(state.ack[state.seat], state.state.players[state.seat].moves);
    sound.gameplay(state.phase === 'playing');
    if (settings().sound) modes[state.mode].feedback?.(sound, state);
    scores();
    if (changedPhase) renderLobby();
    view.render(state);
    if (recovering || state.result) dice.snap();
    cancelAnimationFrame(frameId);
    frame(received);
  }

  document.addEventListener('visibilitychange', visibility);
  return {
    capabilities: Object.keys(modes).length ? { arenaVersion: VERSION, modes: Object.keys(modes) } : {},
    get active() { return !!state; },
    get finished() { return !!state?.result; },
    get mode() { return lobby?.mode ?? 'race'; },
    get title() { return catalog[lobby?.mode ?? 'race'].title; },
    onState,
    onLobby(next) {
      if (!Object.hasOwn(catalog, next.mode) || next.revision < lobby?.revision) return;
      lobby = next;
      renderLobby();
    },
    reset() {
      unmount();
      lobby = null;
      surface.hidden = cog.hidden = get('choices').hidden = get('brief').hidden = get('consent').hidden = true;
      document.documentElement.classList.remove('arena-open');
    },
  };
}
