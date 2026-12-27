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
const { sandbox, piston, formula } = load('sim'), { diagram, flash } = load('show');
test('formulas: right results, and nothing that is code gets in', () => {
  const at = (f, v = {}) => formula(f, Object.keys(v))(v);
  assert.deepEqual([at('2 + 3 * 4'), at('-2 ^ 2'), at('2 ^ 3 ^ 2'), at('(1 + 2) / 4'), at('10 - 3 - 2'), at('sqrt(16) + max(1, 5)'), at('m * 9.81', { m: 2 }), at('2 × a', { a: 3 })], [14, -4, 512, .75, 5, 9, 19.62, 6]);
  for (const bad of ['alert(1)', 'a.b', 'constructor', 'x', '2 +', '(1', '1 2', 'a = 3', '"a"', '']) assert.throws(() => at(bad, { a: 1 }), bad);
  const when = (f, v) => formula(f, Object.keys(v), true)(v);
  assert.deepEqual([when('P > 2', { P: 2.1 }), when('P > 2 and T < 300', { P: 3, T: 300 }), when('a = 5', { a: 5.01 }), when('a = 5', { a: 5.2 }), when('a >= 5', { a: 5 })], [true, false, true, false, true]);
  assert.throws(() => when('P + 2', { P: 1 }), /needs/);
});
test('sandbox: goals that can be reached and are not reached yet', () => {
  const s = { inputs: [{ id: 'F', name: 'Push', min: 0, max: 50, start: 10, unit: 'N' }], outputs: [{ id: 'a', name: 'Speed-up', is: 'F / 5', unit: 'm/s2' }, { id: 'b', name: 'Twice', is: 'a * 2' }], goals: [{ say: 'Go fast', when: 'a > 5' }] }, c = sandbox.clean(s);
  assert.deepEqual([c.inputs[0].step, c.outputs[0].high, c.outputs[1].high, sandbox.work(c.outputs, { F: 20 }).b], [1, 10, 20, 8]);
  for (const [goal, why] of [['a > 50', /can not be reached/], ['a > 1', /before the learner/], ['z > 1', /not one of/]]) assert.throws(() => sandbox.clean({ ...s, goals: [{ say: 'x', when: goal }] }), why);
  assert.throws(() => sandbox.clean({ ...s, goals: [] }), /goals/); assert.throws(() => sandbox.clean({ ...s, outputs: [{ id: 'F', name: 'x', is: '1' }] }), /can not be used/); assert.throws(() => sandbox.clean({ ...s, outputs: [{ id: 'a', name: 'x', is: '1 / (F - 10)' }] }), /not a number/);
});
test('piston: the gas follows the real laws', () => {
  for (const [hold, x] of [['volume', 600], ['pressure', 450], ['temperature', .5], ['heat', .5]]) { const { T, V, P } = piston.gas(hold, x); assert.ok(Math.abs(P * V - T / 300) < 1e-9, hold); }
  assert.equal(piston.gas('volume', 600).P, 2); assert.ok(piston.gas('heat', .5).T > 470 && piston.gas('heat', 2).T < 190); assert.equal(piston.gas('temperature', .5).P, 2);
  assert.equal(piston.clean({ scene: 'piston', hold: 'volume' }).goals.length, 0); assert.throws(() => piston.clean({ hold: 'x' }), /hold/);
  assert.throws(() => piston.clean({ hold: 'pressure', goals: [{ say: 'x', when: 'P > 2' }] }), /can not be reached/); assert.equal(piston.clean({ scene: 'contact' }).flip, true);
});
test('diagram: every flow joins two things, and everything stays on the canvas', () => {
  const s = { layout: 'cycle', things: ['a', 'b', 'c'].map(id => ({ id, icon: '🔥', label: id, tell: 'x' })), flows: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: 'heat' }] };
  assert.equal(diagram.clean(s).flows[0].label, ''); assert.throws(() => diagram.clean({ ...s, flows: [{ from: 'a', to: 'z' }] }), /join/); assert.throws(() => diagram.clean({ ...s, flows: s.flows.slice(0, 1) }), /nothing flows/);
  assert.throws(() => diagram.clean({ ...s, things: s.things.map(t => ({ ...t, icon: 'fire' })) }), /emoji/);
  for (const layout of ['chain', 'cycle', 'hub']) for (const tall of [true, false]) for (let n = 2; n <= 6; n++) {
    const p = diagram.places(layout, n, tall); assert.equal(p.at.length, n);
    for (const [i, [x, y]] of p.at.entries()) { assert.ok(x >= 50 && x <= p.w - 50 && y >= 46 && y <= p.h - 76, `${layout} ${n} ${tall} ${x} ${y}`); for (const [u, v] of p.at.slice(i + 1)) assert.ok(Math.hypot(u - x, v - y) >= 115, `${layout} ${n} ${tall} too close`); }
  }
});
test('diagram: no name or label covers another one or a part', () => {
  const names = ['Shutter speed', 'Fast 1/1000 s', 'Slow 1/30 s', 'Frozen', 'Blurred', 'Meter centred'], over = (a, b) => Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 1 && Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2) > 1;
  for (const layout of ['chain', 'cycle', 'hub']) for (const tall of [true, false]) for (let n = 3; n <= 5; n++) {
    const things = names.slice(0, n).map(label => ({ id: label, label })), pair = (a, b, label) => ({ from: names[a], to: names[b], label });
    const flows = things.slice(1).map((_, i) => layout === 'hub' ? pair(0, i + 1, 'lets in') : pair(i, i + 1, 'until centred')); if (layout === 'hub' && n === 5) flows.splice(2, 2, pair(1, 3, 'freezes'), pair(2, 4, 'blurs'));
    const p = diagram.lay({ layout, things, flows }, tall), tags = p.tags.filter(Boolean); assert.ok(tags.length >= flows.length - 1, `${layout} ${n} ${tall}: labels left out`);
    for (const [i, t] of tags.entries()) { assert.ok(t.x - t.w / 2 >= 0 && t.x + t.w / 2 <= p.w, `${layout} ${n} ${tall}: off the canvas`); for (const o of [...p.names, ...p.round, ...tags.slice(i + 1)]) assert.ok(!over(t, o), `${layout} ${n} ${tall}: covered`); }
  }
});
test('flash: cards that can be told apart', () => {
  const cards = ['a', 'b', 'c'].map(x => ({ front: `${x}?`, back: x })); assert.equal(flash.clean({ cards }).cards[0].trick, '');
  assert.throws(() => flash.clean({ cards: [...cards, { front: 'd?', back: 'A' }] }), /same back/); assert.throws(() => flash.clean({ cards: cards.slice(1) }), /cards/);
});
