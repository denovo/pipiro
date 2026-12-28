import { grooves, arrangeGroove } from './grooves.js';

// Each score uses eighth-note slots. The lead phrases span two bars, while
// the bass and chord voicings move underneath them every bar.
export const tracks = [
  {
    name: 'Pocket Parade', bpm: 96, meter: 7, voice: 'wood',
    chords: [
      [38, 54, 57, 61, 64], [43, 54, 57, 59, 62],
      [35, 50, 54, 57, 61], [40, 52, 55, 59, 62],
      [43, 50, 54, 57, 59], [42, 52, 57, 61, 64],
      [40, 50, 55, 59, 62], [33, 52, 55, 59, 62],
    ],
    phrases: [
      [69,0,66,0,62,64,0, 0,66,0,71,0,69,0],
      [0,62,0,66,69,0,0, 67,0,64,0,0,59,0],
      [71,0,69,66,0,62,0, 0,64,0,69,0,73,0],
      [0,71,0,67,0,64,0, 62,0,0,0,64,0,0],
    ],
    bass: [0, 4], keys: [2, 5], taps: [0, 3, 5],
  },
  {
    name: 'Window Seat', bpm: 82, meter: 8, voice: 'keys',
    chords: [
      [43, 54, 57, 59, 62], [42, 52, 57, 61, 64],
      [40, 50, 55, 59, 66], [33, 52, 55, 59, 62],
      [38, 54, 57, 61, 64], [35, 50, 54, 57, 61],
      [40, 50, 55, 59, 62], [33, 52, 55, 59, 61],
    ],
    phrases: [
      [0,0,71,0,0,69,66,0, 0,0,64,0,0,0,0,0],
      [0,59,62,0,0,66,0,0, 64,0,0,0,0,0,62,0],
      [0,0,66,0,69,0,0,73, 0,71,0,0,0,0,0,0],
      [67,0,0,0,66,0,64,0, 0,0,0,61,0,0,0,0],
    ],
    bass: [0, 5], keys: [0, 3], taps: [2, 6],
  },
  {
    name: 'Paper Satellites', bpm: 88, meter: 6, voice: 'glass',
    chords: [
      [35, 54, 57, 61, 62], [38, 54, 57, 61, 64],
      [43, 55, 59, 62, 66], [33, 52, 57, 59, 62],
      [42, 52, 57, 61, 64], [43, 54, 59, 62, 69],
      [40, 55, 59, 62, 66], [33, 52, 55, 59, 64],
    ],
    phrases: [
      [66,0,0,61,62,0, 0,69,0,0,0,0],
      [0,67,0,71,0,0, 69,0,64,0,0,0],
      [0,61,64,0,0,69, 0,0,71,0,66,0],
      [64,0,0,0,62,0, 0,59,0,0,0,61],
    ],
    bass: [0], keys: [1, 4], taps: [0, 2, 4],
  },
  ...grooves,
];

export function score(track) {
  const { bpm, meter, chords, phrases, voice, bass, keys, taps } = track;
  const step = 30 / bpm;
  const events = [];
  function add(slot, pitch, instrument, gain, length) {
    events.push({ time: slot * step, pitch, instrument, gain, length });
  }
  for (let bar = 0; bar < 16; bar++) {
    if (track.rhythm) {
      arrangeGroove(track, bar, add);
      continue;
    }
    const offset = bar * meter;
    const [root, ...chord] = chords[bar % 8];
    const phrase = phrases[Math.floor(bar / 2) % 4];
    const second = bar >= 8;
    for (let i = 0; i < meter; i++) {
      const at = offset + i;
      const pitch = phrase[(bar % 2) * meter + i];
      if (pitch) add(at, pitch, voice, i === 0 ? .21 : .17, voice === 'wood' ? .68 : 1.18);
      if (bass.includes(i)) add(at, root + (i ? 7 : 0), 'bass', i ? .12 : .23, .92);
      if (keys.includes(i)) {
        // Stagger the chord, leaving space for a little answering line on the reprise.
        const tones = voice === 'glass' ? [chord[i === 1 ? 0 : 2]] : chord.slice(0, 3);
        tones.forEach((note, n) => add(at + n * .045, note, 'keys', .066, 1.28));
      }
      if (taps.includes(i) && bar !== 15) add(at, i ? 79 : 74, 'tick', .044, .085);
      if (second && !pitch && at % 3 === 1 && bar < 15) {
        add(at, chord[3], voice === 'wood' ? 'glass' : 'wood', .105, .76);
      }
    }
  }
  return { events: events.sort((a, b) => a.time - b.time), duration: 16 * step * meter };
}

