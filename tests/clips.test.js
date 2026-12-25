const test = require('node:test'), assert = require('node:assert');
globalThis.window = {}; require('../app/clips.js');
const all = Object.values(window.CLIPS).flat();
test('every clip has an id, a title and a short whole-second range', () => {
  for (const c of all) { assert.match(c.id, /^[\w-]{11}$/); assert.ok(c.title); assert.ok(Number.isInteger(c.start) && Number.isInteger(c.end) && c.end > c.start && c.end - c.start <= 20, c.id + c.start); }
});
test('the Magnus clip stops at 1351, before the part that is not for the app', () => {
  assert.ok(all.filter(c => c.id === '1aFDae2qZDg').every(c => c.end <= 1351));
});
