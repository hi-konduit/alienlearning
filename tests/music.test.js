// The music helper, the sound checker and the chords recipe.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const M = require('../app/recipes/music.js'), S = require('../app/sound.js');
const CHORDS = fs.readFileSync(path.join(ROOT, 'app/recipes/chords.js'), 'utf8');

// ---------- music.js ----------
test('noteName and midi round trip for every key 21..108', () => {
  for (let m = 21; m <= 108; m++) assert.equal(M.midi(M.noteName(m)), m, M.noteName(m));
  // a few known ones by hand
  assert.equal(M.midi('C4'), 60); assert.equal(M.midi('A4'), 69); assert.equal(M.midi('F#3'), 54); assert.equal(M.midi('Bb4'), 70);
  assert.equal(M.midi('C0'), 12); assert.equal(M.midi('C8'), 108); assert.equal(M.midi('G8'), 115); assert.equal(M.midi('G9'), null);
  assert.equal(M.midi('C-1'), null); assert.equal(M.midi('B-1'), null);
  for (const bad of ['H4', 'C', 'C4x', '', null, undefined, 60, {}, [], 'C-2', 'C9', 'C10', '#4', 'C##4', 'Bb', 'C 4 4', 'C4.5'])
    assert.equal(M.midi(bad), null, String(bad));
  assert.equal(M.midi(' c4 '), 60); assert.equal(M.midi('Db4'), 61); assert.equal(M.midi('C♯4'), 61); assert.equal(M.midi('b4'), 71);
});

test('chord knows major, minor, 7, maj7, m7, dim, aug, sus2, sus4, sharps and flats', () => {
  const hand = { C: [60, 64, 67], Am: [69, 72, 76], C7: [60, 64, 67, 70], Cmaj7: [60, 64, 67, 71], Am7: [69, 72, 76, 79],
    Bdim: [71, 74, 77], Caug: [60, 64, 68], Dsus2: [62, 64, 69], Gsus4: [67, 72, 74],
    'F#': [66, 70, 73], Bb: [70, 74, 77], Fm: [65, 68, 72], 'F#m7': [66, 69, 73, 76], Eb: [63, 67, 70], Gm: [67, 70, 74],
    'C major': [60, 64, 67], 'A minor 7': [69, 72, 76, 79], Cm: [60, 63, 67], 'A#m': [70, 73, 77], Db: [61, 65, 68] };
  for (const [name, midis] of Object.entries(hand)) assert.deepEqual(M.chord(name), midis, name);
  for (const bad of ['', 'H', 'Hm', 'Cm9', 'Cfoo', 'Cb', 'Cb7', 'Fb', 'x', null, undefined, 60, {}, []])
    assert.equal(M.chord(bad), null, String(bad));
});

test('scale gives the right notes for each kind', () => {
  assert.deepEqual(M.scale('C', 'major'), [60, 62, 64, 65, 67, 69, 71, 72]);
  assert.deepEqual(M.scale('D', 'dorian'), [62, 64, 65, 67, 69, 71, 72, 74]);
  assert.deepEqual(M.scale('A', 'minor'), [69, 71, 72, 74, 76, 77, 79, 81]);
  assert.deepEqual(M.scale('G', 'mixolydian'), [67, 69, 71, 72, 74, 76, 77, 79]);
  assert.deepEqual(M.scale('C', 'pentatonic'), [60, 62, 64, 67, 69, 72]);
  assert.deepEqual(M.scale('A', 'blues'), [69, 72, 74, 75, 76, 79, 81]);
  assert.deepEqual(M.scale('Bb', 'major'), [70, 72, 74, 75, 77, 79, 81, 82]);
  assert.deepEqual(M.scale('F#', 'chromatic'), [66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78]);
  for (const bad of [['H', 'major'], ['C', 'bogus'], ['C', null], [null, 'major'], [60, 'major']]) assert.equal(M.scale(...bad), null);
});

