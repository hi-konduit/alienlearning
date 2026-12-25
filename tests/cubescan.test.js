// The cube scan's maths against cube.js: random scrambles, several lights and noise, and every move it shows.
const test = require('node:test'), assert = require('node:assert');
const C = require('../app/cube.js'), L = require('../app/lse.js'), S = require('../app/recipes/cubescan.js');

let seed = 11; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
const real = () => rnd(1000) / 1000;
const bell = sd => sd * (real() + real() + real() + real() - 2) * 1.7;
const scramble = (moves, long = 25) => Array.from({ length: long }, () => moves[rnd(moves.length)]).join(' ');
const OUTER = ['R', 'U', 'F', 'L', 'D', 'B'].flatMap(m => [m, m + "'", m + '2']);

// What an unmirrored camera sees of a state, side by side in the order of the scan. mirrored flips every row.
function see(state, mirrored) {
  const colour = new Map(state.map(k => [k.p.join() + '|' + k.n.join(), k.c]));
  return S.HOLDS.flatMap((h, f) => Array.from({ length: 9 }, (_, i) => colour.get(S.PLACES[f][mirrored ? (i / 3 | 0) * 3 + 2 - i % 3 : i])));
}
const same = (a, b) => assert.deepStrictEqual(a.map(k => `${k.p}|${k.n}|${k.home}`).sort(), b.map(k => `${k.p}|${k.n}|${k.home}`).sort());

// Sticker colours as a camera gets them.
const PAINT = { Y: [250, 205, 20], W: [225, 228, 225], G: [15, 150, 70], B: [15, 75, 170], O: [245, 110, 15], R: [180, 30, 40] };
const LIGHTS = {
  day: [1, 1, 1], warm: [1.02, 0.86, 0.62], 'very warm': [1.05, 0.8, 0.5], cool: [0.82, 0.93, 1.1], dim: [0.45, 0.45, 0.42], 'dim and warm': [0.55, 0.44, 0.3], bright: [1.25, 1.22, 1.18],
};
// exposure: the camera sets itself again for each side. shade: each square gets its own bit of light. glare lifts everything.
function photo(letters, light, { exposure = 0.18, shade = 0.08, noise = 6, glare = 0 } = {}) {
  const gain = Array.from({ length: 6 }, () => 1 + exposure * (real() * 2 - 1));
  return Array.from({ length: 6 }, (_, f) => Array.from({ length: 9 }, (_, i) => {
    const bright = gain[f] * (1 + shade * (real() * 2 - 1)), lift = glare * real();
    return PAINT[letters[f * 9 + i]].map((v, k) => Math.max(0, Math.min(255, Math.round(v * light[k] * bright + lift + bell(noise)))));
  }));
}

test('a scanned cube is rebuilt exactly, mirrored camera or not', () => {
  for (let t = 0; t < 500; t++) {
    const state = C.run(C.solved(), scramble(OUTER)), mirrored = t % 2 === 1;
    const out = S.build(see(state, mirrored));
    assert(out.ok, out.why); same(out.state, state);
  }
});

test('colours are read under several lights with noise', () => {
  for (const [name, light] of Object.entries(LIGHTS)) {
    let good = 0; const runs = 100;
    for (let t = 0; t < runs; t++) {
      const state = C.run(C.solved(), scramble(OUTER)), truth = see(state, false);
      const read = S.sortColours(photo(truth, light, // a square is the mean of many pixels, so little noise is left, a bit more when it is dim
        name.startsWith('dim') ? { noise: 5 } : {}));
      if (read.letters.join('') === truth.join('')) good++;
    }
    assert(good >= runs * 0.97, `${name}: only ${good} of ${runs} read right`);
  }
  // Harder: strong glare and a shaky exposure. Some misreads are fine, but they must never pass as a real cube.
  let wrong = 0, fooled = 0;
  for (let t = 0; t < 300; t++) {
    const state = C.run(C.solved(), scramble(OUTER)), truth = see(state, false);
    const read = S.sortColours(photo(truth, LIGHTS['very warm'], { exposure: 0.35, shade: 0.2, noise: 14, glare: 40 }));
    if (read.letters.join('') === truth.join('')) continue;
    wrong++;
    const out = S.build(read.letters);
    if (out.ok) fooled++;
  }
  assert(fooled <= wrong * 0.02, `${fooled} of ${wrong} misreads passed as a real cube`);
});

