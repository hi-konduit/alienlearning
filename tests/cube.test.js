// node --test tests/
const test = require('node:test'), assert = require('node:assert');
const C = require('../app/cube.js'), L = require('../app/lse.js'), T = require('../app/tables.js'), course = require('../app/roux.js');
const S = C.solved();
const kept = (s, k) => s.filter(C.KEEP[k]).every(q => q.p.join() + '|' + q.n.join() === q.home);
const J = course.JPERM, SUNE = course.SUNE;

test('moves behave like a real cube', () => {
  assert(kept(C.run(S, "R U R' U' ".repeat(6)), 'all'));
  assert(kept(C.run(S, "r M R'"), 'all'));
  assert(!kept(C.run(S, "R U R' U'"), 'all'));
});
test('every demo in the course ends with its picture solved, and moves start unsolved', () => {
  let n = 0;
  for (const l of course.lessons) for (const s of l.steps) for (const c of [s.cube, ...(s.pick ? s.pick.options.map(o => o.cube) : [])]) {
    if (!c || !c.alg) continue; n++;
    const start = C.run(S, c.start ?? C.invert(c.alg));
    if (c.free) { if (c.keep === 'hats') assert(kept(start, 'blocks') && kept(C.run(start, c.alg), 'blocks')); continue; }
    assert(!kept(start, c.keep), l.id + ' ' + s.title);
    assert(kept(C.run(start, c.alg), c.keep));
  }
  assert(n >= 8);
});
test('the Sune pictures match their words', () => {
  const p = course.lessons[2].steps[1].pick.options, cs = ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'];
  for (const [i, n, face] of [[0, 0, '-1,0,0'], [1, 1, '0,1,0'], [2, 2, '0,0,1']]) {
    const c = p[i].cube, s = C.run(S, c.start ?? C.invert(c.alg));
    assert.equal(cs.filter(q => L.at(s, q, '0,1,0') === 'Y').length, n);
    assert.equal(L.at(s, '-1,1,1', face), 'Y');
  }
});
test('flipped-edge tips in the words work', () => {
  assert(kept(C.run(C.run(S, C.invert("U M' U R2")), "U M' U R2"), 'spineR'));
  assert(L.at(C.run(S, C.invert("U M' U R2")), '1,1,0', '0,1,0') === 'O');
  assert(kept(C.run(S, "U M' U R2"), 'left'));
  assert(L.at(C.run(S, C.invert("F' L")), '0,1,1', '0,1,0') === 'R');
});
test('second block moves never break the first block', () => {
  for (const m of ['R', 'r', 'M', 'U']) assert(kept(C.move(S, m), 'left'), m);
});
test('Sune rule yellows all 27 corner patterns in 3 or fewer', () => {
  const key = s => s.filter(k => k.c === 'Y' && C.home(k)[0] && C.home(k)[2]).map(k => k.p + '|' + k.n).sort().join(';');
  const seen = new Map([[key(S), S]]), q = [S];
  while (q.length) { const s = q.pop(); for (const m of ['U', SUNE]) { const n = C.run(s, m); if (!seen.has(key(n))) { seen.set(key(n), n); q.push(n); } } }
  assert.equal(seen.size, 27);
  const cs = ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'], turns = ['', 'U', 'U2', "U'"];
  for (let s of seen.values()) {
    let n = 0;
    for (;; n++) {
      const up = cs.filter(p => L.at(s, p, '0,1,0') === 'Y').length;
      if (up === 4) break;
      assert(n < 3);
      const face = { 1: '0,1,0', 0: '-1,0,0', 2: '0,0,1' }[up];
      const held = turns.map(a => C.run(s, a)).find(t => L.at(t, '-1,1,1', face) === 'Y');
      assert(held); s = C.run(held, SUNE); assert(kept(s, 'blocks'));
    }
  }
});
test('matching pair on the left places all 24 corner orders in 2 or fewer', () => {
  const cs = ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'], turns = ['', 'U', 'U2', "U'"];
  const key = s => cs.map(c => s.find(k => k.home.startsWith(c + '|')).p.join()).join(';');
  const seen = new Map([[key(S), S]]), q = [S];
  while (q.length) { const s = q.pop(); for (const m of ['U', J]) { const n = C.run(s, m); if (!seen.has(key(n))) { seen.set(key(n), n); q.push(n); } } }
  assert.equal(seen.size, 24);
  const pair = t => L.at(t, '-1,1,1', '-1,0,0') === L.at(t, '-1,1,-1', '-1,0,0');
  for (let s of seen.values()) {
    for (let n = 0; ; n++) {
      const all = turns.map(a => C.run(s, a));
      if (all.every(pair)) break;
      assert(n < 2); s = C.run(all.find(pair) || s, J); assert(kept(s, 'blocks'));
    }
  }
});
test('200 random full cubes: helpers finish the last six edges', () => {
  let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    let s = S;
    for (let k = 0; k < 24; k++) s = C.move(s, ['M', "M'", 'M2', 'U', "U'", 'U2'][rnd(6)]);
    if (!L.centreOk(s)) s = C.move(s, 'M');
    s = C.run(s, T.flip[L.bad(s).join()]);
    assert(L.centreOk(s) && !L.bad(s).length);
    s = C.run(s, T.sides[[L.where(s, 'UL'), L.where(s, 'UR')].sort().join()]);
    assert(L.sidesUnder(s));
    // The words in the lesson: red corners face away from the red edge, M2, line up.
    const z = L.where(s, 'UL') === 'DF' ? -1 : 1;
    s = ['', 'U', 'U2', "U'"].map(a => C.run(s, a)).find(t => L.at(t, `-1,1,${z}`, `0,0,${z}`) === 'R' && L.at(t, `1,1,${z}`, `0,0,${z}`) === 'R');
    s = C.run(s, 'M2');
    s = ['U', "U'"].map(a => C.run(s, a)).find(L.sidesHome);
    assert(s);
    s = C.run(s, T.middle[L.middleKey(s)]);
    assert(L.solved(s));
  }
});
test('course is complete', () => {
  for (const l of course.lessons) {
    assert(l.can.length === 3);
    for (const s of l.steps) {
      for (const k of ['title', 'say', 'do', 'tiny', 'nickname', 'story', 'draw']) assert(s[k], `${l.id} ${s.title} ${k}`);
      assert(s.check.options.length >= 3 && s.check.options[s.check.answer] && s.check.why);
    }
  }
});
test('a turning layer counts its own centre, wide and slice moves too', () => {
  for (const m of ['R', 'L', 'U', 'D', 'F', 'B', 'M', 'r', 'l', 'u', 'f']) {
    const after = C.move(S, m), moved = k => { const n = after.find(a => a.home === k.home); return n.p.join() + n.n.join() !== k.p.join() + k.n.join(); };
    for (const k of S) assert.equal(C.turns(k, m), moved(k) || (C.turns(k, m) && k.p.filter(Boolean).length === 1), m);
    assert(S.filter(k => moved(k)).every(k => C.turns(k, m)), m);
  }
  assert(C.turns(S.find(k => k.home === '1,0,0|1,0,0'), 'r'), 'r takes the right centre with it');
});
test('a corner view names the sides it shows', () => {
  assert.deepEqual(C.svg(S, { sides: true }).match(/TOP|FRONT|RIGHT|LEFT/g), ['TOP', 'FRONT', 'RIGHT']);
  assert.deepEqual(C.svg(S, { sides: true, view: 'left' }).match(/TOP|FRONT|RIGHT|LEFT/g), ['TOP', 'LEFT', 'FRONT']);
  assert(!/TOP/.test(C.svg(S)));
});
test('the words a student reads show R\' and never say "tick" without explaining it', () => {
  const words = course.lessons.flatMap(l => l.steps.flatMap(s => [s.say, s.do, s.tiny, s.nickname, s.story, s.draw, s.check.q, s.check.why, ...s.check.options, ...(s.check.nope || []), ...(s.pick ? s.pick.options.map(o => o.text) : [])]));
  const tick = words.filter(w => /\btick\b/i.test(w));
  assert.equal(tick.length, 2);   // the two places that explain the mark
  assert(/F'.*“tick”.*anticlockwise as you look at that side/.test(tick[0]), tick[0]);
  assert(/M' \(M with a tick mark\)/.test(tick[1]));
});