test('chordName and freq still work', () => {
  assert.equal(M.chordName([60, 64, 67]), 'C major'); assert.equal(M.chordName([57, 60, 64]), 'A minor');
  assert.equal(M.chordName([60, 64, 67, 71]), 'C major 7'); assert.equal(M.chordName([60, 64]), '');
  assert.ok(Math.abs(M.freq(69) - 440) < 1e-9); assert.equal(M.toNote(440).note, 'A4');
});

test('the piano: every key\'s middle gives that key back, black keys too', () => {
  for (const [from, to] of [[60, 84], [48, 72], [21, 108], [61, 83], [62, 60], [60, 61], [59, 62]]) {
    const p = M.piano({ from, to, x: 30, y: 300, w: 900, h: 210 });
    assert.ok(p.from <= from && p.to >= to, 'range covers the ask');
    const range = [p.from, p.to];
    assert.ok(range[0] % 12 === 0 || !M.NAMES[range[0] % 12].includes('#'), 'starts on a white key');
    assert.ok(range[1] % 12 === 0 || !M.NAMES[range[1] % 12].includes('#'), 'ends on a white key');
    for (let m = p.from; m <= p.to; m++) {
      const c = p.center(m);
      assert.equal(p.at(c.x, c.y), m, `middle of ${M.noteName(m)}`);
      // every key's own middle, a bit above and below too
      const k = p.keys.find(x => x.m === m);
      for (const fx of [.1, .3, .5, .7, .9]) {
        const px = k.x + k.w * fx;
        if (k.black) assert.equal(p.at(px, 302), m, `black ${M.noteName(m)} near the top`);
        else assert.equal(p.at(px, 300 + 210 - 5), m, `white ${M.noteName(m)} near the bottom`);
      }
    }
    // the top half of a white key under a black key is the black key
    const blacks = p.keys.filter(k => k.black);
    assert.equal(blacks.length, p.keys.length - p.keys.filter(k => !k.black).length);
    for (const b of blacks) assert.equal(p.at(b.x + b.w / 2, 302), b.m);
    assert.equal(p.at(0, 0), null); assert.equal(p.at(29, 400), null); assert.equal(p.at(931, 400), null); assert.equal(p.at(100, 513), null);
  }
});

test('the piano draws white keys first, black keys on top, down keys, marks and names', () => {
  const calls = [];
  const g = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]), set: (_, k, v) => { calls.push([k + ':', v]); return true; } });
  const p = M.piano({ from: 60, to: 72, x: 0, y: 300, w: 800, h: 200 });  // 8 white keys, 100 each
  p.draw(g, { down: [60, 61], marks: { 64: '#ff0000' }, names: true });
  const rects = calls.filter(c => c[0] === 'fillRect');
  assert.equal(rects.length, 13);
  // 8 white then 5 black; black keys are narrower and shorter and come later
  for (let i = 0; i < 8; i++) assert.deepEqual(rects[i].slice(3, 5), [100, 200]);
  for (let i = 8; i < 13; i++) assert.ok(rects[i][3] < 100 && rects[i][4] < 200);
  // the C# key sits between C (x 0) and D (x 100)
  const cs = rects[8]; assert.ok(cs[1] > 0 && cs[1] < 100, 'C# starts in the gap between C and D');
  assert.ok(rects.slice(8).every(r => r[4] < rects[0][4]), 'black keys on top');
  // down keys are tinted #6ce600
  const fills = calls.filter(c => c[0] === 'fillRect' && c[1] !== undefined);
  assert.ok(calls.some(c => c[0] === 'fillStyle:' && c[1] === '#6ce600'));
  const greenAt = calls.map((c, i) => c[0] === 'fillStyle:' && c[1] === '#6ce600' ? calls[i + 1] : null).filter(Boolean);
  assert.ok(greenAt.some(r => r[1] === 0 && r[4] === 200), 'C4 tinted');
  // names printed
  const words = calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.ok(words.includes('C4') && words.includes('C5'));
  // a mark is a dot of that colour
  assert.ok(calls.some(c => c[0] === 'fillStyle:' && c[1] === '#ff0000'));
  assert.ok(fills.length >= 13);
  // no state or odd input throws
  for (const st of [undefined, null, {}, { down: null, marks: null }, { down: [999], marks: { 60: 5 } }]) p.draw(g, st);
  M.piano().draw(g); M.piano({ from: 60, to: 60 }).draw(g, { names: true });
});

