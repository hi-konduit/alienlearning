// The static copy's helpers in Node: the cleaners, parse and the plain word rules, ported from server.py and provider.py.
//   node --test tests/pages.test.js          the tests
//   node tests/pages.test.js wrap <file>      the parity list (tests/test_pages.py): wraps each item for both sides
//   node tests/pages.test.js jsonl           reads one {fn, args} per line, writes one result per line
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { makePages } = require('../app/pages.js');

const P = makePages({ CODE: 24000, LIBS: ['Cube', 'Tables', 'Roux', 'Art', 'music', 'chess', 'space', 'paint', 'flow'],
  STREAMS: { camera: ['camera.pose', 'camera.hands', 'camera.grid', 'camera.motion', 'camera.pixels'], mic: ['mic.level', 'mic.pitch', 'mic.onset'], midi: ['midi.note', 'midi.control'],
    gamepad: ['gamepad.state'], serial: ['serial.line'], hid: ['hid.report'], ble: ['ble.value'], motion: ['motion.tilt'], keys: ['keys.press'] } }, {});

const STEP = { title: 'T', say: 's', do: 'd', tiny: 't', nickname: 'n', story: 's', draw: 'x', check: { q: 'q', options: ['a', 'b', 'c', 'd'], answer: 2, why: 'w' } };
const LESSON = { title: 'L', can: ['a', 'b', 'c'], steps: [STEP, STEP] };
const img = "data:image/jpeg;base64,AAAA";

test('cleanStep mixes options, keeps the right one and follows its reasons', () => {
  const spots = new Set();
  for (let i = 0; i < 60; i++) { const c = P.cleanStep(STEP).check; assert.equal(c.options[c.answer], 'c'); spots.add(c.answer); }
  assert.deepEqual([...spots].sort(), [0, 1, 2, 3]);
  const nope = { ...STEP.check, nope: ['not a', 'not b', 'should be dropped', 'not d'] };
  for (let i = 0; i < 20; i++) { const c = P.cleanStep({ ...STEP, check: nope }).check; assert.deepEqual(Object.fromEntries(c.options.map((o, k) => [o, c.nope[k]])), { a: 'not a', b: 'not b', c: '', d: 'not d' }); }
  for (const bad of [null, 'x', ['only one'], ['', '', '', '']]) assert.equal('nope' in P.cleanStep({ ...STEP, check: { ...STEP.check, nope: bad } }).check, false);
});

test('cleanStep keeps cube moves only when they are real moves', () => {
  assert.equal(P.cleanStep({ ...STEP, moves: " R  U R' U' " }).moves, "R U R' U'");
  for (const bad of [null, 5, ['R'], '', '  ', 'R Q', 'r3', 'X2', 'R_U', 'R U.', 'R-', Array(17).fill('R').join(' ')]) {
    const out = P.cleanStep({ ...STEP, moves: bad }); assert.equal('moves' in out, false, String(bad)); assert.equal(out.title, 'T');
  }
  assert.equal('moves' in P.cleanStep(STEP), false);
});

test('cleanStep and cleanLesson refuse what is not shaped right', () => {
  for (const bad of [{}, { ...STEP, check: { ...STEP.check, answer: true } }, { ...STEP, check: { ...STEP.check, answer: 9 } }, { ...STEP, check: { ...STEP.check, options: ['a', 'a', 'b'] } },
    { ...STEP, check: { ...STEP.check, options: ['a', 'b'] } }, { ...STEP, title: '  ' }, { ...STEP, say: 5 }]) assert.throws(() => P.cleanStep(bad));
  assert.equal(P.cleanLesson(LESSON).steps.length, 2);
  for (const bad of [{ ...LESSON, steps: [STEP] }, { ...LESSON, steps: Array(8).fill(STEP) }, { ...LESSON, can: 'none' }, { ...LESSON, title: '' }]) assert.throws(() => P.cleanLesson(bad));
});

