// The same page with no server: a static copy for GitHub Pages. window.Pages answers api() the way server.py does,
// with the learner's own AI key. The key lives in memory, or in localStorage only when the learner ticks the box.
// prompts.js is made by tools/build_pages.py: it holds window.PROMPTS, the words server.py and coach.py send.
function makePages(P = (typeof window !== 'undefined' ? window.PROMPTS : null) || {}, win = typeof window !== 'undefined' ? window : {}) {
  const KEEP = 'alien-key';   // its own name, never inside localStorage.alien
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const KINDS = { camera: 'camera', mic: 'microphone', midi: 'MIDI keyboard', gamepad: 'game controller', serial: 'serial device', hid: 'USB gadget', ble: 'Bluetooth device', motion: 'motion sensor', keys: 'computer keyboard' };
  class Oops extends Error { constructor(text, code = 502, field) { super(text); this.code = code; this.field = field; } }
  const fail = (text, code = 400, field) => { throw new Oops(text, code, field); };

  // ---------- the small cleaners, ported from server.py, coach.py and provider.py ----------
  const SHORT = { hackclub: 'Hack Club', openrouter: 'OpenRouter', openai: 'OpenAI', ollama: 'Ollama', lmstudio: 'LM Studio' };
  const bad = () => new Error('bad');
  const obj = v => { if (v === null || typeof v !== 'object' || Array.isArray(v)) throw bad(); return v; };
  // Python's str(v) for the kinds of values an AI answer holds.
  const py = v => {
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return '[' + v.map(x => (typeof x === 'string' ? `'${x}'` : py(x))).join(', ') + ']';
    if (v && typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => `'${k}': ${py(x)}`).join(', ') + '}';
    return String(v);
  };
  const words = (v, limit = 900) => {
    if (typeof v !== 'string' || !v.trim()) throw bad();
    return Array.from(v.trim()).slice(0, limit).join('');
  };
  const WAYS = ['tiny', 'nickname', 'story', 'draw'];
  const MOVE = /^[RLUDFBrlufMxyz]['2]*$/;
  const cleanMoves = m => {
    const toks = typeof m === 'string' ? m.trim().split(/\s+/) : [];
    return toks.length >= 1 && toks.length <= 16 && toks.every(t => MOVE.test(t)) ? toks.join(' ') : null;
  };
  function cleanTongue(t) {
    if (t === null || typeof t !== 'object' || Array.isArray(t) || !Array.isArray(t.words)) return null;
    const lang = String(t.lang || '').trim().toLowerCase().replaceAll('_', '-');
    const found = [...new Set(t.words.filter(w => typeof w === 'string').map(w => w.trim()).filter(w => w.length > 0 && w.length <= 80))].slice(0, 80);
    if (!found.length || !/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(lang) || lang.split('-')[0] === 'en') return null;
    return { lang, words: found };
  }
  // The same shuffle as Python's random.shuffle (a max-heap of the spots), so a seeded random mixes the two sides alike.
  function shuffle(a) {
    let n = a.length;
    const siftTop = pos => { for (;;) {
      const child = 2 * pos + 1, right = child + 1;
      if (child >= n) break;
      let big = child; if (right < n && a[right] > a[child]) big = right;
      [a[pos], a[big]] = [a[big], a[pos]]; pos = big;
    } };
    for (let i = (n >>> 1) - 1; i >= 0; i--) siftTop(i);
    while (n > 1) {
      const j = Math.floor(Math.random() * n); n--;
      [a[j], a[n]] = [a[n], a[j]];
      if (n > 1) { const child = 2 * n + 1; if (child < n && a[child + 1] > a[child]) { if (a[child + 1] > a[n]) { [a[n], a[child + 1]] = [a[child + 1], a[n]]; siftTop(child + 1); } } else if (child < n && a[child] > a[n]) { [a[n], a[child]] = [a[child], a[n]]; siftTop(child); } }
    }
    return a;
  }
  function cleanStep(s) {
    obj(s);
    const c = obj(s.check), options = c.options.map(o => words(py(o), 160)), answer = c.answer;
    if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= options.length || options.length < 3 || new Set(options).size !== options.length) throw bad();
    const right = options[answer];
    // One line per wrong option that names the mistake. A step without them is still good.
    const nope = Array.isArray(c.nope) && c.nope.length === options.length
      ? Object.fromEntries(options.map((o, i) => [o, Array.from((c.nope[i] === null || c.nope[i] === undefined ? '' : String(c.nope[i])).trim()).slice(0, 200).join('')])) : {};
    shuffle(options);
    const out = { title: words(s.title, 60), say: words(s.say), do: words(s.do), check: { q: words(c.q, 300), options, answer: options.indexOf(right), why: words(c.why, 400) } };
    for (const w of WAYS) out[w] = words(s[w]);
    if (Object.values(nope).some(v => v)) out.check.nope = options.map(o => (o === right ? '' : nope[o]));
    const moves = cleanMoves(s.moves);
    if (moves) out.moves = moves;
    return out;
  }
  function cleanLesson(d) {
    obj(d);
    if (!Array.isArray(d.steps)) throw bad();
    const steps = d.steps.map(cleanStep);
    if (steps.length < 2 || steps.length > 7) throw bad();
    const can = [];  // Python loops over d["can"] as given: a string gives its first 3 letters
    for (const c of d.can ?? (() => { throw bad(); })()) { if (can.length === 3) break; can.push(words(c, 140)); }
    const out = { title: words(d.title, 80), can, steps };
    const tongue = cleanTongue(d.tongue);
    if (tongue) out.tongue = tongue;
    return out;
  }
  // ---------- provider.py ----------
  const IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const pictures = (items, most) => (Array.isArray(items) ? items : []).filter(i => typeof i === 'string' && IMAGE.test(i)).slice(0, most).map(i => ({ type: 'image_url', image_url: { url: i } }));
  // Python's str.strip() removes more space letters than the browser's trim.
  const strip = s => { let a = 0, b = s.length; while (a < b && /\s/.test(s[a])) a++; while (b > a && /\s/.test(s[b - 1])) b--; return s.slice(a, b); };
  // JSON text with the same spacing as Python's json.dumps(x, ensure_ascii=False): the prompts are made that way.
  const jd = v => (v === null || typeof v !== 'object' ? JSON.stringify(v)
    : Array.isArray(v) ? '[' + v.map(jd).join(', ') + ']'
      : '{' + Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => JSON.stringify(k) + ': ' + jd(x)).join(', ') + '}');
  function parse(text) {
    let t = strip(String(text));
    if (!t.startsWith('{')) {
      const tag = /^(?:<think>[\s\S]*?<\/think>|<thinking>[\s\S]*?<\/thinking>|<reasoning>[\s\S]*?<\/reasoning>)/;
      const m = t.match(tag);
      if (m) t = strip(t.slice(m[0].length));
      if (t.includes('</think>') && !t.split('</think>')[0].includes('<think>')) t = strip(t.split('</think>').slice(1).join('</think>'));
      if (/^<(think|thinking|reasoning)>/.test(t)) throw bad();  // cut off while still thinking
    }
    // A plain reader that takes one object from the text at a time, like Python's JSONDecoder.raw_decode.
    const read = (s, at) => {
      let i = at;
      const ws = () => { while (i < s.length && /[ \t\n\r]/.test(s[i])) i++; };
      const str = () => {
        if (s[i] !== '"') throw bad();
        let out = ''; i++;
        for (;;) {
          if (i >= s.length) throw bad();
          const ch = s[i++];
          if (ch === '"') return out;
          if (ch < ' ') throw bad();
          if (ch !== '\\') { out += ch; continue; }
          if (i >= s.length) throw bad();
          const e = s[i++];
          if (e === 'u') {
            const h = s.slice(i, i + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(h)) throw bad();
            out += String.fromCharCode(parseInt(h, 16)); i += 4;
          } else if ('"\\/bfnrt'.includes(e)) out += { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[e];
          else throw bad();
        }
      };
      const value = depth => {
        if (depth > 500) throw bad();
        ws(); const ch = s[i];
        if (ch === '"') return str();
        if (ch === '{') {
          i++; ws(); const out = {};
          if (s[i] === '}') { i++; return out; }
          for (;;) { ws(); const k = str(); ws(); if (s[i++] !== ':') throw bad(); out[k] = value(depth + 1); ws(); if (s[i] === '}') { i++; return out; } if (s[i++] !== ',') throw bad(); }
        }
        if (ch === '[') {
          i++; ws(); const out = [];
          if (s[i] === ']') { i++; return out; }
          for (;;) { out.push(value(depth + 1)); ws(); if (s[i] === ']') { i++; return out; } if (s[i++] !== ',') throw bad(); }
        }
        for (const [w, v] of [['true', true], ['false', false], ['null', null]]) if (s.startsWith(w, i)) { i += w.length; return v; }
        const n = s.slice(i).match(/^-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/);
        if (!n) throw bad();
        i += n[0].length; return Number(n[0]);
      };
      const out = value(0);
      return [out, i];
    };
    const fences = [...t.matchAll(/```(?:json)?[ \t]*\n(\{[\s\S]*?\})\s*```/g)].map(m => m[1]);
    for (const part of [...fences, t]) {
      const at = part.indexOf('{');
      if (at < 0) continue;
      try {
        const [out] = read(part, at);
        if (out && typeof out === 'object' && !Array.isArray(out)) return out;
      } catch { /* look in the next part */ }
    }
    throw bad();
  }
  const hide = (p, text) => (p.key && p.key.length >= 6 ? text.replaceAll(p.key, '[key]') : text);
  const READY = 'Reply with {"ok": true}';
  // The first text of a user message (the picture messages keep it first).
  const said = messages => {
    const c = messages.at(-1)?.content;
    return typeof c === 'string' ? c : (c || []).filter(x => x.type === 'text').map(x => x.text).join(' ');
  };
  // What chat() in provider.py does with the answer: the JSON text, with the key taken out.
  const answerText = (p, data) => {
    const choice = obj(data).choices[0], content = obj(choice).message.content;
    const text = Array.isArray(content) ? content.map(x => (x && typeof x === 'object' ? (x.text ?? '') : '')).join('') : (content || '');
    return hide(p, text);
  };
  // The words of a server.py or coach.py error that came from the AI.
  const oops = (text, code = 502, field) => new Oops(text, code, field);

  // ---------- what the learner's AI is ----------
  // A key only ever goes to the address it was entered for. https only, or an AI on this computer.
  const LOCAL = /^(localhost|127(?:\.\d+){3}|\[::1\])$/;
  function baseOf(text) {
    text = String(text || '').trim();
    const no = why => fail(why, 400, 'base');
    if (!text || text.length > 300 || /[\s\\\x00-\x1f\x7f]/.test(text)) no('Type the address of your AI, like http://localhost:11434/v1.');
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text); } catch { no('That address does not look right.'); }
    if (!/^https?:$/.test(u.protocol) || !u.hostname || u.hostname.includes('%')) no('The address has to start with http:// or https://.');
    if (u.username || u.password) no('Take the name and password out of the address. Put the key in the key box.');
    if (u.search || u.hash || text.includes('?') || text.includes('#')) no('Take everything after ? or # out of the address.');
    const local = LOCAL.test(u.hostname);
    if (u.protocol === 'http:' && !local) no('http:// is only for this AI on your own computer. Use an https:// address.');
    let path = u.pathname.replace(/\/+$/, '').replace(/\/{2,}/g, '/').replace(/\/(chat\/completions|completions|models)$/, '');
    path = path.replace(/(\/v1)+$/, '/v1');
    return `${u.protocol}//${u.host.toLowerCase()}${path}`;
  }
  const variants = base => [base, base.endsWith('/v1') ? base.slice(0, -3) : base + '/v1'];
  const whereOf = p => p.where || (LOCAL.test(new URL(p.base).hostname) ? 'pc' : 'internet');
  const ready = p => !!p.key || whereOf(p) !== 'internet';
  // Every request: no redirects, no cookies, no referrer, and the key only for this one address.
  async function request(url, { method = 'GET', body, timeout = 30000, key } = {}) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    let r, raw;
    try {
      r = await fetch(url, { method, headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(key && { Authorization: 'Bearer ' + key }) },
        body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
      raw = await r.text();
    } catch (e) {
      if (e instanceof Oops) throw e;
      throw Object.assign(new Error('net'), { net: e });
    } finally { clearTimeout(timer); }
    if (!r.ok) return { status: r.status, said: raw.slice(0, 20000) };
    if (raw.length > 4 * 1024 * 1024) throw Object.assign(new Error('long'), { tooLong: true });
    return { status: r.status, data: JSON.parse(raw) };
  }
  // Plain words for a call that did not work. What the AI service says is never passed on.
  function aiFail(p, r) {
    const who = p.short || SHORT[p.preset] || p.name, c = r.status;
    const says = { 401: `${who} says that key is not right. Copy it again and paste it in Settings.`, 402: `${who} says there is no money left on your account.`,
      403: `${who} blocked this. Check your account there.`, 404: `${who} does not know that model, or the address is wrong. Check both in Settings.`,
      413: 'That file is too big for the AI. Try a smaller one.', 429: 'Too many questions at once. Wait a minute and try again.' }[c]
      || (c >= 300 && c < 400 ? `${who} tried to send me to another address, so I stopped. Check the address in Settings.` : `${who} had a problem (error ${c}). Try again.`);
    const e = oops(says, [401, 402, 403, 413, 429].includes(c) ? c : 502);
    e.status = c; return e;
  }
  // One request to the AI. Gives the reply, or an HTTP failure or a plain error.
  async function call(p, path, body, timeout = 30) {
    let r;
    try { r = await request(p.base + path, { method: body === undefined ? 'GET' : 'POST', body, timeout: timeout * 1000, key: p.key }); }
    catch (e) { if (e.tooLong) throw e; return { net: e.net || e }; }
    return r.data !== undefined ? { data: r.data } : r;
  }
  const netFail = (p, e) => {
    const who = p.short || SHORT[p.preset] || p.name, where = whereOf(p);
    if (where === 'pc') return oops(`${who} is not running on this PC, or it does not allow pages from the internet to talk to it. Start it, then try again.`);
    return oops(`I can't reach ${who}. Check your internet and the address, and try again.`);
  };
  // Calls that worked before, and what each one refused, like provider.py's quirks.
  const quirks = new Map();
  async function chat(p, model, messages, think = true, tokens = 16000, timeout = 110) {
    if (whereOf(p) !== 'internet') timeout *= 3;
    const qk = p.base + '|' + model, fixes = new Set(quirks.get(qk) || []);
    for (let round = 0; round < 5; round++) {
      const body = { model, messages };
      if (!fixes.has('no_response_format')) body.response_format = { type: 'json_object' };
      if (!fixes.has('no_reasoning')) body.reasoning = think ? { effort: typeof think === 'string' ? think : 'high' } : { enabled: false };
      if (!fixes.has('no_tokens')) body[fixes.has('swap_tokens') ? 'max_completion_tokens' : 'max_tokens'] = tokens;
      const r = await call(p, '/chat/completions', body, timeout);
      if (r.net) throw netFail(p, r.net);
      if (r.data !== undefined) { if (fixes.size) quirks.set(qk, fixes); return answerText(p, r.data); }
      const c = r.status, said = r.said || '', fresh = new Set();
      if (c === 400 || c === 422) {
        if (said.includes('response_format') && 'response_format' in body) fresh.add('no_response_format');
        if (said.includes('reasoning') && 'reasoning' in body) fresh.add('no_reasoning');
        if ('max_completion_tokens' in body && said.includes('max_completion_tokens')) fresh.add('no_tokens');
        else if ('max_tokens' in body && said.includes('max_tokens')) fresh.add('swap_tokens');
      }
      if (!fresh.size) {
        const e = aiFail(p, r);
        const hasPicture = messages.some(m => Array.isArray(m.content) && m.content.some(x => x.type !== 'text'));
        if ((c === 400 || c === 422) && hasPicture) throw oops(`${p.short || SHORT[p.preset] || p.name} could not take that picture or file. Pick a vision model in Settings that can see pictures.`, e.code);
        throw e;
      }
      fresh.forEach(f => fixes.add(f));
    }
    throw oops(`${p.short || SHORT[p.preset] || p.name} does not accept what I send. Try another model.`);
  }

  // ---------- saved in this browser ----------
  let memory = { active: '', list: [] };   // active: the id in use. A key is gone when the tab closes unless it is remembered.
  const saveMemory = () => {
    try {
      if (memory.active) localStorage[KEEP] = JSON.stringify({ active: memory.active, list: memory.list.map(({ id, preset, name, base, model, vision, remember }) => ({ id, preset, name, base, model, vision, remember: !!remember })) });
      else delete localStorage[KEEP];
    } catch { /* storage is off: the key stays in memory only */ }
  };
  const readMemory = () => { try { return JSON.parse(localStorage[KEEP] || 'null'); } catch { return null; } };
  // A remembered key is kept by its address, so it is only given back to the same address.
  const keyStore = () => {
    const out = {};
    for (const [id, k] of Object.entries(readMemory()?.keys || {})) if (k && typeof k.base === 'string' && typeof k.key === 'string') out[id] = k;
    return out;
  };
  const putKey = (id, base, key) => { const all = keyStore(); all[id] = { base, key }; try { localStorage[KEEP + ':keys'] = JSON.stringify(all); } catch { /* not remembered */ } };
  const dropKey = id => { const all = keyStore(); if (id in all) { delete all[id]; try { Object.keys(all).length ? localStorage[KEEP + ':keys'] = JSON.stringify(all) : delete localStorage[KEEP + ':keys']; } catch { /* nothing saved */ } } };
  const keyFor = (e) => {
    if (e.key) return e.key;
    const k = keyStore()[e.id];
    return k && variants(e.base).includes(k.base) ? k.key : '';
  };
  const publicOf = e => ({ id: e.id, preset: e.preset, name: e.name, base: e.base, model: e.model, vision: e.vision, where: whereOf(e), hasKey: !!keyFor(e) });
  const activeEntry = () => memory.list.find(e => e.id === memory.active) || null;
  const isReady = e => !!e && ready({ ...e, key: keyFor(e) });
  // presets: the ones from prompts.js that a web page can use. Hack Club is listed but never sent to.
  const presets = () => P.PRESETS || {};
  const allowed = id => id in presets() && id !== 'hackclub';
  function state() {
    const a = activeEntry();
    return { active: a ? a.id : '', ready: isReady(a), list: memory.list.map(publicOf), presets: Object.entries(presets()).map(([id, v]) => ({ id, name: v.name, base: v.base, where: v.where, model: v.model || '', keys: v.keys || '' })) };
  }
  const line = (v, most = 200) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, most);
  function wanted(b) {
    const id = line(b.id, 40), old = id ? memory.list.find(e => e.id === id) || null : null;
    const preset = old ? old.preset : String(b.preset || '');
    if (preset === 'hackclub') fail('Hack Club AI only works in the app on your computer: it does not answer web pages. Here you can use OpenRouter, OpenAI or another AI.');
    if (!allowed(preset)) fail('Pick which AI to use.');
    let pid = preset;
    if (preset === 'other') {
      if (!old) pid = Array.from({ length: 999 }, (_, n) => `other-${n + 1}`).find(x => !memory.list.some(e => e.id === x));
    } else pid = preset;
    const p = presets()[preset];
    const base = preset === 'other' ? baseOf(b.base) : p.base, where = preset === 'other' ? (LOCAL.test(new URL(base).hostname) ? 'pc' : 'internet') : (p.where || 'internet');
    let key = String(b.key || '').trim();
    if (key && !/^[\x21-\x7e]{1,500}$/.test(key)) fail('That does not look like a key. Copy it again.', 400, 'key');
    if (!key && old) {
      const had = keyFor(old);
      if (had && !variants(base).includes(old.base)) fail('That is a new address, so paste the key again. A key only goes where it was saved for.', 400, 'key');
      if (had) key = had;
    }
    if (!key && where === 'internet') fail(`${preset !== 'other' ? p.short || p.name : 'This AI'} needs a key. Paste it in the key box.`, 400, 'key');
    const name = preset === 'other' ? (line(b.name, 40) || old?.name || new URL(base).host.slice(0, 40)) : p.name;
    return { id: pid, preset, name, base, where, key, model: line(b.model), vision: line(b.vision), short: p.short || p.name };
  }
  // A tiny real question: "Reply with {"ok": true}". Same words as server.py's set_key and test_provider.
  async function probe(p, vision = false) {
    const content = vision ? [{ type: 'text', text: READY }, { type: 'image_url', image_url: { url: P.DOT } }] : READY;
    await chat({ ...p, key: p.key }, p.model, [{ role: 'system', content: P.COACH }, { role: 'user', content }], false, vision ? 1000 : 50, vision ? 40 : 30);
  }
  async function saveProvider(b) {
    const p = wanted(b);
    if (!p.model) fail('Type the name of a model, or pick one from the list.', 400, 'model');
    let first = null, used = null;
    for (const base of p.preset === 'other' ? variants(p.base) : [p.base]) {
      const t = { ...p, base, vision: p.vision || p.model };
      try {
        await probe(t);
        if (t.vision !== t.model) {
          try { await probe(t, true); } catch (e) { throw new Oops(`The vision model did not work. ${e.message}`, e.code, 'vision'); }
        }
      } catch (e) {
        if (e.status !== 404 && e.status !== 405) throw e;
        first ||= e; continue;
      }
      used = t; break;
    }
    if (!used) throw first;
    const old = memory.list.find(e => e.id === p.id);
    const e = { id: p.id, preset: p.preset, name: p.name, base: used.base, model: p.model, vision: p.vision, remember: !!b.remember };
    memory.list = memory.list.filter(x => x.id !== e.id).concat([e]);
    memory.active = e.id;
    // The key lives in memory, or also in this browser when the box is ticked.
    if (e.remember && used.key) putKey(e.id, e.base, used.key); else dropKey(e.id);
    e.key = used.key;  // kept in this tab until it closes
    saveMemory();
    return state();
  }
  function useProvider(b) {
    const e = memory.list.find(x => x.id === String(b.id || ''));
    if (!e || !isReady(e)) fail('That AI is not set up yet.', 400);
    memory.active = e.id; saveMemory();
    return state();
  }
  function removeProvider(b) {
    const id = String(b.id || '');
    memory.list = memory.list.filter(e => e.id !== id);
    dropKey(id);
    if (memory.active === id) memory.active = memory.list.find(isReady)?.id || '';
    saveMemory();
    return state();
  }
  async function models(b) {
    const p = wanted(b), first = [];
    for (const base of p.preset === 'other' ? variants(p.base) : [p.base]) {
      const r = await call({ ...p, base }, '/models', undefined, 30);
      if (r.net) throw netFail(p, r.net);
      if (r.status >= 400 && r.status !== 404 && r.status !== 405) throw aiFail(p, r);
      if (r.data !== undefined) {
        let found = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? (r.data.data ?? r.data.models) : r.data;
        if (Array.isArray(found)) {
          const names = found.map(m => (m && typeof m === 'object' && !Array.isArray(m) ? (m.id || m.name) : m));
          return { models: [...new Set(names.filter(n => typeof n === 'string' && n.length > 0 && n.length <= 200 && !/[\x00-\x1f\x7f-\x9f]/.test(n) && !(p.key && n.includes(p.key))))].sort().slice(0, 500) };
        }
      }
      first.push(oops(`${p.short} has no list I can read. Type the model name yourself.`));
    }
    throw first[0];
  }

  // ---------- the routes, with the same words as server.py ----------
  const note = () => { if (!isReady(activeEntry())) throw oops('I need your AI key first. Open Settings and paste it in.', 401); };
  // One question to the AI in use. Gives the JSON object of its answer.
  async function ask(content, { think = true, tokens = 16000, timeout = 110 } = {}) {
    const e = activeEntry();
    if (!isReady(e)) throw oops('I need your AI key first. Open Settings and paste it in.', 401);
    const p = { ...e, key: keyFor(e), short: presets()[e.preset]?.short || e.name, where: whereOf(e) };
    const seeing = Array.isArray(content) && content.some(x => x.type !== 'text');
    const text = await chat(p, p[seeing ? 'vision' : 'model'] || p.model, [{ role: 'system', content: P.COACH }, { role: 'user', content }], think, tokens, timeout);
    try { return parse(text); } catch { throw oops('My brain scrambled that answer. Try again.'); }
  }
  // Text files come as text or base64. The file names are trimmed by the same rule as Python's str().
  const byteString = data => {
    const s = String(data || '').split(',').pop();
    try { return new TextDecoder('utf-8').decode(Uint8Array.from(atob(s), c => c.charCodeAt(0))); } catch { return ''; }
  };
  const context = b => {
    const step = b.step && typeof b.step === 'object' ? b.step : {}, keep = {};
    for (const k of ['title', 'say', 'do', ...WAYS]) keep[k] = String(step[k] ?? '').slice(0, 900);
    const extra = String(b.extra || '').slice(0, 1500);
    return P.CTX.replace('@@LESSON@@', () => String(b.lesson ?? '').slice(0, 120)).replace('@@STEP@@', () => jd(keep)).replace('@@EXTRA@@', () => extra);
  };
  async function makeLesson(b) {
    const topic = String(b.topic || '').trim().slice(0, 100), level = String(b.level || 'a little').trim().slice(0, 200);
    const notes = String(b.notes || '').trim().slice(0, 60000), pics = pictures(b.images, 12), link = String(b.link || '').trim().slice(0, 300);
    const files = Array.isArray(b.files) ? b.files.slice(0, 3) : [];
    if (link) fail('YouTube links need the app on your computer. Paste the notes or words here instead, or leave the link out.', 400, 'link');
    if (files.some(f => /\.pdf$/i.test(String(f?.name || '')) || /^data:application\/pdf/i.test(String(f?.data || '')))) fail('PDFs need the app on your computer. Take a photo of the pages instead, or paste the words here.', 400);
    if (!(topic || notes.trim() || pics.length || files.length)) fail('Tell me what we are learning first!', 400);
    const source = files.map(f => '\n\n' + P.LESSON_FILE.replace('@@NAME@@', () => String(f?.name || 'file').slice(0, 100)).replace('@@FILE@@', () => Array.from(byteString(f?.data)).slice(0, 60000).join(''))).join('');
    const about = String(b.learner || '').trim().slice(0, 2400);
    const parts = [P.LESSON_HEAD.replace('@@TOPIC@@', () => topic || 'whatever the material below is about').replace('@@LEVEL@@', () => level)];
    if (about) parts.push(P.LESSON_LEARNER.replace('@@LEARNER@@', () => about));
    if (b.mode === 'practice') parts.push(P.LESSON_PRACTICE);
    if (notes.trim() || pics.length || files.length) parts.push(P.LESSON_MATERIAL.replace('@@MATERIAL@@', () => (notes + source).trim().slice(0, 120000).trim()));
    else if (pics.length) parts.push(P.LESSON_MATERIAL_BARE);  // only pictures: the words around them, no material text
    parts.push(P.LESSON_TAIL);
    const prompt = parts.join('');
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return cleanLesson(await ask(pics.length ? [{ type: 'text', text: prompt }, ...pics] : prompt)); }
      catch (e) { if (e instanceof Oops) throw e; if (attempt) throw oops('That lesson came out weird. Try again, or say the topic another way.'); }
    }
  }
  async function answer(b) {
    const q = String(b.question || '').trim().slice(0, 1500);
    if (!q) fail('Ask me something first!', 400);
    const d = await ask(P.ASK.replace('@@CONTEXT@@', () => context(b)).replace('@@Q@@', () => q));
    try { return { say: words(d.say) }; } catch { throw oops('My brain scrambled that answer. Try again.'); }
  }
  async function fix(b) {
    const c = (b.step && typeof b.step === 'object' ? b.step.check : null) || {};
    const prompt = P.FIX.replace('@@CONTEXT@@', () => context(b)).replace('@@Q@@', () => String(c.q ?? '').slice(0, 300))
      .replace('@@PICKED@@', () => String(b.picked || '').slice(0, 160)).replace('@@RIGHT@@', () => String(b.right || '').slice(0, 160))
      .replace('@@LEARNER@@', () => String(b.learner || 'nothing yet').slice(0, 1500));
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return cleanStep(await ask(prompt)); }
      catch (e) { if (e instanceof Oops) throw e; if (attempt) throw oops('My new idea came out weird.'); }
    }
  }
  async function teachBack(b) {
    const text = String(b.text || '').trim().slice(0, 3000);
    if (!text) fail('Explain it to me first!', 400);
    const d = await ask(P.TEACH.replace('@@CONTEXT@@', () => context(b)).replace('@@TEXT@@', () => text));
    try { if (!['yes', 'not_yet'].includes(d.verdict)) throw bad(); return { verdict: d.verdict, say: words(d.say) }; }
    catch { throw oops('My brain scrambled that. Try again.'); }
  }
  async function look(b) {
    const pics = pictures(b.images, 8);
    if (!pics.length) fail('I did not get a picture. Try again.', 400);
    const kind = P.LOOK_KINDS[pics.length > 1 ? 0 : 1];
    const d = await ask([{ type: 'text', text: P.LOOK.replace('@@CONTEXT@@', () => context(b)).replace('@@KIND@@', () => kind) }, ...pics]);
    try { if (!['yes', 'not_yet', 'cant_tell'].includes(d.verdict)) throw bad(); return { verdict: d.verdict, say: words(d.say), see: words(d.see) }; }
    catch { throw oops('I could not read that picture. Try again.'); }
  }

  // ---------- coach.py ----------
  const STREAMS = P.STREAMS || {}, CODE = P.CODE || 24000, LIBS = P.LIBS || [];
  const text = (v, most, need = false) => {
    const out = Array.from((typeof v === 'string' ? v : '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim()).slice(0, most).join('');
    if (need && !out) throw bad();
    return out;
  };
  const number = (v, low, high) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : null);
  const isInt = v => typeof v === 'number' && Number.isInteger(v);
  function options(stream, o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    const out = {};
    if (stream === 'camera.grid') {
      for (const k of ['rows', 'cols']) { const n = number(o[k], 1, 12); if (n !== null) out[k] = Math.trunc(n); }
      const box = o.box;
      if (box && typeof box === 'object' && !Array.isArray(box)) {
        const b = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, number(box[k], 0, 1)]));
        if (Object.values(b).every(v => v !== null) && b.w > 0 && b.h > 0) out.box = b;
      }
    } else if (stream === 'serial.line') {
      if ([1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400].includes(o.baud)) out.baud = o.baud;
    } else if (stream === 'ble.value' && Array.isArray(o.services)) {
      // Python's type(s) is int, not float: a whole number written with a point (5.0) is a float there.
      const isPyInt = s => typeof s === 'number' && Number.isInteger(s) && (s === 0 || (Number.isFinite(s) && Math.abs(s) < 1e16));  // 5.0 has no mark left in JavaScript
      const found = o.services.filter(s => (typeof s === 'string' && /^[\w-]{1,40}$/.test(s)) || (isPyInt(s) && s >= 0 && s < 0x10000));
      if (found.length) out.services = found.slice(0, 8);
    }
    return out;
  }
  function devices(items) {
    const out = [];
    for (const d of (Array.isArray(items) ? items : []).slice(0, 40)) {
      const kind = d && typeof d === 'object' && !Array.isArray(d) ? d.kind : null;
      if (typeof kind !== 'string' || !(kind in STREAMS)) continue;
      const given = d.streams, streams = STREAMS[kind].filter(s => !Array.isArray(given) || !given.length || given.includes(s));
      const state = ['ready', 'ask', 'blocked', 'none', 'unsupported'].includes(d.state) ? d.state : 'none';
      out.push({ kind, name: text(d.name, 80), state, streams });
    }
    return out;
  }
  // What a plan may use: kind -> { its streams, the options it gives }.
  function planDevices(found) {
    const out = {};
    for (const d of found) if (d.state === 'ready' || d.state === 'ask') { out[d.kind] ??= { streams: new Set(), options: {} }; d.streams.forEach(s => out[d.kind].streams.add(s)); }
    return out;
  }
  function cleanPlan(d, have) {
    obj(d);
    const needs = {}, asked = Array.isArray(d.needs) ? d.needs : [];
    for (const n of asked) {
      const kind = n && typeof n === 'object' && !Array.isArray(n) ? n.kind : null;
      if (typeof kind !== 'string' || !Object.hasOwn(have, kind)) continue;
      let streams = n.streams;
      if (Array.isArray(streams)) streams = Object.fromEntries(streams.filter(s => typeof s === 'string').map(s => [s, {}]));
      streams = streams && typeof streams === 'object' && !Array.isArray(streams) ? streams : {};
      const kept = Object.fromEntries(Object.entries(streams).filter(([s]) => have[kind].streams.has(s)).map(([s, o]) => [s, options(s, o)]));
      if (Object.keys(kept).length || kind === 'camera') needs[kind] = { kind, streams: kept, why: text(n.why, 200), must: n.must !== false };
    }
    let code = typeof d.code === 'string' ? d.code : '';
    code = code.replace(/^\s*```[a-z]*\n/, '').replace(/\n```\s*$/, '');
    if (!code.trim() || Array.from(code).length > CODE) throw bad();
    if (code.includes('live.look') && Object.hasOwn(have, 'camera') && !needs.camera) needs.camera = { kind: 'camera', streams: {}, why: 'so Alien can look', must: true };
    if (asked.length && !Object.keys(needs).length) throw bad();
    if (!Array.isArray(d.steps)) throw bad();
    const steps = d.steps.slice(0, 8).map(s => ({ title: text(obj(s).title, 60, true), say: text(s.say, 240), do: text(s.do, 400, true) }));
    if (steps.length < 2) throw bad();
    const libs = Array.isArray(d.libs) ? d.libs : [];
    return { title: text(d.title, 80, true), why: text(d.why, 240), needs: Object.values(needs),
      backdrop: d.backdrop === 'camera' && needs.camera ? 'camera' : null, setup: text(d.setup, 400), steps, safety: text(d.safety, 200),
      libs: LIBS.filter(x => libs.includes(x) || new RegExp(`\\blib\\s*\\??\\.\\s*${x}\\b`).test(code)), code };
  }
  async function plan(b) {
    const goal = text(b.goal, 300);
    if (!goal) fail('Tell me what you want to learn first!', 400);
    const found = devices(b.devices);
    const broken = b.broken && typeof b.broken === 'object' && !Array.isArray(b.broken) ? { code: text(b.broken.code, CODE), error: text(b.broken.error, 500) } : null;
    const learner = text(b.learner, 2400);
    const prompt = P.PLAN_TOP.replace('@@GOAL@@', () => goal).replace('@@TOP@@', () => P.PLAN_REST.replace('@@DEVICES@@', () => jd(found)))
      + (learner ? P.PLAN_LEARNER.replace('@@LEARNER@@', () => learner) : '')
      + (broken ? P.PLAN_BROKEN.replace('@@ERROR@@', () => broken.error).replace('@@CODE@@', () => broken.code) : '');
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return cleanPlan(await ask(prompt, { think: 'medium', timeout: 180 }), planDevices(found)); }
      catch (e) { if (e instanceof Oops) throw e; if (attempt) throw oops('That plan came out weird. Try again, or say your goal another way.'); }
    }
  }
  async function coachLook(b) {
    const pics = pictures(b.images, 4);
    if (!pics.length) fail('I did not get a picture. Try again.', 400);
    const step = b.step;
    const prompt = P.COACH_LOOK.replace('@@PICTURES@@', () => (pics.length > 1 ? 'These are pictures in order.' : 'This is one picture.'))
      .replace('@@GOAL@@', () => text(b.goal, 300))
      .replace('@@STEP@@', () => (typeof step === 'string' ? text(step, 900) : jd(step ?? null).slice(0, 900)))
      .replace('@@QUESTION@@', () => text(b.question, 500))
      .replace('@@MEASURED@@', () => jd(b.facts ?? null).slice(0, 1500));
    const d = await ask([{ type: 'text', text: prompt }, ...pics], { think: 'low' });
    try { if (!['yes', 'not_yet', 'cant_tell'].includes(d.verdict)) throw bad(); return { see: text(d.see, 600, true), verdict: d.verdict, say: text(d.say, 300, true) }; }
    catch { throw oops('I could not read that picture. Try again.'); }
  }

  const ROUTES = {
    lesson: makeLesson, ask: answer, fix, teach: teachBack, look,
    draw: () => fail('Drawings need the app on your computer. Here Alien does not draw pictures.', 501),
    say: () => { throw oops('This copy uses the voice of your own browser.'); },
    voice: () => { throw oops('Your own voice needs the app on your computer.'); },
    key: () => fail('Hack Club AI only works in the app on your computer: it does not answer web pages. Here you can use OpenRouter, OpenAI or another AI.'),
    provider: saveProvider, 'provider/use': useProvider, 'provider/remove': removeProvider, 'provider/models': models,
    'coach/plan': plan, 'coach/look': coachLook,
  };
  async function api(path, body) {
    if (path === 'status') return status();
    if (!(path in ROUTES)) throw oops('Nothing here.', 404);
    try { return await ROUTES[path](body || {}); }
    catch (e) {
      if (e instanceof Oops) throw Object.assign(new Error(e.message), e.field ? { field: e.field } : {});
      if (e instanceof Error && e.message === 'bad') throw new Error('I could not read that.');
      throw new Error('Something broke on my side. Try again.');
    }
  }
  function status() {
    const a = activeEntry();
    return { app: 'alien-learning', key: isReady(a), model: a?.model || '', voice: { engine: false, mine: false, script: '', ownWords: false, alien: false },
      ai: { name: a?.name || '', model: a?.model || '', vision: a?.vision || '' } };
  }
  return { api, status, provider: () => Promise.resolve(state()), statenow: state, cleanStep, cleanLesson, cleanTongue, cleanMoves, words, text, number, options, devices, clean: cleanPlan, parse, chat, baseOf, variants, pictures, hide, jd };
}



