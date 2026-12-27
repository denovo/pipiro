// Two-bar rhythm cells, in eighth notes. Half slots are sixteenth-note pickups.
// Bass pairs give the onset and interval above the current bass root.
export const grooves = [
  {
    name: 'Guava Shade', bpm: 94, meter: 8, voice: 'nylon', comp: 'keys',
    chords: [
      [41, 52, 57, 60, 67], [40, 50, 56, 60, 65],
      [33, 48, 55, 59, 64], [38, 48, 54, 57, 64],
      [43, 53, 58, 62, 69], [36, 52, 58, 62, 69],
      [41, 50, 57, 60, 67], [36, 52, 58, 62, 67],
    ],
    phrases: [
      [0,69,72,0,0,67,0,64, 0,65,0,68,0,0,0,0],
      [0,0,64,67,0,71,0,0, 69,0,66,0,64,0,0,62],
      [0,65,0,69,70,0,0,0, 0,67,0,64,0,62,64,0],
      [65,0,0,0,69,0,67,0, 0,0,62,0,64,0,0,0],
    ],
    rhythm: {
      bass: [[0,0],[3,0],[4,7],[7,7], [8,0],[12,7],[15,0]],
      chords: [0,3,6, 9,11,14], kick: [0,4,8,12], rim: [3,6,9,12,14],
      shaker: [1,3,5,7, 9,11,13,15],
    },
  },
  {
    name: 'Palm Radio', bpm: 98, meter: 8, voice: 'mallet', comp: 'nylon',
    chords: [
      [38, 53, 60, 64, 69], [43, 55, 59, 64, 69],
      [36, 52, 59, 62, 67], [33, 52, 55, 60, 64],
      [38, 53, 57, 60, 64], [40, 55, 59, 62, 66],
      [41, 52, 57, 60, 67], [43, 53, 59, 64, 69],
    ],
    phrases: [
      [69,0,0,72,0,0,69,0, 0,67,0,0,64,0,0,0],
      [0,67,0,0,71,72,0,0, 0,0,69,0,0,64,0,67],
      [0,0,65,0,69,0,0,72, 0,71,0,67,0,0,0,0],
      [0,64,65,0,0,69,0,0, 0,0,67,0,62,0,0,0],
    ],
    rhythm: {
      bass: [[0,0],[2.5,7],[5,12],[7,7], [8,0],[11,7],[13.5,0]],
      chords: [1.5,3,5.5,7, 9,11.5,13,15], kick: [0,3.5,5,8,11,13.5],
      rim: [2,6,10,14], drum: [3,6.5,9.5,12,15.5],
      shaker: [0,1,2.5,3,4,5,6.5,7, 8,9,10.5,11,12,13,14,15],
    },
  },
  {
    name: 'Side Street', bpm: 104, meter: 8, voice: 'clav', comp: 'keys',
    chords: [
      [40, 50, 56, 59, 66], [33, 49, 55, 59, 66],
      [40, 50, 56, 59, 66], [38, 54, 57, 61, 64],
      [37, 52, 56, 59, 64], [42, 52, 57, 61, 68],
      [33, 49, 56, 59, 64], [35, 51, 57, 61, 68],
    ],
    phrases: [
      [0,0,64,0,68,0,0,71, 0,0,67,0,66,64,0,0],
      [0,0,64,0,0,68,71,0, 0,69,0,0,66,0,0,0],
      [0,64,0,0,68,0,71,0, 73,0,0,69,0,0,66,0],
      [0,0,64,0,61,0,0,64, 0,63,0,0,66,0,0,0],
    ],
    rhythm: {
      bass: [[0,0],[1.5,12],[3.5,7],[5,0],[6.5,12], [8,0],[10.5,7],[12,12],[15,7]],
      chords: [.5,3,6, 8.5,11.5,14.5], kick: [0,3.5,5,8,10.5,12],
      rim: [2,6,10,14], shaker: [1,2.5,3,5,7, 9,11,12.5,13,15,15.5],
    },
  },
  {
    name: 'Blue Veranda', bpm: 84, meter: 8, voice: 'keys', comp: 'nylon',
    chords: [
      [34, 50, 57, 60, 65], [43, 53, 58, 62, 69],
      [36, 51, 58, 62, 67], [41, 51, 57, 62, 67],
      [39, 50, 55, 58, 65], [38, 53, 57, 60, 65],
      [36, 51, 55, 58, 62], [41, 51, 57, 60, 67],
    ],
    phrases: [
      [0,0,65,0,0,62,0,60, 0,0,58,0,0,0,62,0],
      [0,63,0,67,0,0,0,0, 0,0,65,0,62,0,60,0],
      [0,0,67,0,0,65,0,0, 0,64,0,65,0,0,60,0],
      [0,0,58,0,62,63,0,0, 0,60,0,0,57,0,0,0],
    ],
    rhythm: {
      bass: [[0,0],[4,7],[7,7], [8,0],[11,0],[12,7]],
      chords: [0,3,5, 8,10,13,15], kick: [0,4,8,12], rim: [2,5,9,12,15],
      shaker: [1,3,5,7, 9,11,13,15],
    },
  },
  {
    name: 'Tide Pool', bpm: 126, meter: 12, voice: 'wood', comp: 'clav',
    chords: [
      [33, 52, 55, 60, 64], [36, 52, 55, 59, 64],
      [38, 54, 57, 60, 64], [43, 55, 59, 62, 69],
      [40, 50, 55, 59, 64], [33, 52, 55, 60, 67],
      [41, 52, 57, 60, 67], [40, 50, 55, 59, 64],
    ],
    phrases: [
      [0,0,64,67,0,0,0,0,69,0,0,0, 0,67,0,0,0,64,0,0,0,62,0,0],
      [0,0,66,0,0,69,0,0,0,72,0,0, 71,0,0,0,0,67,0,0,0,0,0,0],
      [0,64,0,0,0,62,0,0,59,0,0,0, 0,0,60,64,0,0,0,0,67,0,0,0],
      [69,0,0,0,0,67,0,0,0,64,0,0, 0,0,62,0,0,59,0,0,0,0,0,0],
    ],
    rhythm: {
      bass: [[0,0],[5,7],[7,12],[10,7], [12,0],[15,7],[20,0],[23,7]],
      chords: [2,4,8,11, 14,17,19,22], kick: [0,6,12,18],
      rim: [3,9,15,21], drum: [2,5,7,10,14,16,20,23],
      shaker: [0,2,4,5,7,9,11, 12,14,16,17,19,21,23],
    },
  },
];