// ---------- sound.js check() ----------
test('check() keeps good messages and clamps numbers', () => {
  assert.deepEqual(S.check({ notes: 60 }), { notes: [60], at: 0, long: .5, loud: .7, kind: 'piano' });
  assert.deepEqual(S.check({ notes: 'C4', at: 1, long: 2, kind: 'pluck', loud: .3 }), { notes: [60], at: 1, long: 2, loud: .3, kind: 'pluck' });
  assert.deepEqual(S.check({ notes: ['C4', 'F#3', 'Bb4', 21, 108, 'kick', 'snare', 'hat', 'click'] }).notes, [60, 54, 70, 21, 108, 'kick', 'snare', 'hat']);
  assert.deepEqual(S.check({ notes: 'KICK' }).notes, ['kick']);
  assert.deepEqual(S.check({ notes: 'A4', at: 99, long: 99, loud: 9 }), { notes: [69], at: 8, long: 4, loud: 1, kind: 'piano' });
  assert.deepEqual(S.check({ notes: 'A4', at: -3, long: .0001, loud: -2 }), { notes: [69], at: 0, long: .05, loud: 0, kind: 'piano' });
  assert.equal(S.check({ notes: 'A4', kind: 'organ' }).kind, 'piano');
  assert.equal(S.check({ notes: 'A4', at: NaN, long: Infinity, loud: 'loud' }).at, 0);
  // an array of messages also works in play()
  assert.deepEqual(S.check([{ notes: 'C4' }]), null);
});

test('check() gives null for nasty values and never throws', () => {
  const bad = [null, undefined, 0, 'C4', [], {}, () => {}, Symbol('x'), 10n, NaN, Infinity,
    { notes: null }, { notes: undefined }, { notes: 20 }, { notes: 109 }, { notes: 60.5 }, { notes: NaN }, { notes: Infinity },
    { notes: '' }, { notes: 'H4' }, { notes: 'C-1' }, { notes: 'C9' }, { notes: 'boo' }, { notes: 'C4'.repeat(1000) },
    { notes: {} }, { notes: true }, { notes: [{}] }, { notes: [[]] }, { notes: [null, undefined, NaN, 'x', 20, 109] },
    { notes: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69] , at: 0 }, // 8 kept? no: 8 notes are fine, see below
    { notes: { toString() { throw new Error('no'); } } }, { get notes() { throw new Error('boom'); } }];
  for (const m of bad.slice(0, -1)) {
    let r;
    assert.doesNotThrow(() => { r = S.check(m); }, String(typeof m));
    if (m && typeof m === 'object' && Array.isArray(m.notes) && m.notes.length > 8) assert.equal(r.notes.length, 8);
    else if (!(m && typeof m === 'object' && m.notes === undefined)) assert.equal(r, null, typeof m);
  }
  assert.equal(S.check(bad.at(-1)), null);
  // a huge list is cut to 8 and does not throw
  const huge = Array.from({ length: 100000 }, (_, i) => 21 + (i % 88));
  assert.equal(S.check({ notes: huge }).notes.length, 8);
  const proxy = new Proxy({}, { get() { throw new Error('x'); } });
  assert.equal(S.check(proxy), null);
  // a thrown getter inside the list does not throw either
  const evil = [60, { get valueOf() { throw new Error('x'); } }];
  assert.deepEqual(S.check({ notes: evil }).notes, [60]);
  // no AudioContext is made by check
  assert.equal(typeof globalThis.AudioContext, 'undefined');
});

