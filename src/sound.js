import { RECIPES } from './rules.js';
import { createPlaylist } from './music.js';

// A pentatonic scale keeps overlapping notes in tune during fast runs.
const notes = { coral: 294, gold: 330, leaf: 370, aqua: 440, iris: 494, orchid: 587 };
const key = 'pipiro-sound';
const musicKey = 'pipiro-music';

export function setupSound(button, musicButton, onTrackChange) {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  let context, output, playlist, trackName;
  let playing = false;
  let enabled = true;
  let musicEnabled = true;
  try {
    enabled = localStorage.getItem(key) !== 'off';
    musicEnabled = (localStorage.getItem(musicKey) ?? (enabled ? 'on' : 'off')) === 'on';
  } catch { /* Session only. */ }

  function syncMusic() {
    const audible = playing && musicEnabled && !document.hidden && !document.querySelector('dialog[open]');
    if (audible && context && !playlist) {
      playlist = createPlaylist(context, name => {
        if (trackName) onTrackChange();
        trackName = name;
        musicButton.title = `Mute music · ${name}`;
      });
    }
    playlist?.(audible);
    musicButton.title = !musicEnabled ? 'Enable music' : audible && trackName ? `Mute music · ${trackName}` : 'Mute music';
  }

  function sync() {
    button.hidden = !Audio;
    musicButton.hidden = !Audio;
    musicButton.setAttribute('aria-pressed', String(musicEnabled));
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? 'Mute sound effects' : 'Enable sound effects';
    if (output) output.gain.setTargetAtTime(enabled && !document.hidden ? .32 : 0, context.currentTime, .008);
    syncMusic();
  }

  // Safari needs a user gesture to start or resume audio, including after a phone call.
  function unlock() {
    if (!Audio || (!enabled && !musicEnabled) || document.hidden) return;
    try {
      if (!context) {
        context = new Audio({ latencyHint: 'interactive' });
        output = context.createGain();
        output.gain.value = enabled ? .32 : 0;
        output.connect(context.destination);
        syncMusic();
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {
      button.hidden = true;
      musicButton.hidden = true;
    }
  }

  function tone(hz, volume, length, delay = 0, endHz = hz, attack = .008) {
    if (!output || !enabled || document.hidden || context.state !== 'running') return;
    const start = context.currentTime + delay;
    const voice = context.createOscillator();
    const envelope = context.createGain();
    voice.frequency.setValueAtTime(hz, start);
    if (hz !== endHz) voice.frequency.exponentialRampToValueAtTime(endHz, start + length);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
    voice.connect(envelope).connect(output);
    voice.start(start);
    voice.stop(start + length + .01);
  }

  function chime(hz, delay = 0) {
    tone(hz, .19, .58, delay);
    tone(hz * 2, .045, .27, delay);
  }

  sync();
  const menus = new MutationObserver(syncMusic);
  for (const dialog of document.querySelectorAll('dialog')) menus.observe(dialog, { attributeFilter: ['open'] });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('pointerup', unlock, true);
  document.addEventListener('keydown', unlock, true);
  musicButton.addEventListener('click', () => {
    musicEnabled = !musicEnabled;
    if (musicEnabled) unlock();
    sync();
    try { localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off'); } catch { /* Session only. */ }
  });
  button.addEventListener('click', () => {
    enabled = !enabled;
    sync();
    if (enabled) {
      unlock();
      chime(notes.aqua);
    }
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* Session only. */ }
  });

  return {
    gameplay(active) {
      if (playing === active) return;
      playing = active;
      syncMusic();
    },
    start(flipping) {
      unlock();
      if (flipping) tone(294, .105, .36, 0, 880, .085);
    },
    land(before, after) {
      const { event, faces } = after;
      if (!event) {
        // A short, rounded knock with a hint of the upper face's pitch.
        tone(245, .15, .105, 0, 115, .004);
        tone(notes[faces.top], .045, .09);
      } else if (event.kind === 'spin') {
        tone(660, .12, .28, 0, 330, .03);
      } else if (event.kind === 'mix') {
        const { face, tile } = RECIPES[event.recipe];
        chime(notes[face]);
        chime(notes[tile], .055);
        if (event.combo) chime(notes[face] * 2, .12);
      } else {
        chime(notes[event.color]);
      }
      if (after.flow && !before.flow) {
        chime(660, .16);
        chime(880, .25);
      } else if (after.level > before.level) {
        chime(587, .15);
        chime(740, .24);
      }
    },
    finish() {
      chime(440, .1);
      chime(587, .23);
      chime(880, .38);
    },
  };
}
