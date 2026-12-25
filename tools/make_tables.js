// Works out the answer for every last-six-edges case and writes app/tables.js.
// Run: node tools/make_tables.js   (tests/cube.test.js proves each answer)
const fs = require('fs'), path = require('path');
const C = require('../app/cube.js'), L = require('../app/lse.js');
const GENS = ['M', "M'", 'M2', 'U', "U'", 'U2'];
const key = s => s.filter(k => C.home(k)[0] === 0 || C.home(k)[1] === 1).map(k => k.p + '/' + k.n).join();
function solve(start, goal, max, id = key) {
  const seen = new Set([id(start)]); let front = [[start, []]];
  for (let d = 0; d <= max; d++) {
    for (const [s, a] of front) if (goal(s)) return a.join(' ');
    const next = [];
    for (const [s, a] of front) for (const g of GENS) {
      if (a.length && a[a.length - 1][0] === g[0]) continue;
      const n = C.move(s, g), k = id(n);
      if (!seen.has(k)) { seen.add(k); next.push([n, [...a, g]]); }
    }
    front = next;
  }
  throw new Error('no answer');
}
const S = C.solved(), flip = {}, sides = {}, middle = {};
// 1. every pattern of flipped edges
const quick = s => L.bad(s).join() + L.centreOk(s);
let seen = new Set([quick(S)]), front = [S];
while (front.length) {
  const next = [];
  for (const s of front) {
    const k = L.bad(s).join();
    if (L.centreOk(s) && !(k in flip)) flip[k] = solve(s, t => L.centreOk(t) && !L.bad(t).length, 12, quick);
    for (const g of GENS) { const n = C.move(s, g), q = quick(n); if (!seen.has(q)) { seen.add(q); next.push(n); } }
  }
  front = next;
}
// 2 and 3. every position once no edge is flipped
const good = new Map([[key(S), S]]), queue = [S];
while (queue.length) {
  const s = queue.shift();
  for (const m of ['U', "U'", 'M2', "M' U2 M", "M U2 M'", 'M U2 M', "M' U2 M'"]) {
    const n = C.run(s, m), k = key(n);
    if (!good.has(k) && L.centreOk(n) && !L.bad(n).length) { good.set(k, n); queue.push(n); }
  }
}
for (const s of good.values()) {
  const k = [L.where(s, 'UL'), L.where(s, 'UR')].sort().join();
  if (!(k in sides)) sides[k] = solve(s, L.sidesUnder, 7);
  if (L.sidesHome(s)) middle[L.middleKey(s)] = solve(s, L.solved, 9);
}
fs.writeFileSync(path.join(__dirname, '../app/tables.js'),
  `// Made by tools/make_tables.js. Do not edit by hand.\n(function (r) { const t = ${JSON.stringify({ flip, sides, middle }, null, 1)};\nif (typeof module !== 'undefined' && module.exports) module.exports = t; else r.Tables = t; })(this);\n`);
console.log(Object.keys(flip).length, Object.keys(sides).length, Object.keys(middle).length);
