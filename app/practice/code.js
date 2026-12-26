// The `code` practice tool: a small editor that really runs JavaScript and Python (MicroPython) and tests the answer.
// Code from the learner and from the AI runs only in a worker inside the sandboxed frame runner.html, never in this page.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, el, button } = kit;
  const LIMIT = 4000, SHOWN = 60;

  const lines = (v, name, need = true) => {
    const t = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/^```\w*\n|\n?```\s*$/g, '').replace(/\s+$/, '') : '';
    if (!t.trim() && need) throw new Error(`${name} is missing`);
    if (t.length > 4000) throw new Error(`${name} is too long`);
    return t;
  };
  function clean(spec) {
    const lang = { js: 'js', javascript: 'js', python: 'python', py: 'python' }[text(spec.lang, 'lang', 20).toLowerCase()];
    if (!lang) throw new Error(`this page can not run ${spec.lang}`);
    return { lang, task: text(spec.task, 'the task', 500), starter: lines(spec.starter, 'starter', false), solution: lines(spec.solution, 'solution'), hint: text(spec.hint, 'hint', 300, false),
      tests: list(spec.tests, 'tests', 1, 6).map(t => ({ call: lines(t?.call, 'a call'), want: lines(typeof t.want === 'string' ? t.want : JSON.stringify(t.want), 'a want') })) };
  }

  // ---------- the text of the worker ----------
  // Runs first, on one line, so line 2 of the worker is line 1 of the learner. It is written as text on purpose: it never runs in the page.
  const START = `(() => {
    const post = self.postMessage.bind(self); let said = 0;
    const show = (v, d = 0) => {
      if (typeof v === 'string') return d ? JSON.stringify(v) : v;
      if (v === null || typeof v !== 'object') return typeof v === 'function' ? '[a function]' : typeof v === 'bigint' ? v + 'n' : String(v);
      if (d > 5) return '...';
      if (v instanceof Error) return v.name + ': ' + v.message;
      if (Array.isArray(v)) return '[' + v.slice(0, 60).map(x => show(x, d + 1)).join(', ') + ']';
      if (v instanceof Set) return 'Set {' + [...v].map(x => show(x, d + 1)).join(', ') + '}';
      if (v instanceof Map) return 'Map {' + [...v].map(([k, x]) => show(k, d + 1) + ' => ' + show(x, d + 1)).join(', ') + '}';
      return '{' + Object.keys(v).slice(0, 60).map(k => k + ': ' + show(v[k], d + 1)).join(', ') + '}';
    };
    const same = (a, b, d = 0) => {
      if (Object.is(a, b) || a === b) return true;
      if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || d > 20 || Array.isArray(a) !== Array.isArray(b)) return false;
      if (a instanceof Set || a instanceof Map) return a.constructor === b.constructor && same([...a], [...b], d + 1);
      if (a instanceof Date) return b instanceof Date && +a === +b;
      const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => Object.hasOwn(b, x) && same(a[x], b[x], d + 1));
    };
    const out = (...a) => { if (++said <= 200) post({ out: a.map(x => show(x)).join(' ').slice(0, 1000) }); };
    self.console = { log: out, info: out, warn: out, error: out, debug: out, table: out };
    let queue = Promise.resolve();
    self.__test = (i, call, want) => { queue = queue.then(async () => {
      try { const got = await call(), w = await want(); post({ test: i, ok: same(got, w), got: show(got, 1).slice(0, 400), want: show(w, 1).slice(0, 400) }); }
      catch (e) { post({ test: i, ok: false, error: show(e).slice(0, 400) }); }
    }); };
    self.__end = () => { queue.then(() => post({ end: true })); };
  })();`.replace(/\n\s*/g, ' ');
  const js = (code, tests) => `${START}\n${code}\n;${tests.map((t, i) => `__test(${i}, () => (${t.call}\n), () => (${t.want}\n));`).join('\n')}\n__end();`;

  // Python: MicroPython asks for its engine with fetch, and gets the bytes the page sent. The few library names lessons like are added here.
  const EXTRA = `
import sys
class _F: pass
def _wraps(f): return lambda g: g
def _reduce(f, xs, *a):
    it = iter(xs)
    v = a[0] if a else next(it)
    for x in it: v = f(v, x)
    return v
def _partial(f, *a, **k):
    return lambda *b, **m: f(*a, *b, **dict(k, **m))
_F.wraps, _F.reduce, _F.partial = staticmethod(_wraps), staticmethod(_reduce), staticmethod(_partial)
sys.modules['functools'] = _F
class _T: pass
class _Any:
    def __getitem__(self, k): return self
for _n in ('List', 'Dict', 'Tuple', 'Set', 'Optional', 'Any', 'Callable', 'Union', 'Iterable'): setattr(_T, _n, _Any())
sys.modules['typing'] = _T
import collections as _c
class _DD(dict):
    def __init__(self, make=None, *a):
        super().__init__(*a)
        self.default_factory = make
    def __getitem__(self, k):
        if k not in self:
            if self.default_factory is None: raise KeyError(k)
            self[k] = self.default_factory()
        return super().__getitem__(k)
class _Count(dict):
    def __init__(self, xs=()):
        super().__init__()
        self.update(xs)
    def update(self, xs):
        for x in xs: self[x] = self[x] + (xs[x] if isinstance(xs, dict) else 1)
    def __getitem__(self, k): return super().__getitem__(k) if k in self else 0
    def most_common(self, n=None): return sorted(self.items(), key=lambda p: -p[1])[:n]
class _C: pass
_C.namedtuple, _C.OrderedDict, _C.deque, _C.defaultdict, _C.Counter = _c.namedtuple, _c.OrderedDict, _c.deque, _DD, _Count
sys.modules['collections'] = _C
class _I: pass
def _chain(*xs):
    for x in xs: yield from x
def _count(n=0, step=1):
    while True:
        yield n
        n += step
def _islice(xs, *a):
    a = (0, a[0]) if len(a) == 1 else a
    step = a[2] if len(a) > 2 else 1
    for i, x in enumerate(xs):
        if a[1] is not None and i >= a[1]: return
        if i >= a[0] and (i - a[0]) % step == 0: yield x
def _product(a, b):
    b = list(b)
    for x in a:
        for y in b: yield (x, y)
def _combinations(xs, n):
    xs = list(xs)
    if n == 0: yield ()
    for i in range(len(xs)):
        if n:
            for rest in _combinations(xs[i + 1:], n - 1): yield (xs[i],) + rest
_I.chain, _I.count, _I.islice, _I.product, _I.combinations = staticmethod(_chain), staticmethod(_count), staticmethod(_islice), staticmethod(_product), staticmethod(_combinations)
sys.modules['itertools'] = _I
del _n
`;
  const CHECK = t => `__a = (${t.call}\n)\n__w = (${t.want}\n)\n__ok = bool(__a == __w) or (isinstance(__a, float) and isinstance(__w, (int, float)) and abs(__a - __w) < 1e-9 * max(1, abs(__w)))\n__got, __want = repr(__a)[:400], repr(__w)[:400]`;
  const python = `const post = self.postMessage.bind(self);
    self.onmessage = async e => {
      const { lib, wasm, extra, code, checks } = e.data; let said = 0;
      const why = x => { const all = String(x?.message ?? x).trim().split('\\n'), at = [...String(x?.message ?? x).matchAll(/line (\\d+)/g)].at(-1); return { error: all.at(-1).slice(0, 400), line: at ? Number(at[1]) : 0 }; };
      try {
        self.fetch = async () => new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } });
        const { loadMicroPython } = await import(URL.createObjectURL(new Blob([lib], { type: 'text/javascript' })));
        const line = s => { if (++said <= 200) post({ out: String(s).slice(0, 1000) }); };
        const py = await loadMicroPython({ url: 'https://engine.invalid/micropython.wasm', stdout: line, stderr: line, heapsize: 8 * 1048576, pystack: 16384 });
        delete self.fetch; py.runPython(extra);
        try { py.runPython(code); } catch (x) { post(why(x)); post({ end: true }); return; }
        checks.forEach((c, i) => {
          try { py.runPython(c); post({ test: i, ok: !!py.globals.get('__ok'), got: py.globals.get('__got'), want: py.globals.get('__want') }); }
          catch (x) { post({ test: i, ok: false, error: why(x).error }); }
        });
      } catch (x) { post({ error: 'Python did not start: ' + String(x?.message ?? x).slice(0, 200), line: 0 }); }
      post({ end: true });
    };`;

  // ---------- the frame ----------
  let engine = null;
  const files = () => engine ??= Promise.all([fetch('practice/python/micropython.mjs').then(r => r.text()), fetch('practice/python/micropython.wasm').then(r => r.arrayBuffer())]).catch(() => { engine = null; throw new Error('I could not load Python. Check your internet and run it again.'); });
  let frame = null, up = null, last = 0; const waits = new Map();
  function open() {
    if (frame?.isConnected) return up;
    frame = el('iframe', { sandbox: 'allow-scripts', title: 'Code runner', hidden: true, 'aria-hidden': 'true', tabindex: -1 });
    up = new Promise((ok, no) => { waits.set('ready', ok); setTimeout(() => no(new Error('The code runner did not open. Reload the page.')), 6000); });
    up.catch(() => { frame?.remove(); frame = null; });
    frame.src = 'practice/runner.html'; document.body.append(frame); return up;
  }
  if (!isNode) root.addEventListener('message', e => { if (!frame || e.source !== frame.contentWindow || !e.data) return; if (e.data.ready) waits.get('ready')?.(); else waits.get(e.data.id)?.(e.data); });
  // Runs the code, then the tests: { out: [lines], tests: [{ ok, got, want, error }], error, line, slow }.
  async function run(lang, code, tests) {
    await open(); const id = ++last, r = { out: [], tests: [], error: '', line: 0, slow: false }; let source, data;
    if (lang === 'js') source = js(code, tests);
    else { const [lib, wasm] = await files(); source = python; data = { lib, wasm, extra: EXTRA, code, checks: tests.map(CHECK) }; }
    await new Promise(ok => {
      const clock = setTimeout(() => { r.slow = true; ok(); }, LIMIT + 3000);
      waits.set(id, m => {
        if (m.out !== undefined) r.out.push(m.out); else if (m.test !== undefined) r.tests[m.test] = m;
        if (m.error && m.test === undefined) { r.error = m.error; r.line = lang === 'js' && m.line ? m.line - 1 : m.line || 0; }
        if (m.slow) r.slow = true; if (m.end) { clearTimeout(clock); ok(); }
      });
      frame.contentWindow.postMessage({ id, source, data, limit: LIMIT }, '*');
    });
    waits.delete(id); return r;
  }
  const passed = (r, tests) => !r.error && !r.slow && tests.every((_, i) => r.tests[i]?.ok);
  // The answer has to pass every test, and the start must not pass them all. Else the step has no working tool.
  async function check(s) {
    const good = await run(s.lang, s.solution, s.tests);
    if (!passed(good, s.tests)) { const i = s.tests.findIndex((_, k) => !good.tests[k]?.ok), t = good.tests[i]; throw new Error(good.error || (good.slow ? 'the solution never stops' : `the solution fails ${s.tests[i].call}: ${t?.error || `it gives ${t?.got}, the test wants ${t?.want}`}`)); }
    if (passed(await run(s.lang, s.starter, s.tests), s.tests)) throw new Error('the starter code already passes every test');
  }

  // What an error means, in everyday words. The real message is always shown too.
  function plain(error, line, code) {
    const n = code.split('\n').length, m = /(?:ReferenceError: )?(?:name '(\w+)' isn't defined|(\w+) is not defined)/.exec(error);
    if (m) return `The name “${m[1] || m[2]}” does not exist yet. Is it spelled the same everywhere?`;
    if (/IndentationError|unexpected indent|unindent/i.test(error)) return 'The spaces at the start of a line do not match the lines around it.';
    if (/Unexpected end of input|missing \)|Unexpected token '?\}|Invalid or unexpected token/i.test(error) || (/SyntaxError/.test(error) && line > n)) return 'Something is not closed: look for a missing bracket or quote.';
    if (/SyntaxError/.test(error)) return 'The computer can’t read this line. Look for a missing or extra sign.';
    if (/before initialization/.test(error)) return 'It is used before the line that makes it.';
    if (/is not a function|isn't callable/.test(error)) return 'Something is called with ( ) that is not a function.';
    if (/undefined \(reading|null \(reading|NoneType/.test(error)) return 'Something is empty here. Did a function forget to return its result?';
    return '';
  }

  function mount(box, s, ctx) {
    const life = kit.life(), say = kit.line(), out = el('pre', { class: 'pt-out', hidden: true, tabindex: 0, 'aria-label': 'What the code printed' }), results = el('ul', { class: 'pt-tests' }), gutter = el('pre', { class: 'pt-gutter', 'aria-hidden': 'true' });
    const code = el('textarea', { class: 'pt-code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off', 'aria-label': `Your ${s.lang === 'js' ? 'JavaScript' : 'Python'} code. Tab makes spaces, press Escape and then Tab to leave.` }), tab = s.lang === 'js' ? '  ' : '    ';
    let tries = 0, busy = false, free = false, bad = 0; code.value = s.starter;
    const size = () => { const n = code.value.split('\n').length; code.rows = Math.max(5, Math.min(18, n + 1)); gutter.replaceChildren(...Array.from({ length: n }, (_, i) => el('span', { class: i + 1 === bad ? 'bad' : '' }, `${i + 1}\n`))); gutter.scrollTop = code.scrollTop; };
    const put = words => { if (!document.execCommand?.('insertText', false, words)) { code.setRangeText(words, code.selectionStart, code.selectionEnd, 'end'); } size(); };
    code.addEventListener('input', () => { bad = 0; size(); }); code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });
    code.addEventListener('keydown', e => {
      if (e.key === 'Escape') { free = true; return; }
      if (e.key === 'Tab' && !free && !e.shiftKey) { e.preventDefault(); put(tab); }
      if (e.key === 'Enter') { e.preventDefault(); if (e.ctrlKey || e.metaKey) return go(); const row = code.value.slice(0, code.selectionStart).split('\n').at(-1); put(`\n${/^\s*/.exec(row)[0]}${/[:{(\[]\s*$/.test(row) ? tab : ''}`); }
      free = false;
    });
    const list_ = r => results.replaceChildren(...s.tests.map((t, i) => {
      const x = r?.tests[i], words = !x ? `${t.call} should give ${t.want}` : x.ok ? `${t.call} gives ${x.got}` : x.error ? `${t.call} breaks: ${x.error}` : `${t.call} gives ${x.got}, it should give ${x.want}`;
      return el('li', { class: x ? x.ok ? 'good' : 'bad' : '' }, el('b', null, x ? x.ok ? 'Yes ' : 'No ' : `Test ${i + 1} `), el('code', null, words));
    }));
    async function go() {
      if (busy) return; busy = play.disabled = true; say.tell(s.lang === 'python' ? 'Running Python...' : 'Running...');
      let r; try { r = await run(s.lang, code.value, s.tests); } catch (e) { r = { out: [], tests: [], error: e.message, line: 0 }; }
      busy = play.disabled = false; if (life.dead) return; tries++; bad = r.line; size();
      out.hidden = !r.out.length; out.textContent = r.out.slice(0, SHOWN).join('\n') + (r.out.length > SHOWN ? `\n(and ${r.out.length - SHOWN} more lines)` : ''); list_(r);
      if (r.slow) say.tell('It never stopped, so I ended it after 4 seconds. Look at your loop: does it ever finish?', 'bad');
      else if (r.error) { const why = plain(r.error, r.line, code.value), n = code.value.split('\n').length; say.tell(`${r.line && r.line <= n ? `Line ${r.line}: ` : ''}${why ? why + ' ' : ''}(${r.error})`, 'bad'); }
      else if (passed(r, s.tests)) { say.tell('Every test is green! It works.', 'good'); ctx.done('Every test is green!'); }
      else say.tell(`${r.tests.filter(t => t?.ok).length} of ${s.tests.length} tests are green. Look at the first red one.`, 'bad');
      if (tries > 2) answer.hidden = false;
    }
    const play = button('Run my code', go, 'btn go'), answer = button('Show one answer', () => { code.value = s.solution; bad = 0; size(); say.tell('This is one way. Read it, run it, then press “Start again” and write it yourself.'); }); answer.hidden = true;
    box.append(el('p', { class: 'pt-big' }, s.task), el('div', { class: 'pt-editor' }, gutter, code), el('div', { class: 'row' }, play, s.hint && button('Hint', () => say.tell(s.hint)), button('Start again', () => { code.value = s.starter; bad = 0; size(); list_(); out.hidden = true; say.tell(''); }), answer), say, out, results);
    size(); list_(); return { stop: life.stop };
  }

  const tool = { clean, check, mount, run, plain };
  if (isNode) module.exports = tool; else (root.PracticeTools ??= {}).code = tool;
})(this);
