// The crane pictures: the shapes follow from the folds, and every stage of projects.py has one.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const Fold = require('../app/fold.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
test('the folded edges keep their length', () => {
  const { K, H, TIP, NX, NY } = Fold.corners;
  near(1 - H, Math.SQRT2);                       // the side of the square base lands on the middle line
  near(H - TIP, Math.SQRT2);                     // and swings up with the petal fold
  near(Math.atan(K / (1 - H)), Math.PI / 8);     // half of 45 degrees
  near(Math.atan(NX / (1 - NY)), Math.PI / 16);  // half of that again
  near((NX - 0) / (NY - TIP), K / (H - TIP));    // the narrow legs start on the edge of the wing
});
test('every stage has its picture', () => {
  assert.deepEqual(Fold.names, Array.from({ length: 8 }, (_, i) => `crane-${i + 1}`));
  for (const n of Fold.names) { const s = Fold.svg(n, 'a "b"'); assert.ok(!/NaN|undefined/.test(s), n); assert.ok(s.includes('aria-label="a &#34;b&#34;"')); }
  assert.equal(Fold.svg('nope', ''), ''); assert.equal(Fold.svg('constructor', ''), '');
});
test('the page loads it before it is used', () => {
  const page = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
  assert.ok(page.indexOf('fold.js') > 0 && page.indexOf('fold.js') < page.indexOf('styled.js'));
});