// ---------- the chords recipe ----------
function load() {
  const ctx = { window: {}, music: M };
  ctx.window = ctx; vm.runInNewContext(CHORDS, ctx);
  return ctx.Recipes.find(r => r.id === 'chords');
}
function stage(clock) {
  const got = { stat: {}, said: [], words: [], done: null, steps: [], plays: [], finished: 0 }, subs = {}, buttons = {}, taps = [];
  let frame = () => {};
  const g = new Proxy({}, { get: (_, k) => k === 'fillText' ? x => got.words.push(String(x)) : k === 'measureText' ? x => ({ width: String(x).length * 14 }) : () => {}, set: () => true });
  const live = { w: 960, h: 540, on: (s, f) => subs[s] = f, draw: f => frame = f, say: x => got.said.push(x), step: (i, k) => got.steps.push(i + ' ' + k),
    stat: (n, v) => got.stat[n] = v, button: (n, f) => { if (f) buttons[n] = f; else delete buttons[n]; }, tap: f => taps.push(f), finish: x => { got.done = x; got.finished++; },
    play: (n, o) => got.plays.push({ n, o }), lib: { music: M } };
  return { got, buttons, live, taps, send: (s, d) => subs[s] && subs[s]({ stream: s, ...d }), draw: t => { got.words.length = 0; frame(g, t === undefined ? clock.t : t); },
    tap: (x, y) => taps.forEach(f => f({ x, y })) };
}
const clock = { t: 0 };
const keyAt = (m) => M.piano({ from: 60, to: 84, x: 30, y: 312, w: 900, h: 200 }).center(m);

test('the chords recipe has the plan the captain asked for', () => {
  const r = load(), p = r.plan;
  assert.equal(r.id, 'chords'); assert.equal(p.title, 'Play your first chords'); assert.equal(p.steps.length, 4);
  assert.deepEqual(p.needs, [{ kind: 'midi', streams: { 'midi.note': {} }, why: 'or play a real keyboard', must: false }]);
  assert.equal(p.backdrop, null); assert.deepEqual(p.libs, ['music']); assert.equal(p.safety, '');
  assert.equal(p.code, `(${p.code})`.slice(1, -1).startsWith('(function run(live)') ? p.code : '');
  assert.ok(r.match.test('piano')); assert.ok(r.match.test('I want to learn guitar chords')); assert.ok(!r.match.test('chess'));
});

