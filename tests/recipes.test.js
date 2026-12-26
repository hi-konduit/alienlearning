// Recipes: the cooked plans and the code their widgets run, with a stand-in stage.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const ROOT = path.join(__dirname, '..');

function recipes() {
  const music = require('../app/recipes/music.js'), ctx = { music, window: {} };
  ctx.window = ctx; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app/recipes/midi-keys.js'), 'utf8'), ctx);
  return ctx.Recipes;
}
function stage() {
  const got = { stat: {}, said: [], words: [], done: null }, subs = {}, buttons = {}, steps = [];
  let frame = () => {};
  const g = new Proxy({}, { get: (_, k) => k === 'fillText' ? x => got.words.push(String(x)) : () => {}, set: () => true });
  const live = { w: 960, h: 540, on: (s, f) => subs[s] = f, draw: f => frame = f, say: x => got.said.push(x), step: (i, k) => steps.push(i + ' ' + k),
    stat: (n, v) => got.stat[n] = v, button: (n, f) => buttons[n] = f, finish: x => got.done = x, lib: { music: require('../app/recipes/music.js') } };
  return { got, buttons, live, send: (s, d) => subs[s] && subs[s]({ stream: s, ...d }), draw: t => { got.words.length = 0; frame(g, t); } };
}
const TUNE = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62];

test('the keys recipe keeps the plan shape and every recipe has an id and a run', () => {
  const list = recipes();
  assert.ok(list.find(r => r.id === 'midi-keys'));
  for (const r of list) { assert.equal(typeof r.plan.code, 'string'); assert.ok(r.plan.steps.length >= 2); }
  const plan = list.find(r => r.id === 'midi-keys').plan;
  assert.equal(plan.title, 'Play the keys'); assert.deepEqual(plan.libs, ['music']);
});

test('the tune counts add up and the first note is not called timed', () => {
  const plan = recipes().find(r => r.id === 'midi-keys').plan, s = stage();
  vm.runInNewContext(plan.code, { live: s.live, performance: { now: () => 0 } });
  s.buttons['Play the tune'](); s.draw(0);
  // Note 1 starts the tune and is not timed. Note 2 is on time, then a wrong key, note 3 is early, the rest are on time.
  const at = [1000, 1600, 1900, 2500];
  let t = at[3] + 600;
  s.send('midi.note', { t: at[0], on: true, midi: TUNE[0] }); s.draw(at[0]);
  assert.match(s.got.words.join(' '), /starts the clock/);
  assert.equal(s.got.stat['On time'], undefined);
  s.send('midi.note', { t: at[1], on: true, midi: TUNE[1] });
  assert.equal(s.got.stat['On time'], '1 of 1 timed');
  s.send('midi.note', { t: at[1] + 600, on: true, midi: 61 }); s.draw(at[1] + 600);
  assert.match(s.got.words.join(' '), /That was C#4. Look for F4./);
  assert.equal(s.got.stat['On time'], '1 of 1 timed');
  s.send('midi.note', { t: at[2], on: true, midi: TUNE[2] }); s.draw(at[2]);
  assert.equal(s.got.stat['On time'], '1 of 2 timed');
  assert.match(s.got.words.join(' '), /early/);
  s.send('midi.note', { t: at[3], on: true, midi: TUNE[3] });
  assert.equal(s.got.stat['On time'], '2 of 3 timed');
  TUNE.slice(4, -1).forEach((n, i) => { s.send('midi.note', { t, on: true, midi: n }); t += 600; assert.equal(s.got.stat['On time'], `${i + 3} of ${i + 4} timed`); });
  s.send('midi.note', { t: t + 600, on: true, midi: TUNE[TUNE.length - 1] });
  assert.equal(s.got.stat['On time'], '12 of 14 timed');
  s.send('midi.note', { t: t + 700, on: false, midi: TUNE[TUNE.length - 1] }); s.draw(t + 699);
  assert.match(s.got.words.join(' '), /15 notes/);
  assert.match(s.got.words.join(' '), /first note starts the clock/);
  assert.match(s.got.words.join(' '), /1 wrong key on the way.*The other 14: 12 on time, 1 early, 0 late/);
  s.buttons['Stop and see my summary']();
  assert.match(s.got.done, /The other 14: 12 on time, 1 early, 0 late/);
});
