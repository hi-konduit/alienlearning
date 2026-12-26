// The `music` helper for widgets and recipes: note names, chords, scales, frequencies and an on-screen piano.
(function (root) {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const CHORDS = [['major', [0, 4, 7]], ['minor', [0, 3, 7]], ['diminished', [0, 3, 6]], ['augmented', [0, 4, 8]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]],
    ['7', [0, 4, 7, 10]], ['major 7', [0, 4, 7, 11]], ['minor 7', [0, 3, 7, 10]]];
  // Short names the AI and recipes write, and the chord type each one means.
  const TYPES = { '': 'major', m: 'minor', min: 'minor', maj: 'major', M: 'major', dim: 'diminished', o: 'diminished', aug: 'augmented', '+': 'augmented',
    sus: 'sus4', sus2: 'sus2', sus4: 'sus4', 7: '7', dom7: '7', maj7: 'major 7', M7: 'major 7', m7: 'minor 7', min7: 'minor 7' };
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12], pentatonic: [0, 2, 4, 7, 9, 12],
    blues: [0, 3, 5, 6, 7, 10, 12], dorian: [0, 2, 3, 5, 7, 9, 10, 12], mixolydian: [0, 2, 4, 5, 7, 9, 10, 12],
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  };
  // Other spellings people use, so a flat never becomes null.
  const ALSO = { minor: ['minor', 'min', 'm'], major: ['major', 'maj', 'M'], diminished: ['diminished', 'dim', 'o'], augmented: ['augmented', 'aug', '+'],
    sus2: ['sus2'], sus4: ['sus4', 'sus'], 7: ['7', 'dom7'], 'major 7': ['major 7', 'maj7', 'M7'], 'minor 7': ['minor 7', 'min7', 'm7'] };
  const FLAT = { D: 1, E: 3, G: 6, A: 8, B: 10 };  // these letters have a black key below them
  const BLACK = [1, 3, 6, 8, 10], IS_BLACK = m => BLACK.includes(pc(m));
  const pc = midi => ((Math.round(midi) % 12) + 12) % 12;
  // A number like 60, or a name like 'C4'. null for anything else.
  const key = v => typeof v === 'string' ? midi(v) : typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null;
  // 60 -> 'C4'. A name like 'C4' gives itself back. null when it is not a note.
  const noteName = midi => { const n = key(midi); return n === null ? null : NAMES[pc(n)] + (Math.floor(n / 12) - 1); };
  // 69 -> 440 Hz. A name like 'A4' works too. null when it is not a note.
  const freq = midi => { const n = key(midi); return n === null ? null : 440 * 2 ** ((n - 69) / 12); };
  // 440 -> { midi: 69, note: 'A4', cents: 0 }. null when it is not a frequency.
  const toNote = hz => { if (typeof hz !== 'number' || !(hz > 0) || !Number.isFinite(hz)) return null; const exact = 69 + 12 * Math.log2(hz / 440), midi = Math.round(exact); return { midi, note: noteName(midi), cents: Math.round((exact - midi) * 100) || 0 }; };

  // 'C4' -> 60, 'F#3' -> 54, 'Bb4' -> 70. Only the C of the first octave may be 0 (0..8). null for anything else.
  function midi(name) {
    if (typeof name !== 'string') return null;
    const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*(\d+)\s*$/.exec(name);
    if (!m) return null;
    const oct = Number(m[3]), letter = m[1].toUpperCase();
    if (oct > 8) return null;
    const at = (oct + 1) * 12 + NAMES.indexOf(letter) + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0);
    return at >= 0 && at <= 127 ? at : null;
  }
  // 'C', 'F#', 'Bb' -> 0..11. A lower-case b after a letter is a flat. null for anything else.
  function pitch(text) {
    if (typeof text !== 'string') return null;
    const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*$/.exec(text);
    if (!m) return null;
    const letter = m[1].toUpperCase(), sharp = m[2] === '#' || m[2] === '♯', flat = m[2] === 'b' || m[2] === '♭';
    const at = NAMES.indexOf(letter);
    if (flat) return Object.hasOwn(FLAT, letter) ? FLAT[letter] : null;  // Cb and Fb are white keys with other names: not used here
    return (at + (sharp ? 1 : 0)) % 12;
  }
  function type(text) {
    if (typeof text !== 'string') return null;
    if (Object.hasOwn(TYPES, text)) return TYPES[text];
    const low = text.toLowerCase();
    for (const c of CHORDS) if (c[0] === low || ALSO[c[0]].some(a => a.toLowerCase() === low)) return c[0];
    return null;
  }
  // 'Am', 'F#m7', 'Bb', 'Cmaj7', 'C major', 'C 7', 'Gsus4' -> midis from octave 4. null when it is not a chord.
  function chord(name) {
    if (typeof name !== 'string') return null;
    const text = name.trim().replace(/\s+/g, ' ');
    const m = /^([A-Ga-g])([#b♯♭]?)\s*(.*)$/.exec(text);
    if (!m) return null;
    const base = pitch(m[1] + m[2]);
    if (base === null) return null;
    // A lone lower-case m is minor; m written after "major" or "minor" is just the word.
    const rest = m[3], kind = type(rest) || (rest === 'M' ? 'major' : rest.toLowerCase() === 'm' ? 'minor' : null);
    if (!kind) return null;
    return CHORDS.find(c => c[0] === kind)[1].map(n => 60 + base + n);
  }
  // 'C', 'D', 'Bb', 'F#' -> 8 midis from octave 4 (an octave for pentatonic, blues and chromatic). null when unknown.
  function scale(rootName, name) {
    const base = pitch(typeof rootName === 'string' ? rootName : '');
    const kind = typeof name === 'string' ? name.trim().toLowerCase() : '';
    if (base === null || !Object.hasOwn(SCALES, kind)) return null;
    return SCALES[kind].map(n => 60 + base + n);
  }
  // midis: the keys held down. 'C major', or 'C major over E' when another note is lowest; '' when it is no chord I know.
  function chordName(midis) {
    let list;
    try { list = typeof midis === 'string' ? [midi(midis)] : midis && typeof midis[Symbol.iterator] === 'function' ? [...midis].map(key) : []; } catch { return ''; }
    list = list.filter(n => n !== null);
    if (list.length < 3) return '';
    const low = list.sort((a, b) => a - b), has = [...new Set(low.map(pc))];
    if (has.length < 3) return '';
    for (const base of [pc(low[0]), ...has]) {
      const shape = has.map(n => (n - base + 12) % 12).sort((a, b) => a - b).join();
      const found = CHORDS.find(c => c[1].join() === shape);
      if (found) return `${NAMES[base]} ${found[0]}${base === pc(low[0]) ? '' : ` over ${NAMES[pc(low[0])]}`}`;
    }
    return '';
  }

  // An on-screen piano. from and to may be black keys; the range widens to the next white key outside them.
  // Draws white keys first, then the black keys on top, so at(x, y) tests black first too.
  function piano(o) {
    o = o && typeof o === 'object' ? o : {};
    const num = (v, d) => typeof v === 'number' && Number.isFinite(v) ? v : d;
    const x = num(o.x, 0), y = num(o.y, 0), w = Math.max(1, num(o.w, 960)), h = Math.max(1, num(o.h, 200));
    let from = Math.round(num(o.from, 48)), to = Math.round(num(o.to, 84));
    if (from > to) [from, to] = [to, from];
    from = Math.max(0, from); to = Math.min(127, to);
    // An end on a black key widens to the next white key outside it, so the piano always starts and ends on a white key.
    let l = from, r = to;
    while (l > 0 && IS_BLACK(l)) l--;
    while (r < 127 && IS_BLACK(r)) r++;
    from = l; to = r;
    const white = [], black = [];
    for (let m = from; m <= to; m++) {
      if (!IS_BLACK(m)) white.push(m);
      else black.push(m);
    }
    const kw = w / (white.length || 1), bw = kw * .62, bh = h * .62;
    // A black key sits on the line between the white key below it and the next one; one with no white key below it sits at the left edge.
    const keys = [...white.map((m, i) => ({ m, x: x + i * kw, w: kw, h, black: false })),
      ...black.map(m => { const i = white.indexOf(m - 1); return { m, x: i < 0 ? x : x + (i + 1) * kw - bw / 2, w: bw, h: bh, black: true }; })];
    const key = n => keys.find(k => k.m === n);
    // The middle of a key. For a white key it is below the black keys, so it never lands on one.
    const center = n => { const k = key(n); return k ? { x: k.x + k.w / 2, y: k.black ? y + k.h / 2 : y + bh + (h - bh) / 2 } : null; };
    function draw(g, st) {
      st = st && typeof st === 'object' ? st : {};
      let down = [];
      try { down = Array.isArray(st.down) ? st.down : st.down && typeof st.down[Symbol.iterator] === 'function' ? [...st.down] : []; } catch { down = []; }
      down = new Set(down.map(n => typeof n === 'string' ? midi(n) : n));  // a name like 'C4' works too
      const marks = st.marks && typeof st.marks === 'object' ? st.marks : {};
      const mark = m => { const c = Object.hasOwn(marks, m) ? marks[m] : undefined; return typeof c === 'string' ? c : null; };
      const label = st.names === true || typeof st.names === 'function';
      const named = m => label ? (typeof st.names === 'function' ? !!st.names(m) : m % 12 === 0) : false;
      g.save();
      for (const k of keys.filter(k => !k.black)) {
        const tint = down.has(k.m), c = mark(k.m);
        g.fillStyle = tint ? '#6ce600' : '#fff';
        g.fillRect(k.x, y, k.w, k.h);
        g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(k.x, y, k.w, k.h);
        if (named(k.m)) { g.fillStyle = '#111'; g.font = `bold ${Math.max(10, Math.min(18, k.w * .32))}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(noteName(k.m), k.x + k.w / 2, y + k.h - 16); }
        if (c) dot(g, k.x + k.w / 2, y + k.h - (named(k.m) ? 38 : 18), Math.min(12, k.w * .22), c);
      }
      for (const k of keys.filter(k => k.black)) {
        const tint = down.has(k.m), c = mark(k.m);
        g.fillStyle = tint ? '#3f8f00' : '#111';  // a darker green on black, so the tint still reads
        g.fillRect(k.x, y, k.w, k.h);
        g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(k.x, y, k.w, k.h);
        if (named(k.m)) { g.fillStyle = '#fff'; g.font = `bold ${Math.max(9, Math.min(14, k.w * .32))}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(noteName(k.m), k.x + k.w / 2, y + k.h - 12); }
        if (c) dot(g, k.x + k.w / 2, y + k.h - (named(k.m) ? 30 : 14), Math.min(9, k.w * .22), c);
      }
      g.restore();
    }
    function dot(g, cx, cy, r, color) {
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = color; g.fill();
      g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke();
    }
    // The key under a canvas point, or null. Black keys are tested first because they lie on top.
    function hit(px, py) {
      if (typeof px !== 'number' || typeof py !== 'number' || !(px >= x && px <= x + w && py >= y && py <= y + h)) return null;
      for (const k of keys) if (k.black && px >= k.x && px <= k.x + k.w && py <= y + k.h) return k.m;
      for (const k of keys) if (!k.black && px >= k.x && px <= k.x + k.w) return k.m;
      return null;
    }
    return { from, to, keys, draw, at: hit, center, range: [from, to] };
  }

  const api = { NAMES, noteName, midi, chord, chordName, scale, piano, freq, toNote, SCALES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.music = api;
})(this);