// ---------- the settings form, only in this static copy ----------
// Runs in the page, where app.js's hasKey, dialog, voicePart and hush are.
function ui() {
  const HACK = 'Hack Club AI only works in the app on your computer: it does not answer web pages. Here you can use OpenRouter, OpenAI or another AI.';
  const page = (s, r = document) => r.querySelector(s), dialog = page('#dialog');
  const escr = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const card = '<p class="note">Try-out copy: Live Lab works at once without a key. New lessons and questions need your own AI key. The full app runs on your computer.</p>';
  // Says plainly where the learner's words go, like app.js's goes().
  const GOES = { openrouter: 'They go to OpenRouter, and on to the company that runs the model.', openai: 'They go to OpenAI.' };
  function goesOf(preset, base) {
    let host = ''; try { host = new URL(base.includes('://') ? base : 'https://' + base).host; } catch { /* still typing */ }
    const here = /^(localhost|127(\.\d+){3}|\[::1\])(:\d+)?$/.test(host);
    return 'Your words, files, camera pictures and the notes about what works for you go to the AI you pick. '
      + (GOES[preset] || (here ? 'They stay on this computer.' : host ? `They go to whatever answers at ${host}.` : ''));
  }
  // Called by app.js instead of its own brainPart. then: what to do after the AI works (may be missing).
  async function brainPart(then, state, said = '') {
    const box = page('#brain');
    state ||= (await win.Pages.provider().catch(() => null)) || null;
    if (!box || !box.isConnected || !state) return;
    const preset = id => state.presets.find(p => p.id === id), active = state.list.find(x => x.id === state.active);
    box.innerHTML = `<h3>Alien’s brain</h3>
      ${state.list.length ? `<ul class="brains">${state.list.map(x => `<li><p><b>${escr(x.name)}</b><span>${escr(x.model)}${x.id === state.active ? ' · <em>in use</em>' : ''}</span></p>
        ${x.id === state.active ? '' : `<button type="button" class="chip" data-use="${escr(x.id)}">Use</button>`}<button type="button" class="chip" data-edit="${escr(x.id)}">Change</button><button type="button" class="chip" data-rm="${escr(x.id)}">Remove</button></li>`).join('')}</ul>` : '<p>No AI is set up yet. Without one I can still teach the cube, but I can’t make new lessons or answer questions.</p>'}
      <form class="kit" id="aiform" novalidate>
        <label>AI service<select class="field" name="preset">${state.presets.map(p => `<option value="${escr(p.id)}">${escr(p.name)}</option>`).join('')}</select></label>
        <p class="panel" id="nohack" hidden>${HACK}</p>
        <div id="formbits">
          <label data-f="base">Address<input class="field" name="base" autocomplete="off" spellcheck="false" placeholder="https://api.example.com/v1"></label>
          <label data-f="key">Key<input class="field" type="password" name="key" autocomplete="off"></label><p class="note" id="getkey"></p>
          <label>Model<input class="field" name="model" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Name of the model"></label>
          <div class="row"><button type="button" class="chip" id="list">Show models</button><select class="field pickmodel" aria-label="Models this AI offers" hidden></select></div>
          <label>Model that looks at pictures<input class="field" name="vision" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Empty: same model"></label>
          <label class="row" data-f="remember"><input type="checkbox" name="remember"><span>Remember it in this browser</span></label>
          <p class="note" id="remind">Anyone who can use this browser, and any other page on the same address, could read a remembered key.</p>
          <p class="note" id="goes"></p>
          <p class="note" id="ainote" role="status">${escr(said)}</p>
          <div class="row"><button class="btn go">Test and save</button></div>
        </div>
      </form>`;
    const f = page('#aiform', box), note = page('#ainote', box), pickmodel = page('.pickmodel', f); let editing;
    const tell = (text, bad) => { note.className = bad ? 'err' : 'note'; note.textContent = text; };
    const where = () => { page('#goes', f).textContent = goesOf(f.preset.value, f.base.value); };
    // The form for one choice: a saved one to change, or a fresh one.
    const fill = (id, saved = state.list.find(x => x.id === id && x.preset !== 'other')) => {
      const p = preset(saved?.preset || id); editing = saved;
      f.preset.value = p.id; f.base.value = saved?.base || ''; f.key.value = '';
      f.model.value = saved?.model || p.model || ''; f.vision.value = saved && saved.vision !== saved.model ? saved.vision : '';
      f.remember.checked = !!saved?.hasKey;  // a remembered key stays remembered unless the box is unticked
      const hack = p.id === 'hackclub';
      page('#nohack', f).hidden = !hack; page('#formbits', f).hidden = hack;
      page('[data-f=base]', f).hidden = p.id !== 'other';
      page('[data-f=key]', f).hidden = p.where === 'pc';
      f.key.placeholder = saved?.hasKey ? 'Saved. Empty keeps it.' : p.id === 'other' ? 'Home AI: leave empty' : 'Paste it here';
      page('#getkey', f).innerHTML = p.keys ? `Get a key at <a href="${escr(p.keys)}" target="_blank" rel="noopener">${escr(new URL(p.keys).host)}</a>.` : '';
      pickmodel.hidden = true; where();
    };
    const sent = () => ({ id: editing?.id, preset: f.preset.value, base: f.base.value, key: f.key.value, model: f.model.value, vision: f.vision.value, remember: f.remember.checked });
    const done = (next, words) => { hasKey = next.ready; if (box.isConnected) { brainPart(then, next, words); voicePart(); } };
    fill(active && active.preset !== 'hackclub' ? active.preset : 'openrouter', active);
    f.preset.onchange = () => { tell(''); fill(f.preset.value); };
    f.base.oninput = where;
    pickmodel.onchange = () => { if (pickmodel.value) f.model.value = pickmodel.value; };
    page('#list', f).onclick = async e => {
      const b = e.target; b.disabled = true; pickmodel.hidden = true; tell('Asking for the list…');
      try {
        const { models } = await win.Pages.api('provider/models', sent());
        if (!f.isConnected) return;
        pickmodel.innerHTML = `<option value="">Pick a model (${models.length})</option>` + models.map(m => `<option>${escr(m)}</option>`).join('');
        pickmodel.hidden = !models.length; tell(models.length ? '' : 'The list is empty. Type the model name yourself.');
      } catch (x) { tell(x.message, true); }
      b.disabled = false;
    };
    f.onsubmit = async e => {
      e.preventDefault(); const b = page('.btn.go', f); b.disabled = true; tell('Testing it…');
      try {
        const next = await win.Pages.api('provider', sent());
        if (then && f.isConnected) { dialog.close(); return then(); }
        done(next, `It works. Alien uses ${next.list.find(x => x.id === next.active).name} now.`);
      } catch (x) { tell(x.message, true); b.disabled = false; note.scrollIntoView({ block: 'nearest' }); }
    };
    box.onclick = async e => {
      const t = e.target.closest('[data-use], [data-edit], [data-rm]'); if (!t) return;
      const { use, edit, rm } = t.dataset;
      if (edit) { tell(''); fill(edit, state.list.find(x => x.id === edit)); return f.scrollIntoView({ block: 'nearest' }); }
      if (rm && !t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Really remove?'; return; }
      try { done(await win.Pages.api(use ? 'provider/use' : 'provider/remove', { id: use || rm }), ''); } catch (x) { tell(x.message, true); }
    };
  }
  // The settings box for this copy: no first-run Hack Club box, just the full form with the note at the top.
  function settings(then) {
    hush();
    dialog.onclick = null;
    dialog.innerHTML = `<h2>Settings</h2>${card}
      <section class="kit" id="brain"><p class="note">One moment…</p></section><div class="row"><button type="button" class="btn line" data-x>Close</button></div><hr><section class="kit" id="voice"></section>`;
    dialog.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => dialog.close(); });
    brainPart(then);
    voicePart(); if (!dialog.open) dialog.showModal();
  }
  return { brainPart, settings };
}
const pages = makePages();
if (typeof document !== 'undefined') {
  // What app.js calls: this copy answers its api(), its first-run box and its provider list.
  const form = ui();
  Object.assign(pages, {
    api: (path, body) => pages.api(path, body), status: () => Promise.resolve(pages.statenow()), provider: () => Promise.resolve(pages.statenow()),
    settings: (then, more) => form.settings(then, more), brainPart: (then, state, said) => form.brainPart(then, state, said),
  });
}
if (typeof module !== 'undefined' && module.exports) module.exports = { makePages };
else window.Pages = pages;
