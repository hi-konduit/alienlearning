// The web copy's answers in app/pages.js. The same inputs also go through the Python side in tests/test_pages.py.
// For that, with { P, cases } as JSON on stdin:
//   node tests/pages.test.js answers   what pages.js makes of each [function, ...inputs]
//   node tests/pages.test.js prompts   what pages.js sends for each [route, body]
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs');
const { makePages } = require('../app/pages.js'), { Chess } = require('../app/tools/chess.js');
const PRESETS = { openrouter: { name: 'OpenRouter', base: 'https://openrouter.test/v1', where: 'internet' }, other: { name: 'Other', base: null } };
const LITTLE = { COACH: 'You are Alien.', DOT: 'data:image/png;base64,AAAA', PRESETS, STREAMS: { mic: ['mic.level', 'mic.pitch'], camera: ['camera.grid'] }, LIBS: ['music', 'chess'], CODE: 100, ASK: 'Asks: @@question@@ in @@lesson@@' };

const said = (content, status = 200) => new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content } }] }) : content, { status });
// A browser with nothing but storage, and an AI that answers with what this function gives.
function copy(answer = () => said('{"ok": true, "say": "Hi!"}'), kept = {}) {
  const win = { sessionStorage: {}, localStorage: {}, atob, ...kept }, sent = [];
  global.fetch = async (url, o) => { const got = { url, ...o, body: o.body && JSON.parse(o.body) }; sent.push(got); return answer(got, sent.length); };
  return { win, sent, pages: makePages(LITTLE, win) };
}
const STEP = { title: 'T', say: 's', do: 'd', tiny: 't', nickname: 'n', story: 's', draw: 'x', check: { q: 'q', options: ['a', 'b', 'c', 'd'], answer: 2, why: 'w' } };
const LESSON = { title: 'L', can: ['a', 'b', 'c'], steps: [STEP, STEP] }, ROUTE = { kind: 'knowledge', hobby: 'x', level: 'beginner', goal: 'Know x.', notes_are: 'none' };
const OR = { preset: 'openrouter', key: 'sk-secret-123', model: 'm' };

