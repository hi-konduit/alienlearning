const test = require('node:test'), A = require('node:assert'), L = require('../app/learner.js');
test('a new learner starts with Play first', () => A.equal(L.order(L.fresh())[0], 'say'));
test('a way that keeps failing loses its place, a way that works takes it', () => {
  const l = L.fresh(); L.record(l, 'say', false); A.notEqual(L.order(l)[0], 'say');
  for (let i = 0; i < 3; i++) L.record(l, 'story', true);
  A.equal(L.order(l)[0], 'story'); A.equal(L.best(l), 'story'); A.equal(L.order(l).at(-1), 'say');
});
test('no claim about the best way without 3 results', () => { const l = L.fresh(); L.record(l, 'draw', true); A.equal(L.best(l), null); });
test('a missed question comes back now, then after 1, 3 and 7 days, then leaves', () => {
  const p = { missed: [2] }; let now = 0;
  for (const d of [1, 3, 7]) { A.deepEqual(L.due(p, now), [2]); L.rematch(p, 2, true, now); A.deepEqual(L.due(p, now + d * L.DAY - 1), []); now += d * L.DAY; }
  L.rematch(p, 2, true, now); A.deepEqual(p.missed, []);
});
test('missing it again starts over', () => { const p = { missed: [0], back: { 0: { n: 2, at: 0 } } }; L.rematch(p, 0, false, 5); A.deepEqual(p.back[0], { n: 0, at: 5 }); });
test('the summary holds the real misses', () => { const l = L.fresh(); L.miss(l, { lesson: 'Fractions', q: '1/2+1/4?', picked: '2/6', right: '3/4' }); A.match(L.summary(l, ['Guitar']), /2\/6[\s\S]*3\/4/); });
test('a question counts once in a lesson run', () => {
  const p = {}; A.equal(L.first(p, 'q1'), true); A.equal(L.first(p, 'q1'), false); A.equal(L.first(p, 'q2'), true);
  p.seen = []; A.equal(L.first(p, 'q1'), true);
});
