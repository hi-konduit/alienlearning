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
  const words = (v, most = 900) => { if (Array.isArray(v) && v.every(x => typeof x === 'string')) v = v.join(' '); if (typeof v !== 'string' || !v.trim()) throw bad(); return cut(v.trim(), most); };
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
  const sentence = s => (/^([a-z]{2}|a )/.test(s) ? s[0].toUpperCase() + s.slice(1) : s) + (/[A-Za-z0-9]$/.test(s) ? '.' : '');  // "r" and "e4" keep their small letter
  // A question with its options mixed, and the reason against each wrong one.
  function cleanCheck(check) {
    const c = obj(check), options = arr(c.options).map(o => words(String(o), 160)), right = options[c.answer];
    if (!Number.isInteger(c.answer) || right === undefined || options.length < 3 || new Set(options).size !== options.length) throw bad();
    // One line per wrong option that names the mistake. A step without them is still good.
    const nope = new Map(Array.isArray(c.nope) && c.nope.length === options.length ? options.map((o, i) => [o, sentence(cut(str(c.nope[i]), 200))]) : []);
    // The AI likes to put the right answer first. Mix them, so the spot gives nothing away.
    for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    const out = { q: words(c.q, 300), options, answer: options.indexOf(right), why: words(c.why, 400) };
    if ([...nope.values()].some(Boolean)) out.nope = options.map(o => (o === right ? '' : nope.get(o)));
    return out;
  }
  // A practice tool is only data. The page checks it with the tool's own code (PRACTICE.md) and leaves out what does not work.
  const cleanTool = (tool, allowed) => (isObj(tool) && allowed.includes(tool.type) && jd(tool).length <= 9000 ? tool : null);
  // One step, tidy. With a style: only the parts that style shows, whatever else the AI wrote.
  const headline = v => { const s = words(v).replace(/^\s*step \d+\s*[:.–-]\s*(?=\S)/i, ''); return words(Array.from(s).length > 60 ? s.split(': ')[0] : s, 60); };  // the bar already says which step it is, and a whole stage keeps only its name
  function cleanStep(s, style = '', show = null) {
    obj(s);
    if (style) return cleanStyled(s, style, show || {});
    const out = { title: headline(s.title), say: words(s.say), do: words(s.do), ...Object.fromEntries(WAYS.filter(w => w !== 'draw' || s.draw).map(w => [w, words(s[w])])), check: cleanCheck(s.check) };
    const moves = cleanMoves(s.moves), tool = cleanTool(s.tool, P.LESSON.TOOLS);
    if (moves) out.moves = moves;
    if (tool) out.tool = tool;
    return out;
  }
  // At most so many letters, and never half a sentence: it ends after the last whole one, or else after the last whole part.
  function whole(v, most) {
    const s = words(v, 5000), a = Array.from(s); if (a.length <= most) return s;
    const head = n => a.slice(0, n).join(''), ends = [...head(most + 1).matchAll(/[.!?](?=\s)/g)].map(m => m.index + 1), all = ends.length ? ends : [...head(most).matchAll(/[,;:]? [-–] |; |, (?=(?:but|so|then|because|which|while|when|where) )/g)].map(m => m.index);
    return all.length ? sentence(head(most + 1).slice(0, all.at(-1)).trim()) : head(most + 200);
  }
  const SAY = { hands: 300, visual: 240, memorize: 300 };
  function pitch(n) { const m = typeof n === 'string' && n.match(/^([A-G])([#b]*)(\d)$/); return m ? { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + m[2].split('#').length - m[2].split('b').length + 12 * m[3] : null; }
  // A chord with finger numbers that no hand can reach (C3 E4 G4) gets its low note up to the others, in the tool and in the words.
  function oneHand(step) {
    const tool = step.tool || {}, chords = tool.chords || (tool.how === 'together' ? [tool.notes] : []), up = {};
    if (tool.type !== 'piano' || !Array.isArray(chords) || !(tool.fingers || /\bfingers?\b/.test(step.do || ''))) return;
    for (const c of chords) if (Array.isArray(c) && c.length >= 3 && c.length <= 4 && c.every(n => pitch(n) !== null)) {
      const gap = pitch(c[1]) - pitch(c[0]);
      if (gap > 12 && gap < 20 && pitch(c.at(-1)) - pitch(c[1]) < 12) { const old = c[0]; up[old] = c[0] = old.slice(0, -1) + (Number(old.at(-1)) + 1); }
    }
    for (const k of Object.keys(up)) if (chords.some(c => Array.isArray(c) && c.includes(k))) delete up[k];
    if (!Object.keys(up).length) return;
    const now = s => s.replace(/(?<![A-Za-z#])[A-G][#b]?\d(?!\d)/g, n => up[n] || n);
    for (const f of ['say', 'do']) if (f in step) step[f] = now(step[f]);
    if (step.check) step.check = { ...step.check, q: now(step.check.q), why: now(step.check.why) };
  }
  // show: what the page draws in this step (projects.py).
  function cleanStyled(s, style, show) {
    const S = P.LESSON.STYLES[style], has = f => S.fields.includes(f), out = { title: headline(s.title) };
    if (has('say')) out.say = whole(s.say, SAY[style]);
    if (has('do')) out.do = words(s.do, 600);
    if (has('lines')) {
      out.lines = arr(s.lines).filter(x => x !== '').map(x => words(x, 320));
      if (out.lines.length < 3 || out.lines.length > 12) throw bad();
    }
    if (has('talk')) out.talk = { ask: words(obj(s.talk).ask, 240), good: words(s.talk.good, 400) };
    if (has('check')) out.check = cleanCheck(show.check || s.check);
    const moves = has('moves') && cleanMoves(s.moves), tool = has('tool') && cleanTool(s.tool, Object.values(S.tools).flat());
    if (moves) out.moves = moves;
    if (tool) out.tool = tool;
    const drawn = Object.keys(show).length > 0;
    if ('cube' in show || drawn && style === 'visual') { delete out.tool; delete out.moves; }  // one picture is enough, and this one is right
    for (const k of Object.keys(show)) if (k !== 'check') out[k] = structuredClone(show[k]);
    oneHand(out);
    if (['visual', 'memorize'].includes(style) && !drawn && !out.tool && !out.moves) throw bad();  // this style is nothing without its tool
    return out;
  }
  const styleOf = d => (typeof d?.style === 'string' && Object.hasOwn(P.LESSON.STYLES, d.style) ? d.style : '');
  function cleanLesson(d) {
    const steps = arr(obj(d).steps).map(s => cleanStep(s));
    if (steps.length < 2 || steps.length > P.LESSON.MOST) throw bad();
    const tongue = cleanTongue(d.tongue);
    return { title: words(d.title, 80), can: arr(d.can).map(c => words(c, 140)).slice(0, 3), steps, ...(Object.hasOwn(P.LESSON.KINDS, d.kind) && { kind: d.kind }), ...(tongue && { tongue }) };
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
      403: `${who} blocked this. Maybe the key reached its spending limit. Look in your account there.`, 404: `${who} does not know that model, or the address is wrong. Check both in Settings.`,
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
  // How to ask for thinking: false, true, 'low' or a number, the most tokens it may think.
  const effort = think => !think ? { enabled: false } : typeof think === 'number' ? { max_tokens: think } : { effort: think === true ? 'high' : think };
  async function chat(p, model, messages, think = true, tokens = 16000, seconds = 110) {
    const id = p.base + ' ' + model, off = new Set(quirks.get(id));
    for (let round = 0; round < 5; round++) {
      const body = { model, messages };
      if (!off.has('format')) body.response_format = { type: 'json_object' };
      if (!off.has('reasoning')) body.reasoning = effort(think);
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

  // The answer in pieces, without thinking first, like chat_live in provider.py. An AI that can't do that gives one big piece.
  async function* chatLive(p, model, messages, tokens = 9000, seconds = 60, think = false) {
    const id = p.base + ' ' + model, off = new Set(quirks.get(id)), wait = (whereOf(p.base) === 'pc' ? seconds * 3 : seconds) * 1000;
    for (let round = 0; round < 5; round++) {
      const body = { model, messages, stream: true };
      if (!off.has('format')) body.response_format = { type: 'json_object' };
      if (!off.has('reasoning')) body.reasoning = effort(think);
      if (!off.has('tokens')) body[off.has('old tokens') ? 'max_completion_tokens' : 'max_tokens'] = tokens;
      const stop = new AbortController(); let timer = setTimeout(() => stop.abort(), wait);
      try {
        const r = await fetch(p.base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(p.key && { Authorization: 'Bearer ' + p.key }) },
          body: JSON.stringify(body), redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
        if (!r.ok) {
          const said = await r.text(), before = off.size, refuses = name => name in body && said.includes(name);
          if (r.status === 400 || r.status === 422) {
            if (refuses('response_format')) off.add('format');
            if (refuses('reasoning')) off.add('reasoning');
            if (refuses('max_completion_tokens')) off.add('tokens'); else if (refuses('max_tokens')) off.add('old tokens');
          }
          if (off.size === before) throw failed(p, r.status);
          continue;
        }
        quirks.set(id, off);
        const reader = r.body.getReader(), letters = new TextDecoder(); let line = '', whole = '', held = '';
        const keep = p.key.length >= 6 ? p.key.length : 0;  // a key could be cut in two by the pieces
        for (;;) {
          const { done, value } = await reader.read();
          clearTimeout(timer); timer = setTimeout(() => stop.abort(), wait);
          line += done ? letters.decode() + '\n' : letters.decode(value, { stream: true });
          const lines = line.split('\n'); line = lines.pop();
          for (const l of lines) {
            if (!l.startsWith('data:')) { if (!l.startsWith(':')) whole += l + '\n'; continue; }
            if (l.slice(5).trim() === '[DONE]') continue;
            const d = JSON.parse(l.slice(5));
            if (!isObj(d) || d.error) throw new Oops(`${p.name} stopped in the middle. Try again.`);
            const c = d.choices?.[0]?.delta?.content;
            if (typeof c !== 'string' || !c) continue;
            held = hide(p, held + c);
            if (held.length > keep) { yield held.slice(0, held.length - keep); held = held.slice(held.length - keep); }
          }
          if (done) break;
        }
        if (held) yield held;
        if (whole.trim()) {  // it answered in one go
          const said = JSON.parse(whole).choices[0].message.content;
          yield hide(p, Array.isArray(said) ? said.map(x => x?.text || '').join('') : String(said || ''));
        }
        return;
      } catch (e) {
        if (e instanceof Oops) throw e;
        if (stop.signal.aborted) throw new Oops(`${p.name} took too long. Try again.`);
        if (e instanceof SyntaxError || (e instanceof TypeError && /undefined|null/.test(e.message))) throw new Oops(`${p.name} sent something I could not read. Try again.`);
        throw new Oops(whereOf(p.base) === 'pc' ? `I can’t reach ${p.name} on this computer. Check that it runs and that it allows web pages to use it.`
          : `I can’t reach ${p.name}. Check your internet and the address. Some AI services do not answer web pages at all.`);
      } finally { clearTimeout(timer); stop.abort(); }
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
    return { id, preset, name: other ? new URL(base).host.slice(0, 40) : p.name, base, key, model: line(b.model), vision: line(b.vision), checker: line(b.checker), remember: !!b.remember };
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
      if (t.checker && t.checker !== t.model) {
        try { parse(await chat(t, t.checker, system(hello), false, 1000, 40)); }
        catch (e) { throw new Oops(`The model that checks did not work. ${e instanceof Oops ? e.message : 'Its answer made no sense.'}`, 'checker'); }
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
  async function ask(content, think = true, seconds = 110, tokens = 16000, job = '') {
    const e = active();
    if (!ready(e)) throw new Oops('I need an AI key first. Open Settings and paste it in.');
    const answer = await chat(e, e[job] || (Array.isArray(content) && e.vision) || e.model, system(content), think, tokens, seconds);
    try { return parse(answer); } catch { throw Object.assign(new Oops('My brain scrambled that answer. Try again.'), { scrambled: true }); }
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
    let step = isObj(b.step) ? b.step : {};
    if (Array.isArray(step.lines)) step = { ...step, say: step.lines.join(' ') };  // an audio step says it all in its lines
    return { lesson: cut(String(b.lesson ?? ''), 120), step: jd(Object.fromEntries(['title', 'say', 'do', ...WAYS].map(k => [k, cut(String(step[k] ?? ''), 900)]))), extra: cut(String(b.extra || ''), 1500) };
  }
  const NO_PICTURE = 'I did not get a picture. Try again.';

  // ---------- a lesson, part by part: the same way as lesson.py and lesson_parts in server.py ----------
  const L = P.LESSON, line1 = (v, most) => (typeof v === 'string' ? cut(v.replace(/\s+/g, ' ').trim(), most) : ''), oneOf = (v, list, other) => (list.includes(v) ? v : other);
  // Who pressed "Quite a lot" is no beginner, whatever the AI made of their words.
  const floor = (level, button) => (level === 'beginner' && button.toLowerCase().includes('quite a lot') ? 'intermediate' : level);
  function cleanRoute(d, topic = '', button = '') {
    return { kind: Object.hasOwn(L.KINDS, d.kind) ? d.kind : 'knowledge', hobby: line1(d.hobby, 40) || cut(topic, 40), level: floor(oneOf(d.level, Object.keys(L.LEVEL_RULES), 'beginner'), button),
      goal: line1(d.goal, 300) || topic, knows: (Array.isArray(d.knows) ? d.knows : []).slice(0, 4).map(k => line1(k, 120)).filter(Boolean), named: line1(d.named, 60),
      parts: (Array.isArray(d.parts) ? d.parts : []).slice(0, L.MOST).map(p => line1(p, 60)).filter(Boolean),
      notes_are: oneOf(d.notes_are, ['about_me', 'material', 'both', 'none'], 'both'), search: line1(d.search, 90), hello: line1(d.hello, 200), style: styleOf(d) };
  }
  const plain = s => String(s).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}_]+/gu, ' ').trim().split(' ');
  function openingOf(...said) {
    const all = ` ${said.map(s => plain(s).join(' ')).join(' ')} `;
    return L.OPENINGS.find(o => all.includes(` ${plain(o.name).filter(w => !['opening', 'defence', 'defense', 'game'].includes(w)).join(' ')} `)) || null;
  }
  function endgameOf(...said) {
    const all = ` ${said.map(s => plain(s).join(' ')).join(' ')} `;
    return L.ENDGAMES.find(o => o.names.some(n => all.includes(` ${n} `))) || null;
  }
  // The row of projects.py that they want, or null.
  function projectOf(route, topic = '') {
    const said = ` ${[topic, route.named, route.hobby, route.goal].map(s => plain(s).join(' ')).join(' ')} `;
    return L.PROJECTS.find(p => !(p.whole && (route.named || p.but.some(b => said.includes(` ${b} `)))) && p.kinds.includes(route.kind) && (!p.levels || p.levels.includes(route.level)) && p.names.some(row => row.every(n => said.includes(` ${n} `)))) || null;
  }
  // How long the lesson gets: the same as settle in lesson.py.
  function settle(route, project = null, topic = '', own = false) {
    const style = route.style || '', said = plain(`${topic} ${route.named} ${route.goal}`).join(' '), base = style ? L.STYLES[style].steps : 4;
    let parts = own ? [] : route.parts, shows = [];
    if (project?.parts.length && !own && project.stages.includes(route.level) && !project.but.some(b => said.includes(b))) { ({ parts } = project); shows = (project.drawn || ['hands', 'visual']).includes(style) ? project.show : style === 'memorize' ? project.cards || [] : []; }
    const total = Math.max(base, Math.min(parts.length, project?.most ?? L.MOST, style === 'memorize' ? 5 : L.MOST));
    return { ...route, stages: parts, total, parts: parts.length > base ? parts : [], shows, bare: shows.length > 0 && ('cube' in shows[0] || 'tool' in shows[0] || style === 'visual'), asked: shows.length > 0 && ('check' in shows[0] || style === 'memorize') };
  }
  const strategyFacts = (route, ...said) => {
    const o = route.kind === 'strategy' && openingOf(route.named, ...said); if (o) return { state: 'opening', opening: o };
    const p = projectOf(route, said[0]); if (p) return { state: 'project', project: p };
    if (route.kind !== 'strategy') return null;
    const e = `${said.join(' ')} ${route.hobby} ${route.goal}`.toLowerCase().includes('chess') && endgameOf(route.named, ...said); return e ? { state: 'endgame', endgame: e } : null;
  };
  // ---------- the rules of chess, by app/tools/chess.js ----------
  const numbered = (moves, start = 0) => moves.map((m, k) => { const i = k + start; return (i % 2 ? (k || !start ? '' : `${(i + 1) / 2}...`) : `${i / 2 + 1}.`) + m; }).join(' ');
  function pieces(fen) {
    const side = { w: [], b: [] };
    fen.split(' ')[0].split('/').forEach((row, r) => { let f = 0; for (const c of row) { if (c > '0' && c < '9') { f += Number(c); continue; } const up = c.toUpperCase(); side[c === up ? 'w' : 'b'].push((up === 'P' ? '' : up) + 'abcdefgh'[f++] + (8 - r)); } });
    return `White: ${side.w.sort().join(' ')}. Black: ${side.b.sort().join(' ')}.`;
  }
  function playMoves(moves, fen) {
    const Chess = win.chess?.Chess || win.Chess, out = { bad: '', fens: [], said: [] }; let game;
    if (!Chess) return out;
    try { game = fen ? new Chess(fen) : new Chess(); } catch { return { ...out, bad: 'the position can not be on a board' }; }
    out.fens.push(game.fen());
    for (const [i, m] of moves.entries()) {
      const legal = game.moves(); let done;
      try { done = game.move(String(m).replace(/^\d+\.+\s*|[!?]+$|\s/g, '')); } catch { done = null; }
      if (!done) return { ...out, bad: `move ${i + 1} (counted from the start position), ${cut(String(m), 12)}, is not legal there (${game.turn() === 'w' ? 'White' : 'Black'} to move, position ${game.fen()}; legal: ${legal.sort().join(' ')})` };
      out.said.push(done.san); out.fens.push(game.fen());
    }
    return out;
  }
  // What the words of a step say about moves that the boards of its line show to be false, or ''.
  function claims(step, fens) {
    const Chess = win.chess?.Chess || win.Chess, SAN = '(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8]|O-O-O|O-O)', legal = new Map();
    for (const fen of fens) for (const m of new Chess(fen).moves()) { const san = m.replace(/[x+#]/g, ''); legal.set(san, legal.get(san) || /[+#]$/.test(m)); }
    for (const m of jd(step).matchAll(new RegExp(`(?<![\\w-])(${SAN})[+#]`, 'g'))) if (legal.get(m[1].replace('x', '')) === false) return `${m[0]} is written as a check, but ${m[1]} gives no check on this board`;
    for (const o of Array.isArray(step.check?.options) ? step.check.options : []) {
      const move = str(o).trim().replace(/^\d+\.+\s*|[+#!?.]+$/g, '');
      if (new RegExp(`^${SAN}$`).test(move) && 'KQRBNO'.includes(move[0]) && !legal.has(move.replace('x', ''))) return `the answer option ${move} is not a legal move in any position of this step`;
    }
    return '';
  }
  // What the real rules say about the chess moves of a step: [what is wrong or '', the truth in words or ''].
  function board(step) {
    let t = step.tool; if (!isObj(t) || t.type !== 'chess') return ['', ''];
    if (Array.isArray(t.line)) { const before = Array.isArray(t.before) ? t.before : []; t = { ...t, moves: [...before, ...t.line.map(x => (isObj(x) ? x.move : x))], from: before.length }; }
    const g = playMoves((Array.isArray(t.moves) ? t.moves : []).slice(0, 24), str(t.fen)), first = Number.isInteger(t.from) && t.from >= 0 && t.from < g.fens.length ? t.from : 0;
    let said = g.fens.length ? `Before the learner's first move: ${pieces(g.fens[first])}` : '';
    if (g.said.length && !g.bad) said += checksSaid(g) + ` All moves: ${numbered(g.fens[0].includes(' w ') ? g.said : ['...', ...g.said])}. After the last move: ${pieces(g.fens.at(-1))}`;
    return [g.bad || claims(step, g.fens) || falseCheck(t, g.said), said];
  }
  // From where each check of a line comes, because "from the side" and "from behind" get mixed up, and whether it ends in mate.
  function checksSaid(g) {
    const rows = [];
    g.said.forEach((san, k) => {
      const m = san.match(/^[RQ].*([a-h])([1-8])[+#]$/); if (!m) return;
      const [grid, turn] = g.fens[k + 1].split(' '); let king = '';
      grid.split('/').forEach((row, r) => { let f = 0; for (const c of row) { if (c > '0' && c < '9') f += Number(c); else { if (c === (turn === 'w' ? 'K' : 'k')) king = 'abcdefgh'[f] + (8 - r); f++; } } });
      if (king[0] === m[1]) rows.push(`${san} along the ${m[1]}-file`); else if (king[1] === m[2]) rows.push(`${san} along row ${m[2]}, from the side`);
    });
    return (rows.length ? ` The checks: ${rows.join(', ')}.` : '') + (g.said.at(-1).endsWith('#') ? '' : ' No move of this line is mate.');
  }
  function falseCheck(t, said) {
    const at = Number.isInteger(t.from) ? t.from : 0;
    for (const [k, m] of (Array.isArray(t.line) ? t.line : []).entries()) if (isObj(m) && said[at + k] && CHECKS.test(str(m.why)) && !/[+#]$/.test(said[at + k])) return `the words beside ${said[at + k]} call it a check, but it gives none`;
    return '';
  }
  const CHECKS = /^(?:(?:black|white|the rook|the queen|it|now|a|another|one more|last|the forcing|the last|side|first)\s+)*(?:gives? )?(?:a |another )?checks?\b(?! (?:if|that|whether|for|where|how|what))/i;
  function repeated(step, before) {
    const played = s => {
      const t = s.tool; if (!isObj(t) || t.type !== 'chess') return '';
      const b = Array.isArray(t.before) ? t.before : [], moves = Array.isArray(t.line) ? [...b, ...t.line.map(x => (isObj(x) ? x.move : x))] : t.moves;
      return Array.isArray(moves) && moves.length ? jd([str(t.fen), Array.isArray(t.line) ? b.length : t.from ?? null, moves.map(String)]) : '';
    };
    const tests = s => (isObj(s.tool) && s.tool.type === 'code' && Array.isArray(s.tool.tests) ? jd(s.tool.tests.filter(isObj).map(x => String(x.call)).sort()) : '[]'), code = tests(step), same = code === '[]' ? -1 : before.findIndex(s => tests(s) === code);
    if (same >= 0) return `it has the same code to write as step ${same + 1}: give it a new task with other tests, one step further`;
    const mine = played(step), i = mine ? before.findIndex(s => played(s) === mine) : -1;
    return i < 0 ? '' : `it plays exactly the same moves on the same board as step ${i + 1}: use another line of the facts, or start later in the line`;
  }
  function tooLong(step, t) {
    if (!Array.isArray(t.shots) || typeof t.total !== 'number') return '';
    for (const m of `${t.task} ${step.do}`.matchAll(/(?:no(?:ne| shot)?|every|each|all|longer|more|under|most|trim|keep)\b[^.!?]{0,60}?(\d+(?:\.\d+)?) ?(?:s|secs?|seconds?)\b(?: or (?:less|shorter|under))?/gi)) {
      const n = t.shots.length, most = Number(m[1]);
      if (/(shot|clip)/i.test(m[0]) && /(over|longer|more than|or less|or shorter|under|at most|to )/i.test(m[0]) && most * n < t.total - .15) return `it can not be done: ${n} shots of at most ${m[1]} seconds make ${Number((most * n).toPrecision(6))} seconds, not ${t.total}. Change the shots, the total or the rule, so the sums fit`;
    }
    return '';
  }
  const chordRows = (name, route) => Object.entries(L.CHORDS[name]).filter(([c]) => route.level !== 'beginner' || /^[A-G]b?[m7]?$/.test(c)).map(([c, how]) => `${c}: ${how}`).join('\n');
  function chordsPart(route) {
    const about = plain(`${route.hobby} ${route.goal}`).join(' '), name = route.kind === 'music' && ['guitar', 'ukulele'].find(n => about.includes(n));
    return name ? fill(L.FACTS.chords, { words: chordRows(name, route) }) : '';
  }
  function pianoPart(route) {
    const about = plain(`${route.hobby} ${route.goal} ${route.named}`), any = (...w) => w.some(x => about.includes(x));
    return route.kind === 'music' && any('piano', 'keyboard', 'keys') && any('chord', 'chords', 'song', 'songs', 'accompany') ? fill(L.FACTS.piano, { words: chordRows('piano', route) }) : '';
  }
  const factsPart = (route, facts) => namedPart(route, facts) + (route.shows?.length ? '' : chordsPart(route) + pianoPart(route));
  // The AI copied the moves of a checked position and forgot the position itself: put it back.
  function setBoard(step, facts) {
    const t = isObj(step.tool) ? step.tool : {};
    if (t.type === 'chess' && stranger(step, facts)) {
      const said = (Array.isArray(t.line) ? t.line : []).map(m => String(isObj(m) ? m.move : m)).join(' '), row = [...facts.project.facts.matchAll(/"fen": "([^"]+)", line: (.+?)\. Why/g)].find(r => r[2] === said);
      if (row) step.tool = { ...t, fen: row[1], before: [] };
    }
    return step;
  }
  // A chess position that is not one of the checked ones, in a lesson that has checked ones.
  function stranger(step, facts) {
    const t = isObj(step.tool) ? step.tool : {}, sure = facts?.project?.facts || '';
    if (!sure.includes('"fen"') || t.type !== 'chess') return '';
    return t.fen && sure.includes(String(t.fen)) ? '' : 'its position is not one of the checked ones: take one of the given "fen" that no other step has, with all its moves';
  }
  function namedPart(route, facts) {
    if (facts?.opening) { const o = facts.opening, g = playMoves(o.moves), rows = (o.more || []).map(m => `- ${numbered(m.line, o.moves.length)} (${m.score})`).join('\n'); return fill(L.FACTS.opening, { ...o, moves: numbered(g.said), after: pieces(g.fens.at(-1) || ''), more: rows && fill(L.FACTS.next, { rows }) }); }
    if (facts?.project) return facts.project.facts;
    if (facts?.endgame) { const o = facts.endgame; return fill(L.FACTS.endgame, { ...o, moves: numbered(o.moves), other: numbered(o.other), other2: numbered(o.other2), after: pieces(o.fen), moves2: numbered(o.moves2), after2: pieces(o.fen2) }); }
    if (facts?.words) return fill(L.FACTS.told, { named: route.named || 'trick', words: facts.words });
    if (route.kind === 'strategy' && (route.hobby + route.goal).toLowerCase().includes('chess')) return L.FACTS.chess;
    // A web page can't search for videos, so the AI is told to say what it does not know.
    return route.named && facts ? fill(L.FACTS.unsure, { named: route.named }) : '';
  }
  // How the prompts speak of the steps: 4 in a lesson with everything, fewer in one for a single way of learning.
  const missing = (had, n = 4) => { const left = Array.from({ length: n - had }, (_, i) => had + 1 + i); return !left.length ? '' : left.length === 1 ? `step ${left[0]}` : `steps ${left.slice(0, -1).join(', ')} and ${left.at(-1)}`; };
  const totalOf = route => route.total || (route.style ? L.STYLES[route.style].steps : 4);
  function countWords(route) {
    const n = totalOf(route), parts = route.parts || [], size = parts.length >= n && n > 3 && route.total ? 'long' : 'short';
    const more = { count: n, each: L.SIZE[parts.length === n ? 'each' : 'spread'], stages: parts.map((p, i) => `${i + 1}. ${p}`).join(', ') };
    return { count: n, later: missing(1, n), span: n > 3 ? `steps 2 to ${n}` : missing(1, n), others: n === 3 ? ', ... 3' : n === 4 ? ', ... 3 and 4' : `, ... up to ${n}`, size: fill(L.SIZE[size], more), ending: fill(L.SIZE[`${size}_end`], more) };
  }
  // The plan of a thing that projects.py knows from start to end.
  const readyPlan = route => route.parts.slice(1).map((p, i) => { const { alg } = route.shows[i + 1].cube || {}; return `Step ${i + 2}: ${p}.${alg ? ` The page turns a cube there and plays ${alg}.` : ''}`; });
  const styleRules = style => (style ? '\n' + L.STYLES[style].rules : ''), shapeOf = (kind, style, bare, asked) => L.SHAPES[style ? `${kind}:${style}${bare ? ':bare' : ''}${asked ? ':asked' : ''}` : kind];
  // The same rules without the sentences about fields or tools that this style does not have.
  function trim(words, kind, style, bare = false, asked = false) {
    if (!style) return words;
    const gone = new Set(L.STYLES[style][bare ? 'bare' : 'gone'][kind].concat(asked ? ['check'] : [])), out = [];
    for (const line of words.replaceAll('Fill in only its data:', 'Fill in only the data of "tool":').split('\n')) {
      if (line.startsWith('- A language:') && gone.has('speak') || line.startsWith('- The wrong options') && gone.has('check')) continue;
      const kept = line.split(/(?<=[.!?]) (?=[A-Z"])/).filter(s => ![...s.matchAll(/"(\w+)"/g)].some(m => gone.has(m[1])) && !(gone.has('tool') && /\btools?\b/.test(s)));
      if (kept.length) out.push((kept[0].startsWith('- ') || !line.startsWith('- ') ? '' : '- ') + kept.join(' '));
    }
    return out.join('\n');
  }
  // had: the steps the learner already has. Then this asks for the others.
  function lessonPrompt(w, route, facts, source, pics, had = [], steps = [], most = 0) {
    const B = L.LESSON, talk = route.kind === 'knowledge', style = route.style || '', { bare, asked } = route;
    return fill(trim(B.head + (route.knows.length ? B.knows : '') + (w.notes && ['about_me', 'both'].includes(route.notes_are) ? B.notes : '') + (w.learner ? B.learner : '') + (w.practice ? B.practice : '')
      + (source || pics ? B.material : '') + '@@facts@@' + B.tail.replace('@@part@@', () => B[had.length ? 'rest' : route.shows?.length ? 'known' : 'first']), route.kind, style, bare, asked), { ...countWords(route), style_rules: trim(styleRules(style), route.kind, style, bare, asked), rules_field: style === 'hands' ? L.RULES_FIELD : '', topic: w.topic || 'whatever the material below is about', goal: route.goal, level: route.level, level_rule: L.LEVEL_RULES[route.level],
      knows: route.knows.join('; '), notes: cut(w.notes, 3000), learner: w.learner, material: cut(source, 120000), facts: factsPart(route, facts), kind_rules: asked ? '' : trim(L.KINDS[route.kind].rules, route.kind, style, bare),
      tongue: talk ? L.TONGUE : '', tongue_field: talk ? '"tongue": {"lang": "...", "words": ["..."]}, ' : '', step: shapeOf(route.kind, style, bare, asked), had: jd(had), missing: had.length ? missing(had.length, most || totalOf(route)) : '', plan: steps.join(' / ') || 'none' });
  }
  const checkPrompt = (route, facts, steps, i, known) => lookPrompt(L.CHECK, route, facts, steps, i, known), findPrompt = (route, facts, steps, i) => lookPrompt(L.FIND, route, facts, steps, i);
  // The mistakes of an answer to findPrompt, in words for the one who repairs them, or ''.
  const found = d => (Array.isArray(d.mistakes) ? d.mistakes : []).filter(isObj).slice(0, 4).map(m => [m.quote, m.truth].map(x => (typeof x === 'string' ? x : '').replace(/\s+/g, ' ').trim())).filter(m => m[1]).map(([q, truth]) => `"${cut(q, 200)}": ${cut(truth, 300)}`).join(' / ');
  const planPrompt = (route, facts, notes, had) => fill(L.PLAN, { ...countWords(route), style_rules: styleRules(route.style), hobby: route.hobby || route.goal, goal: route.goal, level: route.level, level_rule: L.LEVEL_RULES[route.level], knows: route.knows.join('; ') || 'nothing said',
    notes: cut(notes, 3000) || 'none', facts: factsPart(route, facts), had: jd(had), kind_rules: trim(L.KINDS[route.kind].rules, route.kind, route.style, route.bare, route.asked) });
  // The rows of an answer to planPrompt, one for each step that is still to come, in words for the writer, or [].
  function planned(d, need = 3) {
    const word = (v, most) => cut((typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim(), most);
    const rows = (Array.isArray(d.plan) ? d.plan : []).filter(isObj).slice(0, need).map(p => [word(p.teach, 300), word(p.do, 300), word(p.facts, 600)]);
    return rows.length === need && rows.every(r => r[0] && r[1]) ? rows.map(([teach, todo, sure], i) => `Step ${i + 2}: ${teach} The learner: ${todo}${sure ? ` Right for sure: ${sure}` : ''}`) : [];
  }
  function lookPrompt(prompt, route, facts, steps, i, known) {
    return fill(prompt, { goal: route.goal, level: route.level, level_rule: L.LEVEL_RULES[route.level], facts: factsPart(route, facts), before: jd(steps.slice(0, i).map(s => Object.fromEntries(['title', 'do'].filter(k => k in s).map(k => [k, s[k]])))),
      step: jd(steps[i]), known: known ? `Surely wrong: ${known.replace(/\.+$/, '')}. Repair that.` : '', board: board(steps[i])[1] ? `The rules of chess, by a computer, so this is true: ${board(steps[i])[1]}\n` : '', knows: `${route.knows.length ? ` Also wrong: teaching something they can already do: ${route.knows.join('; ')}.` : ''}${route.level === 'beginner' ? '' : L.TOO_EASY}`, shape: shapeOf(route.kind, route.style, route.bare, route.asked) });
  }
  // What is surely wrong with a step, or ''. The page checks the tool itself more closely.
  function problem(step, kind, style = '') {
    if (/(\? no, (it|that|the)\b|\bno[!,.]? wait\b|\bwait,? no\b|[?!.:] wait\b[:,]|\blet me (use|fix|re|correct|try)|\bactually, no\b)/i.test(jd(step))) return 'a field shows the writer thinking out loud';
    const t = step.tool, tools = style ? L.STYLES[style].tools[kind] || [] : L.KINDS[kind].tools;
    if (!t && (step.cube || step.fold && style === 'visual')) return '';  // the page draws it
    if (!t) return kind === 'knowledge' && !style || style && (!tools.length || step.moves) ? '' : 'the practice tool is missing';
    if (!tools.includes(t.type)) return 'this practice tool does not belong to this kind of lesson';
    if (t.type === 'chess') return board(step)[0];
    if (t.type === 'timeline') return tooLong(step, t);
    const calls = t.type === 'code' ? (Array.isArray(t.tests) ? t.tests : []).filter(isObj).map(x => String(x.call || '')) : null;
    if (calls && (!calls.length || calls.some(c => !c.includes('(') || /^\s*(print|console\.log)\b/.test(c)))) return 'a test must call a function that returns a value, printing can not be tested';
    return '';
  }
  // Reads a lesson while it is still being written. feed(more text) gives the steps that got complete.
  function partsReader() {
    let all = '', at = -1;
    return { get text() { return all; },
      title() { const m = all.match(/"title"\s*:\s*("(?:[^"\\]|\\.)*")/); try { return m ? JSON.parse(m[1]) : ''; } catch { return ''; } },
      // The foreign words come before the steps, so Alien says them right from the first one.
      tongue() { const m = all.match(/"tongue"\s*:\s*(\{[^{}]*\})/); return m ? firstObject(m[1]) : null; },
      feed(more) {
        all += more; const out = [];
        if (at < 0) { const m = /"steps"\s*:\s*\[/.exec(all); if (!m) return out; at = m.index + m[0].length; }
        if (!more.includes('}')) return out;
        for (;;) {
          const from = at + /^[\s,]*/.exec(all.slice(at))[0].length;
          if (all[from] !== '{') return out;
          let depth = 0, inside = false, i = from;
          for (; i < all.length; i++) {
            const c = all[i];
            if (inside) { if (c === '\\') i++; else if (c === '"') inside = false; } else if (c === '"') inside = true; else if (c === '{') depth++; else if (c === '}' && !--depth) break;
          }
          if (i >= all.length) return out;
          at = i + 1; const step = firstObject(all.slice(from, at)); if (step) out.push(step);
        }
      } };
  }
  function wish(b) {
    const notes = cut(str(b.notes), 60000), pics = pictures(b.images, 12); let source = '';
    if (str(b.link)) throw new Oops('YouTube links only work in the app on your computer. Paste the words of the video under Notes.', 'link');
    for (const f of (b.files || []).slice(0, 3)) {
      const raw = Uint8Array.from(win.atob(String(f.data || '').split(',').pop()), c => c.charCodeAt(0));
      if (String.fromCharCode(...raw.slice(0, 5)) === '%PDF-') throw new Oops('I can only read PDFs in the app on your computer. Take a photo of the page, or paste its words under Notes.');
      source += `\n\nFile ${cut(String(f.name ?? 'file'), 100)}:\n${cut(new TextDecoder().decode(raw), 60000)}`;
    }
    const w = { topic: cut(str(b.topic), 100), level: cut(str(b.level), 200), notes, learner: cut(str(b.learner), 2400), practice: b.mode === 'practice', how: cut(str(b.how), 1500), style: styleOf(b) };
    if (!(w.topic || notes || source.trim() || pics.length)) throw new Oops('Tell me what we are learning first!');
    return { w, source: source.trim(), pics };
  }
  const THINK = 2500;  // the most tokens the check and the writer may think
  // What is wrong with a step, in words, or ''. Only looking, without repairing, finds twice as many mistakes.
  async function mistakes(prompt) {
    try { return found(await ask(prompt, THINK, 60, 9000, 'checker')); } catch (e) { if (!e.scrambled) throw e; }
    return found(await ask(prompt, false, 40, 2000, 'checker'));
  }
  // The strict check of a step. When thinking takes all the room, or the repaired step is missing, it is asked once more without.
  async function lookAgain(prompt) {
    try { const d = await ask(prompt, THINK, 60, 9000, 'checker'); if (!d.wrong || isObj(d.new)) return d; } catch (e) { if (!e.scrambled) throw e; }
    return ask(prompt, false, 40, 5000, 'checker');
  }
  // The page ran the practice tool of a step for real and it did not hold up: the step comes back repaired.
  async function mend(b) {
    const route = cleanRoute(isObj(b.plan) ? b.plan : {}, cut(String(b.lesson || ''), 100));
    let step; try { step = cleanStep(b.step, route.style); } catch { throw new Oops('I need a whole step to repair.'); }
    const known = `the page ran the practice tool and it failed: ${words(b.why, 600)}`;
    let made; const d = await lookAgain(checkPrompt(route, strategyFacts(route, route.goal), [step], 0, known));
    try { made = cleanStep(d.new, route.style); } catch { throw new Oops('I could not repair that step.'); }
    const wrong = problem(made, route.kind, route.style); if (wrong) throw new Oops('I could not repair that step: ' + cut(wrong, 200));
    return { step: made };
  }
  // Calls on(name, data) for every part the moment it is there. Stops when on() gives false.
  async function live(b, on) {
    const begin = Date.now(), secs = () => Math.round((Date.now() - begin) / 100) / 10, checks = []; let open = true;
    const tell = (name, d) => { if (open && on(name, d) === false) open = false; return open; };
    tell('stage', { now: 'read' });
    const { w, source: own, pics } = wish(b); let source = own, r = {}, facts = null;
    for (let n = 0; n < 2 && !Object.hasOwn(L.KINDS, r.kind ?? ''); n++) {  // now and then the answer is garbled, and a wrong kind gives the wrong tools
      try {
        r = await ask(fill(L.ROUTE, { topic: w.topic || 'not said', level: w.level || 'not pressed', notes: cut(w.notes, 3000) || 'none', learner: cut(w.learner, 1200) || 'nothing', added: source || pics.length ? 'They also added files, pictures or a video.' : '' }), false, 25, 700);
      } catch (e) { if (!e.scrambled) throw e; }  // the lesson can still be made from the words themselves
    }
    const { style } = w; let route = { ...cleanRoute(r, w.topic, w.level), style };
    if (w.practice) route.named = '';
    if (w.notes && ['material', 'both'].includes(route.notes_are) && w.notes.length > (route.notes_are === 'material' ? 0 : 600)) source = `${w.notes}\n\n${source}`.trim();
    facts = w.how ? null : strategyFacts(route, w.topic, cut(w.notes, 3000));
    route = settle(route, facts?.project, w.topic, Boolean(w.practice || w.how || source || pics.length));
    const { total } = route, shown = i => route.shows[i] || {};
    if (!tell('plan', { kind: route.kind, level: route.level, goal: route.goal, knows: route.knows, named: route.named, hello: route.hello })) return;
    if (w.how) facts = { state: 'told', words: w.how };
    else if (!facts && route.named && ['physical', 'creative', 'music'].includes(route.kind) && !source && !pics.length) facts = { state: 'offline' };
    if (!tell('stage', { now: 'write' })) return;
    async function check(all, i) {
      let step = all[i], why = '';
      try {
        for (let n = 0; n < 2; n++) {
          let known = problem(step, route.kind, style) || stranger(step, facts) || (!why && repeated(step, all.slice(0, i))) || '';
          if (!known && !why) known = await mistakes(findPrompt(route, facts, [...all.slice(0, i), step], i));
          if (!known) break;
          const d = await lookAgain(checkPrompt(route, facts, [...all.slice(0, i), step], i, known));
          if (!d.wrong) break;
          step = setBoard(cleanStep(d.new, style, shown(i)), facts); why ||= words(d.why, 200);
        }
        if (why && !problem(step, route.kind, style)) return { i, step, why };
      } catch (e) { console.info('a step was not checked', String(e?.message || e).slice(0, 200)); }
    }
    const steps = []; let whole = {}, tongue = null;
    // Asks for steps and calls added() for each one when it is complete. Gives false when nobody listens any more.
    async function write(think, most, had, next) {
      const prompt = lessonPrompt(w, route, facts, source, pics.length > 0, had, next, most), content = pics.length ? [{ type: 'text', text: prompt }, ...pics] : prompt, got = partsReader(), e = active();
      if (!ready(e)) throw new Oops('I need an AI key first. Open Settings and paste it in.');
      for await (const piece of chatLive(e, (Array.isArray(content) && e.vision) || e.model, system(content), think ? 9000 : 6000, think ? 50 : 60, think)) {
        for (const raw of got.feed(piece)) {
          let s; try { s = setBoard(cleanStep(raw, style, shown(steps.length)), facts); } catch { continue; }
          if (steps.length >= most) continue;
          if (!steps.length) { tongue = cleanTongue(got.tongue()); if (!tell('title', { title: cut(String(got.title() || w.topic || route.goal), 80), kind: route.kind, level: route.level, count: total, ...(style && { style }), ...(tongue && { tongue }), seconds: secs() })) return false; }
          steps.push(s); if (!tell('step', { i: steps.length - 1, step: s })) return false;
          checks.push(check([...steps], steps.length - 1));
        }
      }
      try { Object.assign(whole, parse(got.text)); } catch { /* the steps are there */ }
      return true;
    }
    for (let attempt = 0; attempt < 3 && !steps.length; attempt++) if (!await write(false, 1)) return;  // step 1, fast
    if (!steps.length) throw new Oops('That lesson came out weird. Try again, or say the topic another way.');
    let next = (Array.isArray(whole.plan) ? whole.plan : []).filter(p => typeof p === 'string' && p.trim()).map(p => cut(p.trim(), 300)).slice(0, total - 1);
    if (route.shows.length) next = readyPlan(route);
    else if (!w.practice && !source && !pics.length && (!style || L.STYLES[style].plan)) {  // a better plan by the model that checks. With their own material the plan is the material
      try { const better = planned(await ask(planPrompt(route, facts, w.notes, steps[0]), THINK, 35, 9000, 'checker'), total - 1); if (better.length) next = better; } catch (e) { console.info('no plan was made', String(e?.message || e).slice(0, 200)); }
    }
    for (let failed = 0; steps.length < total && failed < 3;) {  // the others, a few at a time, with time to think, unless every stage is known. What is still missing is asked for again without it
      const upto = Math.min(total, steps.length + 3);
      try { if (!await write(failed || route.shows.length ? false : THINK, upto, [...steps], next)) return; } catch (e) { if (failed && steps.length === 1) throw e; }
      if (steps.length < upto) failed++;
    }
    const can = (Array.isArray(whole.can) ? whole.can : []).filter(c => typeof c === 'string' && c.trim()).map(c => cut(c.trim(), 140)).slice(0, 3), also = cleanTongue(whole.tongue);
    tongue = tongue && also ? cleanTongue({ lang: tongue.lang, words: [...tongue.words, ...also.words] }) : tongue || also;
    const rules = (style === 'hands' && Array.isArray(whole.rules) ? whole.rules : []).filter(x => typeof x === 'string' && x.trim()).map(x => cut(x.trim(), 140)).slice(0, 3);
    tell('done', { can: can.length ? can : [cut(route.goal.replace(/^(to )?be able to /i, ''), 140)], ...(rules.length && { rules }), ...(tongue && { tongue }), seconds: secs() });
    await Promise.all(checks.map(c => c.then(f => f && tell('fix', f))));
  }
  // The whole lesson at once.
  async function lesson(b) {
    const out = { steps: [] };
    await live(b, (name, d) => {
      if (name === 'title') Object.assign(out, { title: d.title, kind: d.kind, level: d.level, ...(d.style && { style: d.style }) });
      if (name === 'step') out.steps.push(d.step);
      if (name === 'done') { out.can = d.can; if (d.rules) out.rules = d.rules; if (d.tongue) out.tongue = d.tongue; return false; }
    });
    return out;
  }
  function answer(b) {
    const question = cut(str(b.question), 1500);
    if (!question) throw new Oops('Ask me something first!');
    return askFor(1, () => ask(fill(P.ASK, { ...context(b), question })), say, 'My brain scrambled that answer. Try again.');
  }
  function fix(b) {
    const style = styleOf(b.step), kind = Object.hasOwn(L.KINDS, b.step?.kind ?? '') ? b.step.kind : style && 'knowledge';
    const words = fill(P.FIX, { ...context(b), shape: shapeOf(kind, style) || L.SHAPES[''], q: cut(String(b.step?.check?.q ?? ''), 300), picked: cut(String(b.picked || ''), 160), right: cut(String(b.right || ''), 160), learner: cut(String(b.learner || 'nothing yet'), 1500) });
    return askFor(2, () => ask(words), s => cleanStep(s, style), 'My new idea came out weird.');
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
  const ROUTES = { lesson, ask: answer, fix, mend, teach, look, 'coach/plan': plan, 'coach/look': coachLook,
    provider: saveProvider, 'provider/use': useProvider, 'provider/remove': removeProvider, 'provider/models': models,
    say: only('Alien has its own voice'), draw: only('Alien can draw this for you'), voice: only('You can use your own voice') };
  // What app.js calls in place of the server.
  async function api(path, body) {
    try { return await ROUTES[path](body); }
    catch (e) { if (e instanceof Oops) throw e; console.error(e); throw new Oops('Something broke on my side. Try again.'); }
  }
  const lessonLive = async (body, on) => { try { await live(body, on); } catch (e) { if (e instanceof Oops) throw e; console.error(e); throw new Oops('Something broke on my side. Try again.'); } };
  const status = async () => ({ key: ready(active()), voice: { note: 'On this web page Alien talks with the voice of your browser. Alien’s own voice, and a voice of your own, are in the app on your computer.' } });
  return { api, live: lessonLive, status, cleanRoute, projectOf, settle, countWords, readyPlan, setBoard, stranger, openingOf, problem, repeated, findPrompt, found, planPrompt, planned, board, partsReader, state: async () => state(), parse, pictures, hide, baseOf, variants, chat, text, number, options, devices, usable, cleanPlan, cleanMoves, cleanTongue, cleanStep, cleanLesson };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { makePages };
else window.Pages = makePages(window.PROMPTS, window);
