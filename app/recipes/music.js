// The `music` helper for widgets and recipes: note names, chords and frequencies.
(function (root) {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const CHORDS = [['major', [0, 4, 7]], ['minor', [0, 3, 7]], ['diminished', [0, 3, 6]], ['augmented', [0, 4, 8]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]],
    ['7', [0, 4, 7, 10]], ['major 7', [0, 4, 7, 11]], ['minor 7', [0, 3, 7, 10]]];
  const pc = midi => ((Math.round(midi) % 12) + 12) % 12;
  const noteName = midi => NAMES[pc(midi)] + (Math.floor(Math.round(midi) / 12) - 1);
  const freq = midi => 440 * 2 ** ((midi - 69) / 12);
  const toNote = hz => { const exact = 69 + 12 * Math.log2(hz / 440), midi = Math.round(exact); return { midi, note: noteName(midi), cents: Math.round((exact - midi) * 100) || 0 }; };
  // midis: the keys held down. 'C major', or 'C major over E' when another note is lowest; '' when it is no chord I know.
  function chordName(midis) {
    const low = [...midis].sort((a, b) => a - b), has = [...new Set(low.map(pc))];
    if (has.length < 3) return '';
    for (const base of [pc(low[0]), ...has]) {
      const shape = has.map(n => (n - base + 12) % 12).sort((a, b) => a - b).join();
      const found = CHORDS.find(c => c[1].join() === shape);
      if (found) return `${NAMES[base]} ${found[0]}${base === pc(low[0]) ? '' : ` over ${NAMES[pc(low[0])]}`}`;
    }
    return '';
  }
  const api = { NAMES, noteName, chordName, freq, toNote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.music = api;
})(this);