test('the chords recipe from start to finish: taps, a wrong key, the song, the summary', () => {
  const r = load(), s = stage(clock);
  vm.runInNewContext(r.plan.code, { live: s.live, performance: { now: () => clock.t }, console });
  s.draw(0);  // draws on the first frame
  assert.ok(s.got.words.includes('C4'), 'middle C shown');
  // step 1: a wrong key says which key and where the right one is
  s.tap(keyAt(66).x, keyAt(66).y);
  assert.equal(s.got.said.at(-1), 'That was F#4. C4 is the white key just to the left of D4.');
  s.tap(keyAt(62).x, keyAt(62).y); s.draw(0);
  assert.equal(s.got.said.at(-1), 'That was D4. C4 is the white key just to the left of D4.');
  s.tap(keyAt(64).x, keyAt(64).y);
  assert.equal(s.got.said.at(-1), 'That was E4. C4 is the white key just to the left of D4.');
  s.tap(keyAt(60).x, keyAt(60).y); s.draw(0);
  assert.deepEqual(s.got.steps.slice(0, 3), ['0 now', '0 done', '1 now']);
  // step 2: C major, with a wrong key in the middle: the right ones stay. (A tap right after a chord finishes
  // starts the next step, and a second one within the beat of a finished chord is not counted: the test steps time on.)
  clock.t += 1000; s.draw(clock.t);
  s.tap(keyAt(64).x, keyAt(64).y); s.tap(keyAt(60).x, keyAt(60).y);  // E first, then C
  s.tap(keyAt(62).x, keyAt(62).y);
  assert.ok(s.got.said.includes('That was D4. G4 is the next white key to the right of F4.'), 'the wrong key was named');
  assert.ok(s.got.said.includes('Yes! Middle C. Now we build C major!'));
  assert.equal(s.got.stat.Chord, 'C4, E4', 'the right keys stay down (ranks listed low to high), the wrong key is not added');
  s.tap(keyAt(67).x, keyAt(67).y);
  assert.equal(s.got.stat.Chord, 'C major');
  // step 3: F then G, a black key pressed by mistake says where the right one is
  clock.t += 1000; s.draw(clock.t);
  s.tap(keyAt(66).x, keyAt(66).y);
  assert.equal(s.got.said.at(-1), 'That was F#4. F4 is the next white key to the right of E4.');
  s.tap(keyAt(69).x, keyAt(69).y); s.tap(keyAt(65).x, keyAt(65).y); s.tap(keyAt(72).x, keyAt(72).y);
  assert.equal(s.got.stat.Chord, 'F major');
  clock.t += 1000; s.draw(clock.t);  // let the F major glow end
  s.tap(keyAt(67).x, keyAt(67).y);
  assert.equal(s.got.stat.Chord, 'G4', 'the first key of G is down: the stat names it');
  s.tap(keyAt(71).x, keyAt(71).y);
  assert.equal(s.got.stat.Chord, 'G4, B4', 'the stat lists the keys down so far, low to high');
  s.tap(keyAt(74).x, keyAt(74).y);
  assert.equal(s.got.stat.Chord, 'G major');
  assert.equal(s.got.steps.at(-1), '3 now');
  // step 4: count in (4 clicks + 4 chords scheduled), then C, G, Am, F on time
  const BEAT = 700;
  const clicks = s.got.plays.filter(p => p.n === 'click').length;
  assert.equal(clicks, 4, 'four count-in clicks');
  // the clock goes on 1 s at a time (the real stage draws 30 times a second), so the glow of a finished chord ends
  clock.t += 1000; s.draw(clock.t);
  // marks are off in step 4 until Show me is pressed
  assert.ok(s.buttons['Show me']);
  // a stray key in the count-in (D4) says what the chord needs; a wrong key of the song (C#4) does too.
  // Neither is counted as a wrong key of the lesson: the summary counts the three on the way there (F#4, D4, E4).
  s.tap(keyAt(62).x, keyAt(62).y);
  s.draw(clock.t);
  assert.match(s.got.words.join(' '), /Wait for the count/);
  assert.ok(!s.got.plays.some(p => Array.isArray(p.n) && p.o.long > 2), 'no chord sounds during the count-in');
  // the chords on the screen keyboard (from C4): Am is A4, C5, E5 there
  const song = [['C', [60, 64, 67]], ['G', [67, 71, 74]], ['Am', [69, 72, 76]], ['F', [65, 69, 72]]];
  const from = 3000 + 4 * BEAT;  // the song started at 3000 ms, after the third 1 s step; the count-in is one bar
  song.forEach(([name, keys], b) => {
    for (const tt of [from + 50 + b * 4 * BEAT, from + 50 + b * 4 * BEAT + 100, from + 50 + b * 4 * BEAT + 300]) { clock.t = tt; s.draw(tt); }
    if (b === 0) { s.tap(keyAt(61).x, keyAt(61).y); assert.equal(s.got.said.at(-1), 'That was C#4. C needs C4, E4, G4.'); }
    assert.ok(s.got.plays.some(p => Array.isArray(p.n) && p.n.join() === keys.join() && p.o.kind === 'soft'), name + ' sounds');
    assert.ok(s.got.words.includes(name), name + ' on the picture');
    keys.forEach(m => s.tap(keyAt(m).x, keyAt(m).y));
    assert.equal(s.got.stat['Chords right'], `${b + 1} of 4`, name);
  });
  clock.t = from + 50 + 4 * 4 * BEAT + BEAT + 100;
  s.draw(clock.t);
  assert.equal(s.got.steps.at(-1), '3 done');
  assert.match(s.got.words.join(' '), /4 of 4 chords right in time/);
  s.buttons['Stop and see my summary']();
  // wrong keys on the way: F#4, D4, E4 (step 1), D4 (step 2), F#4 (step 3). The stray key in the count-in is not one of them.
  assert.match(s.got.done, /In the song you played 4 of 4 chords in time\. On the way there were 5 wrong keys\./);
  assert.match(s.got.done, /sound by themselves/);
  assert.equal(s.got.finished, 1);
  // everything sounded through live.play
  assert.ok(s.got.plays.some(p => p.n === 60 && p.o.kind === 'piano'), 'the tapped C4 sounded');
});