export function instruments(context, output) {
  const waves = {};
  for (const [name, partials] of Object.entries({
    bass: [1, .32, .11], keys: [1, .19, .06], glass: [1, .07, 0, .14],
    wood: [1, .04, .23, .1], tick: [1, .3, .38],
    nylon: [1, .46, .19, .045, .08], mallet: [1, .03, .02, .22, 0, .045],
    clav: [1, .26, .36, .1, .14, .04], kick: [1, .12], drum: [1, .14, .23],
    rim: [1, 0, .41, .02, .29, 0, .14],
  })) {
    waves[name] = context.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]));
  }
  // A single, soft reflection gives the short notes some space.
  const echo = context.createDelay();
  echo.delayTime.value = .215;
  const wet = context.createGain();
  wet.gain.value = .115;
  echo.connect(wet).connect(output);
  // Reuse one short, high-passed noise burst for the shaker.
  let shaker;
  function shake() {
    if (!shaker) {
      shaker = context.createBuffer(1, Math.ceil(context.sampleRate * .1), context.sampleRate);
      const samples = shaker.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < samples.length; i++) {
        const noise = Math.random() - .5;
        samples[i] = noise - previous;
        previous = noise;
      }
    }
    const source = context.createBufferSource();
    source.buffer = shaker;
    return source;
  }
  return ({ instrument, pitch, gain, length }, at) => {
    const source = instrument === 'shaker' ? shake() : context.createOscillator();
    if (instrument !== 'shaker') {
      source.setPeriodicWave(waves[instrument]);
      const hz = 440 * 2 ** ((pitch - 69) / 12);
      const bend = instrument === 'kick' ? 2.6 : instrument === 'drum' ? 1.24 : 1;
      source.frequency.setValueAtTime(hz * bend, at);
      if (bend !== 1) source.frequency.exponentialRampToValueAtTime(hz, at + .055);
    }
    const envelope = context.createGain();
    const attack = instrument === 'keys' ? .032 : .005;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain, at + attack);
    envelope.gain.exponentialRampToValueAtTime(gain * .18, at + length * .48);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + length);
    source.connect(envelope).connect(output);
    if (!['bass', 'kick', 'shaker', 'rim', 'drum'].includes(instrument)) envelope.connect(echo);
    source.start(at);
    source.stop(at + length + .01);
  };
}

const historyKey = 'pipiro-music-history';

function shuffledTracks() {
  let history;
  try {
    history = JSON.parse(localStorage.getItem(historyKey));
  } catch { /* Storage may be unavailable. */ }
  let opener, last = history?.last, previousOpener = history?.opener;
  const remaining = new Set();

  return () => {
    const newRound = !remaining.size;
    if (newRound) tracks.forEach(track => remaining.add(track));
    const choices = [...remaining].filter(track =>
      track.name !== last && (!newRound || track.name !== previousOpener));
    const pool = choices.length ? choices : [...remaining];
    const track = pool[Math.floor(Math.random() * pool.length)];
    remaining.delete(track);
    if (newRound) previousOpener = track.name;
    opener ??= track.name;
    last = track.name;
    try {
      localStorage.setItem(historyKey, JSON.stringify({ opener, last }));
    } catch { /* Keep shuffling in memory. */ }
    return track;
  };
}

export function createPlaylist(context, onTrack) {
  const bus = context.createGain();
  bus.gain.value = 0;
  bus.connect(context.destination);
  const play = instruments(context, bus);
  const pickTrack = shuffledTracks();
  let track, sheet, cursor, start, timer, position = 0;
  let announcement;

  // Notes are queued ahead of time. Keep the visual change on the audio clock.
  function announce() {
    if (context.currentTime < start) {
      announcement = requestAnimationFrame(announce);
      return;
    }
    announcement = null;
    onTrack(track.name);
  }

  function next() {
    track = pickTrack();
    sheet = score(track);
    cursor = 0;
    announce();
  }

  // Schedule against the audio clock, independent of board rendering.
  function schedule() {
    const now = context.currentTime;
    const until = now + .18;
    while (true) {
      const event = sheet.events[cursor];
      if (!event) {
        if (start + sheet.duration > until) break;
        start += sheet.duration;
        next();
      } else {
        const at = start + event.time;
        if (at > until) break;
        if (at >= now) play(event, at);
        cursor++;
      }
    }
  }

  return playing => {
    if (playing === Boolean(timer)) return;
    const now = context.currentTime;
    // Music peaks well below the effects bus, even when a chord and bass coincide.
    bus.gain.setTargetAtTime(playing ? .055 : 0, now, playing ? .16 : .025);
    if (playing) {
      start = now + .05 - position;
      if (!track) next();
      else if (announcement != null) announce();
      schedule();
      timer = setInterval(schedule, 75);
    } else {
      clearInterval(timer);
      timer = null;
      // Retain the pending announcement if paused during the lookahead window.
      if (announcement != null) cancelAnimationFrame(announcement);
      position = now - start;
    }
  };
}
