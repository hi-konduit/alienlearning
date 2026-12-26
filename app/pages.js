// The copy for GitHub Pages has no server, so this file answers api() the way server.py, coach.py and provider.py do,
// with the learner's own AI key. Only the static copy loads it. prompts.js, made by tools/build_pages.py, holds
// window.PROMPTS: the words the Python side sends, with markers such as @@topic@@ where the learner's words go.
function makePages(P, win = {}) {
  const HACK = 'A Hack Club AI key does not work on this web page: Hack Club AI does not answer web pages, and its rules do not allow a public proxy. Use it in the app on your computer. Here you can use OpenRouter, OpenAI or another AI.';
  class Oops extends Error { constructor(text, field, status) { super(text); this.field = field; this.status = status; } }
  const bad = () => new TypeError('bad shape');

  // ---------- cleaning, the same rules as in Python ----------
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const obj = v => { if (!isObj(v)) throw bad(); return v; };
  const arr = v => { if (!Array.isArray(v)) throw bad(); return v; };
  const str = v => String(v || '').trim();
  const cut = (s, n) => (s.length <= n ? s : Array.from(s).slice(0, n).join(''));  // counts letters like Python, so an emoji is never split
  const words = (v, most = 900) => { if (typeof v !== 'string' || !v.trim()) throw bad(); return cut(v.trim(), most); };
  const text = (v, most, need = false) => {
    const out = typeof v === 'string' ? cut(v.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim(), most) : '';
    if (need && !out) throw bad();
    return out;
  };
  const number = (v, low, high) => (Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : null);
  const WAYS = ['tiny', 'nickname', 'story', 'draw'];
  function cleanMoves(m) {
    const toks = typeof m === 'string' ? m.trim().split(/\s+/) : [];
    return toks.length <= 16 && toks.length && toks.every(t => /^[RLUDFBrlufMxyz]['2]*$/.test(t)) ? toks.join(' ') : null;
  }
  function cleanTongue(t) {
    if (!isObj(t) || !Array.isArray(t.words)) return null;
    const lang = str(t.lang).toLowerCase().replaceAll('_', '-');
    const found = [...new Set(t.words.filter(w => typeof w === 'string').map(w => w.trim()).filter(w => w && w.length <= 80))].slice(0, 80);
    return found.length && /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(lang) && lang.split('-')[0] !== 'en' ? { lang, words: found } : null;
  }
  function cleanStep(s) {
    const c = obj(obj(s).check), options = arr(c.options).map(o => words(String(o), 160)), right = options[c.answer];
    if (!Number.isInteger(c.answer) || right === undefined || options.length < 3 || new Set(options).size !== options.length) throw bad();
    // One line per wrong option that names the mistake. A step without them is still good.
    const nope = new Map(Array.isArray(c.nope) && c.nope.length === options.length ? options.map((o, i) => [o, cut(str(c.nope[i]), 200)]) : []);
    // The AI likes to put the right answer first. Mix them, so the spot gives nothing away.
    for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    const out = { title: words(s.title, 60), say: words(s.say), do: words(s.do), ...Object.fromEntries(WAYS.map(w => [w, words(s[w])])),
      check: { q: words(c.q, 300), options, answer: options.indexOf(right), why: words(c.why, 400) } };
    if ([...nope.values()].some(Boolean)) out.check.nope = options.map(o => (o === right ? '' : nope.get(o)));
    const moves = cleanMoves(s.moves);
    return moves ? { ...out, moves } : out;
  }
  function cleanLesson(d) {
    const steps = arr(obj(d).steps).map(cleanStep);
    if (steps.length < 2 || steps.length > 7) throw bad();
    const tongue = cleanTongue(d.tongue);
    return { title: words(d.title, 80), can: arr(d.can).map(c => words(c, 140)).slice(0, 3), steps, ...(tongue && { tongue }) };
  }
  const pictures = (items, most) => (Array.isArray(items) ? items : []).filter(i => typeof i === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(i))
    .slice(0, most).map(url => ({ type: 'image_url', image_url: { url } }));
  // JSON with the spaces that Python's json.dumps puts in, so a prompt is the same on both sides.
  const jd = v => (Array.isArray(v) ? `[${v.map(jd).join(', ')}]` : isObj(v) ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${jd(x)}`).join(', ')}}` : JSON.stringify(v ?? null));

  // The JSON object in an answer, also when it comes with thinking out loud or a code fence around it.
  function firstObject(s) {
    const at = s.indexOf('{'); let depth = 0, inside = false, out = '';
    if (at < 0) return null;
    for (let i = at; i < s.length; i++) {
      const c = s[i];
      if (inside && c < ' ') { out += '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'); continue; }  // a real new line inside a text: JSON.parse would refuse it
      out += c;
      if (inside) { if (c === '\\') out += s[++i] ?? ''; else if (c === '"') inside = false; }
      else if (c === '"') inside = true;
      else if (c === '{') depth++;
      else if (c === '}' && !--depth) { try { return JSON.parse(out); } catch { return null; } }
    }
    return null;
  }
  function parse(answer) {
    let t = answer.trim();
    if (!t.startsWith('{')) {
      t = t.replace(/^<(think|thinking|reasoning)>[^]*?<\/\1>/, '').trim();
      const end = t.indexOf('</think>');
      if (end >= 0 && !t.slice(0, end).includes('<think>')) t = t.slice(end + 8).trim();  // the opening tag can be missing
      if (/^<(think|thinking|reasoning)>/.test(t)) throw bad();  // cut off while still thinking
    }
    for (const part of [...[...t.matchAll(/```(?:json)?[ \t]*\n(\{[^]*?\})\s*```/g)].map(m => m[1]), t]) {
      const out = firstObject(part);
      if (out) return out;
    }
    throw bad();
  }

  // ---------- the AI: addresses, keys and calls ----------
  const LOCAL = /^(localhost|127(\.\d+){3}|\[::1\])$/, whereOf = base => (LOCAL.test(new URL(base).hostname) ? 'pc' : 'internet');
  function baseOf(typed) {
    const no = why => { throw new Oops(why, 'base'); }, t = str(typed);
    if (!t || t.length > 300 || /[\s\\\x00-\x1f\x7f]/.test(t)) no('Type the address of your AI, like https://api.example.com/v1.');
    let u; try { u = new URL(t.includes('://') ? t : 'https://' + t); } catch { no('That address does not look right.'); }
    if (!/^https?:$/.test(u.protocol)) no('The address has to start with http:// or https://.');
    if (u.username || u.password) no('Take the name and password out of the address. Put the key in the key box.');
    if (/[?#]/.test(t)) no('Take everything after ? or # out of the address.');
    if (/(^|\.)hackclub\.com$/.test(u.hostname)) no(HACK);
    if (u.protocol === 'http:' && !LOCAL.test(u.hostname)) no('http:// is only for an AI on this computer. Use an https:// address.');
    return u.origin + u.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '').replace(/\/(chat\/completions|completions|models)$/, '').replace(/(\/v1)+$/, '/v1');
  }
  // The address as typed, then with /v1 added or taken away: the two usual slips.
  const variants = base => [base, base.endsWith('/v1') ? base.slice(0, -3) : base + '/v1'];
  const hide = (p, t) => (p.key.length >= 6 ? t.replaceAll(p.key, '[key]') : t);

  // Plain words for a call that did not work. The AI service's own text is never passed on.
  function failed(p, status) {
    const who = p.name;
    return new Oops({ 401: `${who} says that key is not right. Copy it again and paste it in Settings.`, 402: `${who} says there is no money left on your account.`,
      403: `${who} blocked this. Check your account there.`, 404: `${who} does not know that model, or the address is wrong. Check both in Settings.`,
      413: 'That file is too big for the AI. Try a smaller one.', 429: 'Too many questions at once. Wait a minute and try again.' }[status] || `${who} had a problem (error ${status}). Try again.`, undefined, status);
  }
  // One request. Gives { data } or { status, said }, or throws plain words. The key goes to this one address: no redirects, no cookies.
  async function call(p, path, body, seconds = 30) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), seconds * 1000);
    let r, raw;
    try {
      r = await fetch(p.base + path, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(p.key && { Authorization: 'Bearer ' + p.key }) },
        body: body && JSON.stringify(body), redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
      raw = await r.text();
    } catch {
      if (stop.signal.aborted) throw new Oops(`${p.name} took too long. Try again.`);
      // A browser does not say why: no internet, a wrong address and an AI that refuses web pages all look the same.
      throw new Oops(whereOf(p.base) === 'pc' ? `I can’t reach ${p.name} on this computer. Check that it runs and that it allows web pages to use it.`
        : `I can’t reach ${p.name}. Check your internet and the address. Some AI services do not answer web pages at all.`);
    } finally { clearTimeout(timer); }
    if (!r.ok) return { status: r.status, said: raw };
    try { return { data: JSON.parse(raw) }; } catch { return { data: null }; }
  }
  // What a model does not take is left out and remembered, like in provider.py.
  const quirks = new Map();
  async function chat(p, model, messages, think = true, tokens = 16000, seconds = 110) {
    const id = p.base + ' ' + model, off = new Set(quirks.get(id));
    for (let round = 0; round < 5; round++) {
      const body = { model, messages };
      if (!off.has('format')) body.response_format = { type: 'json_object' };
      if (!off.has('reasoning')) body.reasoning = think ? { effort: think === true ? 'high' : think } : { enabled: false };
      if (!off.has('tokens')) body[off.has('old tokens') ? 'max_completion_tokens' : 'max_tokens'] = tokens;
      const r = await call(p, '/chat/completions', body, whereOf(p.base) === 'pc' ? seconds * 3 : seconds);  // a model on this computer is slow
      if (!r.status) {
        if (r.data === null) throw new Oops(`${p.name} sent something I could not read. Check the address in Settings.`);
        quirks.set(id, off);
        const said = r.data.choices?.[0]?.message?.content;
        return hide(p, Array.isArray(said) ? said.map(x => x?.text || '').join('') : String(said || ''));
      }
      const before = off.size, refuses = name => name in body && r.said.includes(name);
      if (r.status === 400 || r.status === 422) {
        if (refuses('response_format')) off.add('format');
        if (refuses('reasoning')) off.add('reasoning');
        if (refuses('max_completion_tokens')) off.add('tokens'); else if (refuses('max_tokens')) off.add('old tokens');
        if (off.size === before && messages.some(m => Array.isArray(m.content))) throw new Oops(`${p.name} could not take that picture or file. Pick a vision model in Settings that can see pictures.`);
      }
      if (off.size === before) throw failed(p, r.status);
    }
    throw new Oops(`${p.name} does not accept what I send. Try another model.`);
  }

  // ---------- what is saved ----------
  // { active, list: [{ id, preset, name, base, model, vision, key, remember }] }. sessionStorage lasts as long as the tab.
  // localStorage lasts, so it only gets what the learner ticked "Remember" for.
  const KEEP = 'alien-ai', read = where => { try { const d = JSON.parse(win[where][KEEP]); return Array.isArray(d.list) ? d : null; } catch { return null; } };
  const mine = read('sessionStorage') || read('localStorage') || { active: '', list: [] };
  function keep() {
    const put = (where, list) => { try { if (list) win[where][KEEP] = JSON.stringify({ active: mine.active, list }); else delete win[where][KEEP]; } catch { /* blocked: it stays in memory */ } };
    const lasting = mine.list.filter(e => e.remember);
    put('sessionStorage', mine.list); put('localStorage', lasting.length ? lasting : null);
  }
  const ready = e => !!e && (!!e.key || whereOf(e.base) === 'pc');
  const active = () => mine.list.find(e => e.id === mine.active);
  const state = () => ({ active: mine.active, ready: ready(active()), list: mine.list.map(({ key, ...e }) => ({ ...e, where: whereOf(e.base), hasKey: !!key })),
    presets: [...Object.entries(P.PRESETS).map(([id, p]) => ({ id, name: p.name, base: p.base, where: p.where, model: '', keys: p.keys || '' })), { id: 'hackclub', name: 'Hack Club AI', note: HACK }] });
  const line = (v, most = 200) => cut(String(v || '').replace(/[\x00-\x1f\x7f]/g, '').trim(), most);
  // What the settings form asks for, checked, with the saved key only if the address is still its own.
  function wanted(b) {
    const old = mine.list.find(e => e.id === b.id), preset = old ? old.preset : b.preset;
    if (preset === 'hackclub') throw new Oops(HACK);
    if (!Object.hasOwn(P.PRESETS, preset)) throw new Oops('Pick which AI to use.');
    const other = preset === 'other', p = P.PRESETS[preset], base = other ? baseOf(b.base) : p.base;
    let id = old ? old.id : preset, key = str(b.key);
    if (other && !old) { let n = 1; while (mine.list.some(e => e.id === `other-${n}`)) n++; id = `other-${n}`; }
    const had = mine.list.find(e => e.id === id);
    if (key && !/^[\x21-\x7e]{1,500}$/.test(key)) throw new Oops('That does not look like a key. Copy it again.', 'key');
    if (!key && had?.key) {
      if (!variants(base).includes(had.base)) throw new Oops('That is a new address, so paste the key again. A key only goes where it was saved for.', 'key');
      key = had.key;
    }
    if (!key && whereOf(base) === 'internet') throw new Oops(`${other ? 'This AI' : p.name} needs a key. Paste it in the key box.`, 'key');
    return { id, preset, name: other ? new URL(base).host.slice(0, 40) : p.name, base, key, model: line(b.model), vision: line(b.vision), remember: !!b.remember };
  }
  const system = content => [{ role: 'system', content: P.COACH }, { role: 'user', content }];
  // Tries the address as typed, then the usual slip. what(p) throws a 404 when it is the wrong one.
  async function eachBase(p, what) {
    let first;
    for (const base of p.preset === 'other' ? variants(p.base) : [p.base]) {
      try { return await what({ ...p, base }); } catch (e) { if (e.status !== 404 && e.status !== 405) throw e; first ??= e; }
    }
    throw first;
  }
  // A tiny real question first: only an AI that works is saved.
  async function saveProvider(b) {
    const p = wanted(b), hello = 'Reply with {"ok": true}';
    if (!p.model) throw new Oops('Type the name of a model, or pick one from the list.', 'model');
    const good = await eachBase(p, async t => {
      parse(await chat(t, t.model, system(hello), false, 1000, 40));
      if (t.vision && t.vision !== t.model) {
        try { parse(await chat(t, t.vision, system([{ type: 'text', text: hello }, { type: 'image_url', image_url: { url: P.DOT } }]), false, 1000, 40)); }
        catch (e) { throw new Oops(`The vision model did not work. ${e instanceof Oops ? e.message : 'Its answer made no sense.'}`, 'vision'); }
      }
      return t;
    }).catch(e => { throw e instanceof Oops ? e : new Oops('My brain scrambled that answer. Try again, or pick another model.'); });
    mine.list = [...mine.list.filter(e => e.id !== good.id), good]; mine.active = good.id; keep();
    return state();
  }
  function useProvider(b) {
    const e = mine.list.find(x => x.id === b.id);
    if (!ready(e)) throw new Oops('That AI is not set up yet.');
    mine.active = e.id; keep(); return state();
  }
  function removeProvider(b) {
    mine.list = mine.list.filter(e => e.id !== b.id);
    if (mine.active === b.id) mine.active = mine.list.find(ready)?.id || '';
    keep(); return state();
  }
  async function models(b) {
    const p = wanted(b);
    return eachBase(p, async t => {
      const r = await call(t, '/models');
      if (r.status && r.status !== 404 && r.status !== 405) throw failed(t, r.status);
      const found = isObj(r.data) ? r.data.data ?? r.data.models : r.data;
      if (!Array.isArray(found)) throw new Oops(`${p.name} has no list I can read. Type the model name yourself.`, undefined, 404);
      const names = found.map(m => (isObj(m) ? m.id || m.name : m)).filter(n => typeof n === 'string' && n && n.length <= 200 && !/[\x00-\x1f\x7f]/.test(n) && !(p.key && n.includes(p.key)));
      return { models: [...new Set(names)].sort().slice(0, 500) };
    });
  }

  // ---------- the questions, with the words of the Python side ----------
  // All markers at once, so a learner who types @@level@@ gets just that.
  const fill = (words, values) => words.replace(/@@(\w+)@@/g, (_, k) => values[k]);
  async function ask(content, think = true, seconds = 110) {
    const e = active();
    if (!ready(e)) throw new Oops('I need an AI key first. Open Settings and paste it in.');
    const answer = await chat(e, (Array.isArray(content) && e.vision) || e.model, system(content), think, 16000, seconds);
    try { return parse(answer); } catch { throw new Oops('My brain scrambled that answer. Try again.'); }
  }
  // clean throws when the answer has the wrong shape. A second try is one more question to the AI.
  async function askFor(tries, question, clean, sorry) {
    for (;;) {
      const d = await question();
      try { return clean(d); } catch { if (!--tries) throw new Oops(sorry); }
    }
  }
  const say = d => ({ say: words(d.say) });
  const verdict = (d, ...ok) => { if (!ok.includes(d.verdict)) throw bad(); return d.verdict; };
  function context(b) {
    const step = isObj(b.step) ? b.step : {};
    return { lesson: cut(String(b.lesson ?? ''), 120), step: jd(Object.fromEntries(['title', 'say', 'do', ...WAYS].map(k => [k, cut(String(step[k] ?? ''), 900)]))), extra: cut(String(b.extra || ''), 1500) };
  }
  const NO_PICTURE = 'I did not get a picture. Try again.';

  function lesson(b) {
    const topic = cut(str(b.topic), 100), learner = cut(str(b.learner), 2400), pics = pictures(b.images, 12), L = P.LESSON;
    if (str(b.link)) throw new Oops('YouTube links only work in the app on your computer. Paste the words of the video under Notes.', 'link');
    let material = cut(str(b.notes), 60000);
    for (const f of (b.files || []).slice(0, 3)) {
      const raw = Uint8Array.from(win.atob(String(f.data || '').split(',').pop()), c => c.charCodeAt(0));
      if (String.fromCharCode(...raw.slice(0, 5)) === '%PDF-') throw new Oops('I can only read PDFs in the app on your computer. Take a photo of the page, or paste its words under Notes.');
      material += `\n\nFile ${cut(String(f.name ?? 'file'), 100)}:\n${cut(new TextDecoder().decode(raw), 60000)}`;
    }
    material = cut(material.trim(), 120000);
    if (!(topic || material || pics.length)) throw new Oops('Tell me what we are learning first!');
    const words = fill(L.head + (learner && L.learner) + (b.mode === 'practice' ? L.practice : '') + (material || pics.length ? L.material : '') + L.tail,
      { topic: topic || 'whatever the material below is about', level: cut(str(b.level || 'a little'), 200), learner, material });
    return askFor(2, () => ask(pics.length ? [{ type: 'text', text: words }, ...pics] : words), cleanLesson, 'That lesson came out weird. Try again, or say the topic another way.');
  }
  function answer(b) {
    const question = cut(str(b.question), 1500);
    if (!question) throw new Oops('Ask me something first!');
    return askFor(1, () => ask(fill(P.ASK, { ...context(b), question })), say, 'My brain scrambled that answer. Try again.');
  }
  function fix(b) {
    const words = fill(P.FIX, { ...context(b), q: cut(String(b.step?.check?.q ?? ''), 300), picked: cut(String(b.picked || ''), 160), right: cut(String(b.right || ''), 160), learner: cut(String(b.learner || 'nothing yet'), 1500) });
    return askFor(2, () => ask(words), cleanStep, 'My new idea came out weird.');
  }
  function teach(b) {
    const said = cut(str(b.text), 3000);
    if (!said) throw new Oops('Explain it to me first!');
    return askFor(1, () => ask(fill(P.TEACH, { ...context(b), text: said })), d => ({ verdict: verdict(d, 'yes', 'not_yet'), ...say(d) }), 'My brain scrambled that. Try again.');
  }
  function look(b) {
    const pics = pictures(b.images, 8);
    if (!pics.length) throw new Oops(NO_PICTURE);
    return askFor(1, () => ask([{ type: 'text', text: fill(P.LOOK[+(pics.length > 1)], context(b)) }, ...pics]),
      d => ({ verdict: verdict(d, 'yes', 'not_yet', 'cant_tell'), ...say(d), see: words(d.see) }), 'I could not read that picture. Try again.');
  }

  // ---------- the Live Lab ----------
  function options(stream, o) {
    o = isObj(o) ? o : {}; const out = {};
    if (stream === 'camera.grid') {
      for (const k of ['rows', 'cols']) { const n = number(o[k], 1, 12); if (n !== null) out[k] = Math.trunc(n); }
      if (isObj(o.box)) {
        const box = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, number(o.box[k], 0, 1)]));
        if (!Object.values(box).includes(null) && box.w > 0 && box.h > 0) out.box = box;
      }
    } else if (stream === 'serial.line') {
      if ([1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400].includes(o.baud)) out.baud = o.baud;
    } else if (stream === 'ble.value' && Array.isArray(o.services)) {
      const found = o.services.filter(s => (typeof s === 'string' ? /^[\w-]{1,40}$/.test(s) : Number.isInteger(s) && s >= 0 && s < 0x10000));
      if (found.length) out.services = found.slice(0, 8);
    }
    return out;
  }
  const devices = items => (Array.isArray(items) ? items : []).slice(0, 40).filter(d => isObj(d) && Object.hasOwn(P.STREAMS, d.kind)).map(d => ({
    kind: d.kind, name: text(d.name, 80), state: ['ready', 'ask', 'blocked', 'none', 'unsupported'].includes(d.state) ? d.state : 'none',
    streams: P.STREAMS[d.kind].filter(s => !Array.isArray(d.streams) || !d.streams.length || d.streams.includes(s)) }));
  // kind -> its streams, for the devices that can be opened.
  function usable(found) {
    const out = {};
    for (const d of found) if (d.state === 'ready' || d.state === 'ask') out[d.kind] = [...(out[d.kind] || []), ...d.streams];
    return out;
  }
  function cleanPlan(d, have) {
    const needs = {}, asked = Array.isArray(obj(d).needs) ? d.needs : [];
    for (const n of asked) {
      if (!isObj(n) || !Object.hasOwn(have, n.kind)) continue;
      const given = Array.isArray(n.streams) ? Object.fromEntries(n.streams.map(s => [s, {}])) : isObj(n.streams) ? n.streams : {};  // some write the names only
      const streams = Object.fromEntries(Object.entries(given).filter(([s]) => have[n.kind].includes(s)).map(([s, o]) => [s, options(s, o)]));
      if (Object.keys(streams).length || n.kind === 'camera') needs[n.kind] = { kind: n.kind, streams, why: text(n.why, 200), must: n.must !== false };
    }
    const code = typeof d.code === 'string' ? d.code.replace(/^\s*```[a-z]*\n|\n```\s*$/g, '') : '';
    if (!code.trim() || code.length > P.CODE) throw bad();
    if (code.includes('live.look') && have.camera && !needs.camera) needs.camera = { kind: 'camera', streams: {}, why: 'so Alien can look', must: true };
    if (asked.length && !Object.keys(needs).length) throw bad();
    const steps = arr(d.steps).slice(0, 8).map(s => ({ title: text(obj(s).title, 60, true), say: text(s.say, 240), do: text(s.do, 400, true) }));
    if (steps.length < 2) throw bad();
    return { title: text(d.title, 80, true), why: text(d.why, 240), needs: Object.values(needs), backdrop: d.backdrop === 'camera' && needs.camera ? 'camera' : null,
      setup: text(d.setup, 400), steps, safety: text(d.safety, 200),
      libs: P.LIBS.filter(x => (Array.isArray(d.libs) && d.libs.includes(x)) || new RegExp(`\\blib\\s*\\??\\.\\s*${x}\\b`).test(code)), code };
  }
  function plan(b) {
    const goal = text(b.goal, 300), found = devices(b.devices), learner = text(b.learner, 2400), L = P.PLAN;
    if (!goal) throw new Oops('Tell me what you want to learn first!');
    const words = fill(L.head + (learner && L.learner) + L.tail + (isObj(b.broken) ? L.broken : ''),
      { goal, devices: jd(found), learner, error: text(b.broken?.error, 500), code: text(b.broken?.code, P.CODE) });
    return askFor(2, () => ask(words, 'medium', 180), d => cleanPlan(d, usable(found)), 'That plan came out weird. Try again, or say your goal another way.');
  }
  function coachLook(b) {
    const pics = pictures(b.images, 4);
    if (!pics.length) throw new Oops(NO_PICTURE);
    const words = fill(P.COACH_LOOK[+(pics.length > 1)], { goal: text(b.goal, 300), step: typeof b.step === 'string' ? text(b.step, 900) : cut(jd(b.step), 900), question: text(b.question, 500), facts: cut(jd(b.facts), 1500) });
    return askFor(1, () => ask([{ type: 'text', text: words }, ...pics], 'low'),
      d => ({ see: text(d.see, 600, true), verdict: verdict(d, 'yes', 'not_yet', 'cant_tell'), say: text(d.say, 300, true) }), 'I could not read that picture. Try again.');
  }

  const only = what => () => { throw new Oops(`${what} only in the app on your computer.`); };
  const ROUTES = { lesson, ask: answer, fix, teach, look, 'coach/plan': plan, 'coach/look': coachLook,
    provider: saveProvider, 'provider/use': useProvider, 'provider/remove': removeProvider, 'provider/models': models,
    say: only('Alien has its own voice'), draw: only('Alien can draw this for you'), voice: only('You can use your own voice') };
  // What app.js calls in place of the server.
  async function api(path, body) {
    try { return await ROUTES[path](body); }
    catch (e) { if (e instanceof Oops) throw e; console.error(e); throw new Oops('Something broke on my side. Try again.'); }
  }
  const status = async () => ({ key: ready(active()), voice: { note: 'On this web page Alien talks with the voice of your browser. Alien’s own voice, and a voice of your own, are in the app on your computer.' } });
  return { api, status, state: async () => state(), parse, pictures, hide, baseOf, variants, chat, text, number, options, devices, usable, cleanPlan, cleanMoves, cleanTongue, cleanStep, cleanLesson };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { makePages };
else window.Pages = makePages(window.PROMPTS, window);