const helper = { answers: ({ P, cases }) => {
  const pages = makePages(P, { Chess });
  return cases.map(([fn, ...inputs]) => { try { return { value: pages[fn](...inputs) }; } catch { return null; } });
}, prompts: async ({ P, cases }) => {
  let got = [], route, lesson;
  copy(({ body }) => {
    const words = body.messages[1].content; got.push(words);
    if (typeof words === 'string' && words.startsWith('Sort this')) return said(JSON.stringify(route));
    if (typeof words === 'string' && words.startsWith('You are now the strict fact checker')) return said('{"wrong": false}');
    return said(JSON.stringify(body.stream ? lesson : { ok: true }));
  });
  const real = makePages({ ...P, PRESETS }, { atob, Chess }), out = [];
  await real.api('provider', OR);
  for (const [path, { _route, _lesson, ...body }] of cases) {
    got = []; route = _route || ROUTE; lesson = _lesson || LESSON;
    if (path !== 'lesson') { await real.api(path, body).catch(() => {}); out.push(got.slice(0, 1)); continue; }
    await real.live(body, () => {}); const wrote = got.filter(w => (typeof w === 'string' ? w : w[0].text).startsWith('Make one lesson.')); out.push([got[0], wrote[0], wrote[1], got.find(w => typeof w === 'string' && w.includes('Steps before it: []'))]);
  }
  return out;
} }[process.argv[2]];
if (helper) Promise.resolve(helper(JSON.parse(fs.readFileSync(0, 'utf8')))).then(out => process.stdout.write(JSON.stringify(out)));
else {
  test('a key goes only to the AI it was typed for, and never shows up again', async () => {
    const { pages, sent } = copy();
    assert.deepEqual([(await pages.status()).key, (await pages.state()).ready], [false, false]);
    await assert.rejects(pages.api('ask', { question: 'why?' }), /I need an AI key first/);
    assert.equal(sent.length, 0);
    const state = await pages.api('provider', OR);
    assert.equal(state.ready, true); assert.equal(state.active, 'openrouter'); assert.ok(!JSON.stringify(state).includes('sk-secret'));
    assert.equal((await pages.status()).key, true);
    assert.deepEqual(await pages.api('ask', { question: 'why?', lesson: '@@question@@' }), { say: 'Hi!' });
    assert.equal(sent.at(-1).body.messages[1].content, 'Asks: why? in @@question@@');  // a marker typed by the learner stays as typed
    for (const s of sent) { assert.equal(s.url, 'https://openrouter.test/v1/chat/completions'); assert.deepEqual([s.redirect, s.credentials, s.referrerPolicy, s.headers.Authorization], ['error', 'omit', 'no-referrer', 'Bearer sk-secret-123']); }
    // A new address needs the key again. Nothing is sent before that.
    await pages.api('provider', { preset: 'other', base: 'https://a.test/v1', key: 'sk-other-456', model: 'm' });
    const n = sent.length;
    await assert.rejects(pages.api('provider', { id: 'other-1', base: 'https://b.test/v1', model: 'm' }), /new address, so paste the key again/);
    await assert.rejects(pages.api('provider/models', { id: 'other-1', base: 'https://b.test/v1' }), /new address, so paste the key again/);
    assert.equal(sent.length, n);
  });

  test('a key lasts as long as the tab, or longer only when the learner says so', async () => {
    const { pages, win } = copy();
    await pages.api('provider', OR);
    assert.ok(!JSON.stringify(win.localStorage).includes('sk-secret'));
    assert.equal((await makePages(LITTLE, { sessionStorage: win.sessionStorage, localStorage: {} }).status()).key, true);   // the page is loaded again
    assert.equal((await makePages(LITTLE, { sessionStorage: {}, localStorage: win.localStorage }).status()).key, false);    // a new tab
    await pages.api('provider', { ...OR, key: '', remember: true });
    const later = makePages(LITTLE, { sessionStorage: {}, localStorage: win.localStorage });
    assert.equal((await later.status()).key, true); assert.equal((await later.state()).list[0].remember, true);
    await pages.api('provider', { ...OR, key: '', remember: false });   // unticked: forgotten
    assert.deepEqual(win.localStorage, {});
    await pages.api('provider', { ...OR, remember: true });
    assert.deepEqual((await pages.api('provider/remove', { id: 'openrouter' })).list, []);
    assert.deepEqual(win.localStorage, {}); assert.ok(!JSON.stringify(win).includes('sk-secret'));
    const none = makePages(LITTLE, {});   // storage is blocked: it still works
    assert.equal((await none.api('provider', OR)).ready, true);
  });

  test('Hack Club: the honest note, and not one request', async () => {
    const { pages, sent } = copy();
    const hack = (await pages.state()).presets.find(p => p.id === 'hackclub');
    assert.match(hack.note, /does not work on this web page/);
    for (const b of [{ preset: 'hackclub', key: 'sk-hc-v1-abc', model: 'm' }, { preset: 'other', base: 'https://ai.hackclub.com/proxy/v1', key: 'sk-hc-v1-abc', model: 'm' }])
      for (const path of ['provider', 'provider/models']) await assert.rejects(pages.api(path, b), /does not work on this web page/);
    assert.equal(sent.length, 0);
  });

  test('an AI that does not work is not saved, and its own words are not shown', async () => {
    const { pages } = copy(() => said('Incorrect key sk-secret-123', 401));
    await assert.rejects(pages.api('provider', OR), e => /OpenRouter says that key is not right/.test(e.message) && !e.message.includes('sk-secret'));
    assert.deepEqual((await pages.state()).list, []);
    for (const [answer, words] of [[() => said('x', 500), /error 500/], [() => new Response('<html>'), /could not read/], [() => { throw new TypeError('Failed to fetch'); }, /can’t reach OpenRouter/]])
      await assert.rejects(copy(answer).pages.api('provider', OR), words);
    await assert.rejects(copy(() => said('hello there')).pages.api('provider', OR), /scrambled/);
    await assert.rejects(copy().pages.api('provider', { ...OR, model: '' }), /name of a model/);
    await assert.rejects(copy(({ body }) => (body.model === 'eye' ? said('no', 400) : said('{"ok": true}'))).pages.api('provider', { ...OR, vision: 'eye' }), /The vision model did not work/);
  });

  test('settings a model refuses are left out, and it remembers which', async () => {
    const refused = ['response_format', 'reasoning', 'max_tokens'];
    const { pages, sent } = copy(({ body }) => { const no = refused.find(k => k in body); return no ? said(`Unsupported parameter: '${no}'`, 400) : said('{"ok": true, "say": "Hi!"}'); });
    await pages.api('provider', OR);
    assert.equal(sent.length, 4); assert.deepEqual(Object.keys(sent[3].body), ['model', 'messages', 'max_completion_tokens']);
    await pages.api('ask', { question: 'why?' });
    assert.equal(sent.length, 5);
  });

  test('a slip with /v1 in the address is put right', async () => {
    const { pages, sent } = copy(({ url }) => (url.startsWith('https://a.test/v1/') ? said('{"ok": true}') : said('no', 404)));
    const state = await pages.api('provider', { preset: 'other', base: 'a.test', key: 'sk-other-456', model: 'm' });
    assert.equal(state.list[0].base, 'https://a.test/v1'); assert.equal(sent.length, 2);
  });

  test('the list of models is tidy', async () => {
    const { pages } = copy(() => new Response(JSON.stringify({ data: [{ id: 'b' }, 'a', { name: 'c' }, { id: 7 }, null, { id: 'b' }, { id: 'x\ny' }, { id: 'sk-secret-123' }] })));
    assert.deepEqual(await pages.api('provider/models', OR), { models: ['a', 'b', 'c'] });
  });

  test('addresses: https anywhere, http only on this computer', () => {
    const { baseOf } = makePages(LITTLE);
    for (const [typed, base] of [['api.example.com', 'https://api.example.com'], ['https://Example.COM//v1/chat/completions/', 'https://example.com/v1'], ['https://x.test/v1/models', 'https://x.test/v1'], ['http://localhost:11434/v1', 'http://localhost:11434/v1'], ['http://127.0.0.1:9', 'http://127.0.0.1:9']])
      assert.equal(baseOf(typed), base);
    for (const no of ['http://api.example.com/v1', 'http://192.168.1.5/v1', 'ftp://x', 'https://u:p@x', 'https://x/?a=1', 'https://x/#a', '', 'https://x y', 'https://' + 'x'.repeat(300), 'javascript:alert(1)'])
      assert.throws(() => baseOf(no), e => e.field === 'base', no);
  });

  test('what only the app can do says so', async () => {
    const { pages, sent } = copy(); await pages.api('provider', OR); const n = sent.length;
    const pdf = { name: 'a.pdf', data: 'data:application/pdf;base64,' + btoa('%PDF-1.7 x') };
    await assert.rejects(pages.api('lesson', { topic: 'x', link: 'https://youtu.be/abcdefghijk' }), e => /YouTube links only work in the app/.test(e.message) && e.field === 'link');
    await assert.rejects(pages.api('lesson', { topic: 'x', files: [pdf] }), /PDFs in the app/);
    for (const path of ['draw', 'say', 'voice']) await assert.rejects(pages.api(path, {}), /only in the app on your computer/);
    assert.equal(sent.length, n);
  });
}
