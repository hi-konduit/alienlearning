// What the practice tools take and refuse. How they look and act is in tests/test_practice.py.
const test = require('node:test'), assert = require('node:assert');
const load = f => require(`../app/practice/${f}.js`);
const form = load('form'), chess = load('chess'), code = load('code'), { cards, speak } = load('words'), { sketch, timeline } = load('make'), music = load('music');

test('form: cues, mistakes and a drill with a count of clean ones in a row', () => {
  const s = { cues: [{ part: 'Knees', do: 'dip' }, { part: 'Eyes', do: 'on the hole' }], mistakes: [{ see: 'it spins', fix: 'wait' }], drill: { do: 'pull', reps: 10, goal: '4 in a row' } };
  assert.equal(form.clean(s).drill.row, 4); assert.equal(form.clean({ ...s, drill: { do: 'pull', reps: 2 } }).drill.row, 2);
  assert.throws(() => form.clean({ ...s, cues: [] }), /cues/); assert.throws(() => form.clean({ ...s, drill: {} }), /drill/);
  assert.deepEqual([true, true, false, true].reduce((at, ok) => form.count(at, ok), { tries: 0, clean: 0, row: 0, best: 0 }), { tries: 4, clean: 3, row: 1, best: 2 });
});
test('chess: only lines the real rules allow', () => {
  const s = chess.clean({ before: ['e4', 'e5'], line: [{ move: 'Nf3', why: 'hits e5' }, { move: 'Nc6' }], side: 'white' });
  assert.deepEqual([s.moves, s.from, s.why], [['e4', 'e5', 'Nf3', 'Nc6'], 2, ['hits e5', '']]);
  assert.throws(() => chess.clean({ line: [{ move: 'Ke2' }] }), /move 1, Ke2/); assert.throws(() => chess.clean({ before: ['e4'], line: [{ move: 'e5' }], side: 'white' }), /no move for the learner/);
  assert.throws(() => chess.clean({ fen: 'nonsense', line: [{ move: 'e4' }] }), /position/);
});
test('code: a language the page can run, with tests', () => {
  const s = { lang: 'py', task: 't', starter: '```python\nx\n```', solution: 'def f():\n    return 1', tests: [{ call: 'f()', want: 1 }] };
  assert.deepEqual([code.clean(s).lang, code.clean(s).starter, code.clean(s).tests], ['python', 'x', [{ call: 'f()', want: '1' }]]);
  assert.throws(() => code.clean({ ...s, lang: 'rust' }), /can not run rust/); assert.throws(() => code.clean({ ...s, tests: [] }), /tests/); assert.throws(() => code.clean({ ...s, solution: ' ' }), /solution/);
  assert.match(code.plain("NameError: name 'x' isn't defined", 1, 'x'), /“x” does not exist/); assert.match(code.plain('SyntaxError: Unexpected end of input', 3, 'a'), /not closed/); assert.equal(code.plain('odd', 1, 'a'), '');
});
test('cards: the same answer in other clothes counts, a wrong number never does', () => {
  for (const [said, want, is] of [['  Un TACO, por favor ', 'Un taco, por favor.', 'same'], ['cuanto es', '¿Cuánto es?', 'marks'], ['1,000', '1000', 'same'], ['mitocondria', 'mitochondria', 'close'], ['57', '56', 'no'], ['', 'a', 'no'], ['ten', ['10', 'ten'], 'same']]) assert.equal(cards.match(said, want), is, said);
  assert.throws(() => cards.clean({ cards: [] }), /cards/);
  assert.throws(() => cards.clean({ cards: [{ q: 'Why?', a: ['because the long sentence can not be typed by anybody'] }] }));
});
test('speak: a real language code and lines with a meaning', () => {
  assert.equal(speak.clean({ lang: 'es-MX', lines: [{ say: 'hola', means: 'hi' }] }).lines.length, 1);
  assert.throws(() => speak.clean({ lang: '../x', lines: [{ say: 'a', means: 'b' }] }), /language/); assert.throws(() => speak.clean({ lang: 'es', lines: [{ say: 'a' }] }), /meaning/);
});
test('sketch and timeline: a guide that exists, and cuts that still need fixing', () => {
  assert.equal(sketch.clean({ task: 't', guide: 'nope', look_for: ['a'] }).guide, 'none');
  const s = { task: 't', shots: [{ name: 'a', secs: 1.5 }, { name: 'b', secs: 3 }, { name: 'c', secs: 2 }], total: 6, beats: [2, 4] };
  assert.equal(timeline.clean(s).shots.length, 3);
  assert.throws(() => timeline.clean({ ...s, shots: s.shots.map(x => ({ ...x, secs: 2 })) }), /right already/);
});
test('music: notes, chords the page knows, a rhythm and a pitch', () => {
  assert.equal(music.note('C4').midi, 60); assert.throws(() => music.note('H4'), /not a note/);
  assert.throws(() => music.piano.clean({ notes: ['C1', 'C7'], how: 'together' })); assert.throws(() => music.fretboard.clean({ instrument: 'guitar', chords: ['Zz9'] }), /finger places/);
  assert.equal(music.fretboard.clean({ instrument: 'guitar', chords: ['C', 'G', 'D'] }).chords.length, 3);
});