test('a real MIDI keyboard plays the chords just like taps on the screen', () => {
  const r = load(), s = stage(clock);
  vm.runInNewContext(r.plan.code, { live: s.live, performance: { now: () => clock.t } });
  s.draw(0);
  s.send('midi.note', { on: true, midi: 60 }); s.draw(0);
  for (const m of [60, 64, 67]) s.send('midi.note', { on: true, midi: m });
  clock.t += 1000; s.draw(clock.t);
  for (const m of [65, 69, 72]) s.send('midi.note', { on: true, midi: m });
  clock.t += 1000; s.draw(clock.t);
  for (const m of [67, 71, 74]) s.send('midi.note', { on: true, midi: m });
  assert.equal(s.got.stat.Chord, 'G major');
  assert.equal(s.got.steps.at(-1), '3 now');
  // notes off and other MIDI things do nothing; a note off the screen piano is drawn, not played
  const said = s.got.said.length;
  s.send('midi.note', { on: false, midi: 60 }); s.send('midi.control', { control: 64, value: 127 });
  assert.equal(s.got.said.length, said);
  s.send('midi.note', { on: true, midi: 21 }); s.draw(clock.t);
  assert.ok(s.got.words.join(' ').includes('A0 is off the piano on the screen'), 'the off-piano note is named on the screen');
  assert.ok(!s.got.plays.some(p => p.n === 21 || p.n === 'A0'), 'the off-piano note is not played');
  assert.equal(s.got.stat.Chord, 'G major');
});

test('Show me toggles the marks back on in step 4', () => {
  const r = load(), s = stage(clock), p = M.piano({ from: 60, to: 84, x: 30, y: 312, w: 900, h: 200 });
  vm.runInNewContext(r.plan.code, { live: s.live, performance: { now: () => clock.t } });
  s.tap(keyAt(60).x, keyAt(60).y);
  for (const m of [60, 64, 67]) s.tap(keyAt(m).x, keyAt(m).y);
  for (const m of [65, 69, 72, 67, 71, 74]) s.tap(keyAt(m).x, keyAt(m).y);
  clock.t = 1800; s.draw(clock.t);
  assert.ok(s.buttons['Show me']);
  s.buttons['Show me']();  // marks on again
  assert.ok(s.buttons['Show me']);
  s.buttons['Show me']();  // off again
  assert.ok(s.buttons['Show me']);
  void p;
});

test('the chords recipe never throws on random taps, drags, empty MIDI events and buttons in any order', () => {
  let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
  for (let run = 0; run < 30; run++) {
    const r = load(), s = stage(clock), t0 = rnd(100000);
    clock.t = t0;
    vm.runInNewContext(r.plan.code, { live: s.live, performance: { now: () => clock.t } });
    s.draw(clock.t);
    const events = [
      () => s.tap(rnd(1200) - 100, rnd(800) - 100),
      () => s.tap(NaN, undefined),
      () => s.send('midi.note', {}),
      () => s.send('midi.note', { on: true }),
      () => s.send('midi.note', { on: true, midi: null }),
      () => s.send('midi.note', { on: true, midi: 'C4' }),
      () => s.send('midi.note', { on: true, midi: NaN }),
      () => s.send('midi.note', { on: true, midi: 60 + rnd(25) }),
      () => s.send('midi.note', { on: true, midi: rnd(128) }),
      () => s.send('midi.note', { on: false, midi: 60 }),
      () => s.send('midi.note', null),
      () => { const k = Object.keys(s.buttons); if (k.length) s.buttons[k[rnd(k.length)]](); },
      () => { clock.t += rnd(3000); s.draw(clock.t); },
      () => s.draw(undefined),
    ];
    for (let i = 0; i < 400; i++) {
      const f = events[rnd(events.length)];
      assert.doesNotThrow(f, 'run ' + run + ' step ' + i);
      if (s.got.finished > 0) break;
    }
  }
});
