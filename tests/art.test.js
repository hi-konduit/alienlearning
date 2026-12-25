// The course pictures: what their words say has to be what their squares show.
const test = require('node:test'), assert = require('node:assert');
const C = require('../app/cube.js'), L = require('../app/lse.js'), Art = require('../app/art.js'), course = require('../app/roux.js');
const S = C.solved(), steps = course.lessons.flatMap(l => l.steps);
const pic = name => Art.svg(name, name);
const count = (svg, c) => svg.split(`data-c="${c}"`).length - 1;

test('every course step has a picture and no text art', () => {
  for (const s of steps) {
    assert(Art.names.includes(s.art), s.title);
    assert(!/NaN|undefined/.test(pic(s.art)), s.art);
    assert(!/\[.?\]|<-/.test(s.draw), s.title);
  }
});
test('the brick pictures show the number of squares the words say', () => {
  // picture, brick colour, its squares, the end of the brick, the colour there
  for (const [name, side, n, end, m] of [['backpair', 'R', 4, 'B', 2], ['frontpair', 'R', 6, 'G', 2], ['backpairR', 'O', 4, 'B', 2], ['frontpairR', 'O', 6, 'G', 2]]) {
    const svg = pic(name);
    assert.equal(count(svg, side), n, name); assert.equal(count(svg, end), m, name); assert.equal(count(svg, 'W'), n / 2, name);
  }
  assert.equal(count(pic('brick'), 'R'), 6);
  assert.equal(count(pic('middle'), 'R'), 2); assert.equal(count(pic('middle'), 'W'), 1);
});
test('the move arrows point the way the cube really turns', () => {
  const arrows = [...pic('rm').matchAll(/data-arrow="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(arrows, ['M 1 down', 'r 1 up', 'r 2 up']);
});
test('safe moves keep the left block, danger moves do not', () => {
  for (const m of 'LFBD') assert(!C.move(S, m).filter(C.KEEP.left).every(q => q.p.join() + '|' + q.n.join() === q.home), m);
});
test('the three Sune views have 0, 1 and 2 yellow corners on top', () => {
  const tops = pic('sune').split('data-face="U"').slice(1).map(g => [...g.matchAll(/data-c="(.)"/g)].slice(0, 9).filter(m => m[1] === 'Y').length);
  assert.deepEqual(tops, [0, 1, 2]);
});
test('the pair picture shows one side with a pair and one without', () => {
  assert.deepEqual([...pic('pair').matchAll(/data-pair="(\w+)"/g)].map(m => m[1]), ['true', 'false']);
});
test('the arrow case: tip at the back plus the back edge underneath, then M U M', () => {
  const s = C.run(S, C.invert('M U M'));
  assert.deepEqual(L.bad(s).sort(), ['DB', 'UB', 'UL', 'UR']);
  assert.equal(L.bad(C.run(s, 'M U M')).length, 0);
});
test('R, r, M and U never move the orange centre, so the words must not say they can', () => {
  for (const m of ['R', 'r', 'M', 'U']) assert(C.move(S, m).some(k => k.c === 'O' && k.p.join() === '1,0,0'), m);
  for (const s of steps) assert(!/orange cent(re|er) has moved/i.test(s.do), s.title);
});
test('each wrong answer has its own reason, and it moves with the answer', () => {
  for (const s of steps) {
    const c = s.check;
    assert.equal(c.nope.length, c.options.length, c.q);
    c.nope.forEach((why, i) => assert.equal(!why, i === c.answer, c.q));
  }
});
test('the magic four colour every square their layers turn, the centres too', () => {
  const n = {};
  for (const [, m, body] of pic('safe').matchAll(/<g data-move="(\w)">(.*?)<\/g>/gs)) n[m] = (body.match(/#6ce600|#ff6b9d/g) || []).length;
  // visible squares (top, front, right) in the layers each move turns
  assert.deepEqual(n, { R: 15, r: 21, M: 6, U: 15, L: 6, F: 15, B: 6, D: 6 });
});
test('the magic four picture says what M and r turn', () => {
  assert.match(pic('safe'), />M = the middle slice</); assert.match(pic('safe'), />r = right side and middle together</);
});
test('the side edge names sit under the dashed boxes, not on them', () => {
  const svg = pic('hide'), low = Math.max(...[...svg.matchAll(/y="([\d.]+)" width="[\d.]+" height="([\d.]+)"[^>]*data-piece="edge"/g)].map(m => +m[1] + +m[2]));
  for (const name of ['red-yellow', 'orange-yellow']) assert(+svg.match(new RegExp(`y="(\\d+)" font-size="14"[^>]*>${name}<`))[1] - 14 > low, name);
});
test('the swap stage keeps its arrow off the stickers', () => {
  const stage = pic('castle').split('3. pair left, swap')[0].split('2. yellow hats up')[1];
  const face = stage.split('data-face="U"')[1], right = Math.max(...[...face.matchAll(/<rect x="([\d.]+)"[^>]*? width="([\d.]+)"/g)].map(m => +m[1] + +m[2]));
  const arrowX = [...face.split('</g>')[1].matchAll(/(?:x1="|points="|d="M ?)([\d.]+)/g)].map(m => +m[1]);
  assert(arrowX.length && Math.min(...arrowX) - 10 > right, `${arrowX} ${right}`);
});