test('cleanTongue only takes a foreign language and its words', () => {
  assert.deepEqual(P.cleanTongue({ lang: 'es_MX', words: [' hola ', 'hola', '', 5, 'x'.repeat(81), 'adios'] }), { lang: 'es-mx', words: ['hola', 'adios'] });
  for (const bad of [null, 'x', { lang: 'en', words: ['hi'] }, { lang: 'english', words: ['a'] }, { lang: 'es', words: [] }, { lang: 'es', words: 'no' }, { words: ['a'] }]) assert.equal(P.cleanTongue(bad), null);
  assert.deepEqual(P.cleanLesson({ ...LESSON, tongue: { lang: 'fr', words: ['bonjour'] } }).tongue, { lang: 'fr', words: ['bonjour'] });
});

test('parse finds the JSON object in an answer, even with thinking or a fence', () => {
  assert.deepEqual(P.parse('{"a": 1}'), { a: 1 });
  assert.deepEqual(P.parse('<think>\nThe learner wants {something}.\n</think>\n\n{"a": 1}'), { a: 1 });
  assert.deepEqual(P.parse('Here you go:\n```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(P.parse('Okay {"a": {"b": "}"}} done'), { a: { b: '}' } });
  assert.deepEqual(P.parse('x </think> {"a": [1, 2]}'), { a: [1, 2] });
  for (const bad of ['', 'no json', '{"a": 1', '<think>still thinking', '[1, 2]', '{"a": 1} {"b": 2}'] ) {
    if (!bad.includes('} {')) assert.throws(() => P.parse(bad), bad);
  }
  assert.deepEqual(P.parse('{"a": 1} {"b": 2}'), { a: 1 });
});

test('a key never shows in an answer, and only good picture data is taken', () => {
  assert.equal(P.hide({ key: 'sk-secret-123' }, 'bad key sk-secret-123 here'), 'bad key [key] here');
  assert.equal(P.hide({ key: 'abc' }, 'abc'), 'abc');
  assert.deepEqual(P.pictures([img, 'javascript:x', img, 5, 'data:image/svg+xml;base64,AA'], 2), [{ type: 'image_url', image_url: { url: img } }, { type: 'image_url', image_url: { url: img } }]);
});

test('addresses: https anywhere, http only on this computer, nothing with a name, password or query', () => {
  assert.equal(P.baseOf('api.example.com'), 'https://api.example.com');
  assert.equal(P.baseOf('api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(P.baseOf('https://x.test/models'), 'https://x.test');
  assert.equal(P.baseOf('https://Example.COM/v1/chat/completions/'), 'https://example.com/v1');
  assert.equal(P.baseOf('http://localhost:11434/v1'), 'http://localhost:11434/v1');
  assert.equal(P.baseOf('http://127.0.0.1:9'), 'http://127.0.0.1:9');
  for (const bad of ['http://api.example.com/v1', 'ftp://x', 'https://u:p@x', 'https://x/?a=1', 'https://x/#a', '', 'https://x y', 'https://' + 'x'.repeat(300)])
    assert.throws(() => P.baseOf(bad), (e) => e.code === 400 && e.field === 'base', bad);
  assert.deepEqual(P.variants('https://a/v1'), ['https://a/v1', 'https://a']);
  assert.deepEqual(P.variants('https://a'), ['https://a', 'https://a/v1']);
});

test('text and number cleaners follow coach.py', () => {
  assert.equal(P.text(' a\u0001b\u007f ', 10), 'ab');
  assert.equal(P.text('abcdef', 3), 'abc');
  assert.equal(P.text(5, 3), '');
  assert.throws(() => P.text(' ', 3, true));
  assert.equal(P.number(true, 0, 1), null); assert.equal(P.number(NaN, 0, 1), null); assert.equal(P.number(5, 0, 1), 1); assert.equal(P.number(-5, 0, 1), 0);
  assert.deepEqual(P.options('camera.grid', { rows: 3.9, cols: 99, box: { x: 0, y: 0, w: 0, h: 1 } }), { rows: 3, cols: 12 });
  assert.deepEqual(P.options('serial.line', { baud: 115200 }), { baud: 115200 });
  assert.deepEqual(P.options('serial.line', { baud: 7200 }), {});
  assert.deepEqual(P.options('ble.value', { services: ['heart_rate', 'x'.repeat(41), 7, -1, 0x10000, 'a b'] }), { services: ['heart_rate', 7] });
  assert.deepEqual(P.options('mic.level', { rows: 3 }), {});
});

test('devices keep only known kinds and streams', () => {
  const out = P.devices([{ kind: 'mic', name: 'Mic 1', state: 'ready', streams: ['mic.onset'] }, { kind: 'gamepad', state: 'what' }, { kind: 'nope' }, 5, { kind: 'camera', streams: [] }, { kind: 'keys', streams: 'x' }]);
  assert.deepEqual(out, [{ kind: 'mic', name: 'Mic 1', state: 'ready', streams: ['mic.onset'] }, { kind: 'gamepad', name: '', state: 'none', streams: ['gamepad.state'] },
    { kind: 'camera', name: '', state: 'none', streams: ['camera.pose', 'camera.hands', 'camera.grid', 'camera.motion', 'camera.pixels'] }, { kind: 'keys', name: '', state: 'none', streams: ['keys.press'] }]);
});

test('clean(plan) follows coach.py: devices, live.look, code fence, libs', () => {
  const have = (found) => { const out = {}; for (const d of P.devices(found)) if (d.state === 'ready' || d.state === 'ask') { out[d.kind] ??= { streams: new Set(), options: {} }; d.streams.forEach(s => out[d.kind].streams.add(s)); } return out; };
  const found = [{ kind: 'mic', state: 'ready' }, { kind: 'camera', state: 'ask' }];
  const plan = { title: ' T ', why: 'w', needs: [{ kind: 'mic', streams: ['mic.pitch', 'mic.level', 'nope'] }, { kind: 'serial', streams: { 'serial.line': {} } }], backdrop: null,
    steps: [{ title: 'a', say: 's', do: 'd' }, { title: 'b', do: 'e' }], safety: '', libs: ['music', 'nope'], code: '```js\nconst x = live.lib.music; if (0) live.lib?.paint.q;\n```' };
  assert.deepEqual(P.clean(plan, have(found)), { title: 'T', why: 'w', needs: [{ kind: 'mic', streams: { 'mic.pitch': {}, 'mic.level': {} }, why: '', must: true }], backdrop: null, setup: '',
    steps: [{ title: 'a', say: 's', do: 'd' }, { title: 'b', say: '', do: 'e' }], safety: '', libs: ['music', 'paint'], code: 'const x = live.lib.music; if (0) live.lib?.paint.q;' });
  const look = P.clean({ ...plan, needs: [], code: "live.look('x')" }, have(found));
  assert.deepEqual(look.needs, [{ kind: 'camera', streams: {}, why: 'so Alien can look', must: true }]);
  for (const bad of [{ ...plan, needs: [{ kind: 'serial' }] }, { ...plan, steps: [{ title: 'a', do: 'd' }] }, { ...plan, code: '  ' }, { ...plan, code: 'x '.repeat(13000) }, { ...plan, title: '' }]) assert.throws(() => P.clean(bad, have(found)));
});

test('chat retries without response_format, reasoning or max_tokens, and says plain words on errors', async () => {
  const calls = []; let why = [];
  const respond = (url, o) => {
    const body = JSON.parse(o.body); calls.push({ url, body, headers: o.headers, o });
    const drop = why.shift();
    if (drop) return new Response(JSON.stringify({ error: { message: `Unsupported parameter: '${drop}' is not supported.` } }), { status: 400 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok": true} ' + (o.headers.Authorization || '') } }] }), { status: 200 });
  };
  const old = global.fetch; global.fetch = async (url, o) => respond(url, o);
  try {
    const p = { preset: 'other', name: 'Home', base: 'http://127.0.0.1:1/v1', where: 'pc', key: 'sk-abcdef-123', model: 'm', short: 'Home' };
    const messages = [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }];
    why = ['response_format', 'reasoning', 'max_tokens', 'max_completion_tokens'];
    const text = await P.chat(p, 'm', messages, true, 100, 5);
    assert.equal(text, '{"ok": true} Bearer [key]');
    assert.deepEqual(calls.map(c => Object.keys(c.body).filter(k => /format|reason|tokens/.test(k)).join()).filter(Boolean), ['response_format,reasoning,max_tokens', 'reasoning,max_tokens', 'max_tokens', 'max_completion_tokens']);
    assert.deepEqual(calls[0].headers, { 'Content-Type': 'application/json', Authorization: 'Bearer sk-abcdef-123' });
    assert.deepEqual([calls[0].o.redirect, calls[0].o.credentials, calls[0].o.referrerPolicy], ['error', 'omit', 'no-referrer']);
    // It remembers, so the next call starts without them.
    calls.length = 0; await P.chat(p, 'm', messages);
    assert.equal(Object.keys(calls[0].body).filter(k => /format|reason|tokens/.test(k)).length, 0);
  } finally { global.fetch = old; }
});

test('chat error words never pass on what the service said', async () => {
  const old = global.fetch, p = { preset: 'other', name: 'Home', base: 'http://127.0.0.1:1/v1', where: 'internet', key: 'sk-secret-xyz', model: 'm', short: 'Home' };
  const say = (status, body, extra = {}) => { global.fetch = async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, ...extra }); };
  try {
    say(401, { error: 'Incorrect API key provided: sk-secret-xyz' });
    await assert.rejects(P.chat(p, 'm', [{ role: 'user', content: 'x' }]), (e) => e.message === 'Home says that key is not right. Copy it again and paste it in Settings.' && !e.message.includes('sk-'));
    say(400, { error: "Unsupported parameter: 'response_format' is bad" });
    await assert.rejects(P.chat(p, 'm', [{ role: 'user', content: [{ type: 'text', text: 'x' }, { type: 'image_url', image_url: { url: img } }] }]), (e) => /could not take that picture or file/.test(e.message));
    global.fetch = async () => { throw new TypeError('fetch failed'); };
    await assert.rejects(P.chat(p, 'm', [{ role: 'user', content: 'x' }]), (e) => /I can't reach Home/.test(e.message));
  } finally { global.fetch = old; }
});

// ---------- parity: tests/test_pages.py sends a list and compares both sides ----------
const parity = {
  parse: (x) => P.parse(x),
  hide: (key, text) => P.hide({ key }, text),
  pictures: (x, n) => P.pictures(x, n),
  cleanTongue: (x) => P.cleanTongue(x),
  cleanMoves: (x) => P.cleanMoves(x),
  cleanStep: (x) => P.cleanStep(x),
  cleanLesson: (x) => P.cleanLesson(x),
  text: (v, n, need) => P.text(v, n, need),
  number: (v, a, b) => P.number(v, a, b),
  options: (s, o) => P.options(s, o),
  devices: (x) => P.devices(x),
  clean: (d, have) => P.clean(d, have),
};

if (process.argv[2] === 'jsonl') {
  for (const line of fs.readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const item = JSON.parse(line), [fn, args] = Array.isArray(item) ? item : [item.fn, item.args];  // [fn, args] or {fn, args}
    try {
      const have = fn === 'clean' ? Object.fromEntries(Object.entries(args[1]).map(([k, v]) => [k, { streams: new Set(v.streams), options: v.options }])) : null;
      const out = have ? P.clean(args[0], have) : parity[fn](...args);
      process.stdout.write(JSON.stringify({ ok: true, value: out }) + '\n');
    } catch { process.stdout.write(JSON.stringify({ ok: false }) + '\n'); }
  }
  process.exit(0);  // no tests when called as a helper
}
module.exports = { P, parity };