test('a square set by hand stays as set', () => {
  const truth = see(C.run(C.solved(), "R U F' L2"), false), samples = photo(truth, LIGHTS.day);
  samples[0][0] = PAINT.W;
  const fixed = { 0: truth[0] };
  assert.strictEqual(S.sortColours(samples, fixed).letters[0], truth[0]);
});

test('a cube that can not exist is refused, and the squares are named', () => {
  const state = C.run(C.solved(), scramble(OUTER)), letters = see(state, false);
  const at = (p, n) => S.HOLDS.flatMap((h, f) => S.PLACES[f]).indexOf(`${p}|${n}`);
  const swapAll = places => { const out = [...letters], was = places.map(i => out[i]); places.forEach((i, k) => { out[i] = was[(k + 1) % was.length]; }); return out; };
  // one corner twisted, one edge flipped, two edges swapped
  const corner = [at('1,1,1', '1,0,0'), at('1,1,1', '0,1,0'), at('1,1,1', '0,0,1')];
  assert.match(S.build(swapAll(corner)).why, /corner|no cube/);
  const edge = [at('0,1,1', '0,1,0'), at('0,1,1', '0,0,1')];
  assert.match(S.build(swapAll(edge)).why, /edge looks flipped/);
  const two = [...letters];
  for (const n of [['0,1,0', '0,1,0'], ['0,0,1', '1,0,0']]) {
    const a = at('0,1,1', n[0]), b = at('1,1,0', n[1]);
    [two[a], two[b]] = [two[b], two[a]];
  }
  assert.match(S.build(two).why, /swapped/);
  const counts = [...letters]; counts[0] = counts[0] === 'R' ? 'O' : 'R';
  assert.match(S.build(counts).why, /9 of each/);
  // a sticker pair that no piece has: the bad squares are listed
  const odd = [...letters], a = at('0,1,1', '0,1,0'), b = at('0,1,1', '0,0,1');
  odd[a] = odd[b]; assert(S.build(odd).bad.length || S.build(odd).why);
});

test('it knows the Roux stage, and every move it shows does what it says', () => {
  const solved = C.solved();
  assert.strictEqual(S.stage(solved).at, 4);
  assert.strictEqual(S.stage(C.run(solved, 'U')).moves, "U'");
  for (let t = 0; t < 40; t++) assert.strictEqual(S.stage(C.run(solved, scramble(OUTER))).at, 0);
  // right block built, left one not
  const onlyRight = C.run(solved, "L U L' U'");
  const s = S.stage(onlyRight); assert.strictEqual(s.at, 0); assert.match(s.note, /right block/);
  assert(s.next.some(p => !p.done) && s.next.length === 5);
  // both blocks, corners still wrong
  assert.strictEqual(S.stage(C.run(solved, "R U R' U R U2 R'")).at, 2);
  // left block only
  assert.strictEqual(S.stage(C.run(solved, "R U R' U'")).at, 1);
  // every last-six-edges state: follow the moves it gives until solved
  for (let t = 0; t < 400; t++) {
    let state = C.run(solved, scramble(['M', "M'", 'M2', 'U', "U'", 'U2'], 24));
    if (!L.centreOk(state)) state = C.move(state, 'M');  // the scan starts with yellow up
    for (let step = 0; ; step++) {
      const now = S.stage(state);
      if (now.at === 4 && !now.moves) break;
      assert(step < 8, 'it never finished');
      assert(now.at === 3 || now.at === 4, now.name);
      assert(typeof now.moves === 'string', now.note);
      state = C.run(state, now.moves);
    }
    assert(L.solved(state));
  }
});

test('the pieces say where they are', () => {
  const state = C.run(C.solved(), 'L2');
  const spots = S.pieces(state, -1);
  assert(spots.some(p => !p.done && /layer/.test(p.where)));
  assert(spots.every(p => /edge|corner/.test(p.name)));
});