export function arrangeGroove(track, bar, add) {
  const { meter, chords, phrases, rhythm, voice, comp } = track;
  const [root, ...tones] = chords[bar % 8];
  const start = bar * meter;
  const half = (bar % 2) * meter;
  const reprise = bar >= 8;
  const phrase = phrases[Math.floor(bar / 2) % 4];
  const beat = 30 / track.bpm;
  const inBar = slot => slot >= half && slot < half + meter;
  const at = slot => start + slot - half;

  for (let i = 0; i < meter; i++) {
    const note = phrase[half + i];
    if (note) add(start + i, note, voice, .17, voice === 'clav' ? .43 : .91);
  }
  for (const [slot, interval] of rhythm.bass) {
    if (!inBar(slot)) continue;
    add(at(slot), root + interval, 'bass', slot === half ? .23 : .16, beat * (interval ? 1.1 : 2.3));
  }
  for (const slot of rhythm.chords.filter(inBar)) {
    const voicing = reprise ? tones.slice(1) : tones.slice(0, 3);
    voicing.forEach((note, i) => add(at(slot) + i * .035, note, comp, .069, comp === 'keys' ? .88 : .49));
  }
  // Answer the lead on the second pass, then clear the last bar for the handover.
  if (reprise && bar % 2 && bar < 15) {
    for (const i of [meter - 3, meter - 1]) {
      if (!phrase[half + i]) add(start + i, tones[i === meter - 1 ? 2 : 3], 'glass', .09, .62);
    }
  }
  if (bar === 15) return;
  for (const slot of rhythm.kick.filter(inBar)) add(at(slot), 35, 'kick', .19, .26);
  for (const slot of rhythm.rim.filter(inBar)) add(at(slot) + .03, 83, 'rim', .063, .065);
  for (const slot of rhythm.shaker.filter(inBar)) add(at(slot), 0, 'shaker', slot % 2 ? .09 : .05, .085);
  for (const slot of rhythm.drum?.filter(inBar) ?? []) {
    add(at(slot), slot % 2 ? 55 : 50, 'drum', .11, .21);
  }
}
