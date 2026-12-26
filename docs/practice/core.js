// The ready-made practice tools of a lesson step. PRACTICE.md is the contract. The AI only fills in data, our own code draws it.
(function (root) {
  // ---------- what every tool uses ----------
  const kit = {
    // Clean data: words, whole numbers and lists, or an Error that says what is wrong.
    text(v, name, most = 200, need = true) {
      const t = typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim() : '';
      if (!t && need) throw new Error(`${name} is missing`);
      return t.slice(0, most);
    },
    number(v, name, lo, hi, spare) {
      const n = typeof v === 'string' && v.trim() ? Number(v) : v;
      if (typeof n === 'number' && n >= lo && n <= hi) return n;
      if (spare !== undefined) return spare;
      throw new Error(`${name} must be a number from ${lo} to ${hi}`);
    },
    list(v, name, lo, hi) {
      if (!Array.isArray(v) || v.length < lo) throw new Error(`${name} needs at least ${lo}`);
      return v.slice(0, hi);
    },
    // An element: el('button', { class: 'btn', onclick: fn }, 'Words', child). Words only ever go in as text.
    el(tag, props, ...kids) {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(props || {})) {
        if (v === undefined || v === null || v === false) continue;
        if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
      }
      e.append(...kids.filter(x => x !== null && x !== undefined && x !== false));
      return e;
    },
    button: (words, onclick, cls = 'chip') => kit.el('button', { type: 'button', class: cls, onclick }, words),
    // The line that says what just happened. tone: 'good', 'bad' or ''.
    line() {
      const e = kit.el('p', { class: 'pt-say', role: 'status' });
      return Object.assign(e, { tell(words, tone = '') { e.className = `pt-say ${tone}`; e.textContent = words; } });
    },
    // Everything that has to end with the tool.
    life() {
      const ends = new Set(), l = {
        dead: false,
        add(fn) { if (l.dead) fn(); else ends.add(fn); return () => { if (ends.delete(fn)) fn(); }; },
        later(fn, ms) { const t = setTimeout(() => { ends.delete(end); if (!l.dead) fn(); }, ms), end = () => clearTimeout(t); return l.add(end); },
        every(fn, ms) { const t = setInterval(() => { if (!l.dead) fn(); }, ms); return l.add(() => clearInterval(t)); },
        stop() { if (l.dead) return; l.dead = true; for (const fn of [...ends]) { try { fn(); } catch { /* it is going away */ } } ends.clear(); },
      };
      return l;
    },
    // A chip that opens a microphone or instrument, and closes it on the second press. hear(devices, off) starts listening and gives what ends it.
    device(ctx, life, kind, names, tell, hear) {
      if (!ctx.devices) return null;
      let off = null;
      const b = kit.button(names[0], async () => {
        if (off) return off();
        b.disabled = true;
        try {
          const c = await ctx.devices.connect(kind);
          if (c) {
            const quiet = hear(ctx.devices);
            off = life.add(() => { quiet?.(); c.stop(); off = null; b.textContent = names[0]; b.setAttribute('aria-pressed', 'false'); });
            b.textContent = names[1]; b.setAttribute('aria-pressed', 'true');
          }
        } catch (e) { tell(e?.message || 'That did not open.', 'bad'); }
        b.disabled = false;
      });
      return b;
    },
  };

  // ---------- the registry ----------
  const tools = () => root.PracticeTools || {};
  const has = type => typeof type === 'string' && Object.hasOwn(tools(), type);
  // The tidy data of a tool that really works, or null: then the step is still good without it, and failed(why) hears what was wrong.
  async function ready(spec, failed) {
    if (!spec || !has(spec.type)) return null;
    try {
      const tool = tools()[spec.type], tidy = { ...tool.clean(spec), type: spec.type };
      if (tool.check) await Promise.race([tool.check(tidy), new Promise((_, no) => setTimeout(() => no(new Error('the check took too long')), 8000))]);
      return tidy;
    } catch (e) { root.console?.info?.('practice tool left out:', spec.type, String(e?.message || e).slice(0, 200)); failed?.(String(e?.message || e).slice(0, 500)); return null; }
  }
  function mount(box, spec, ctx) {
    let part = null, done = false;
    const safe = { ...ctx, done: words => { if (!done) { done = true; ctx.done?.(words); } } };
    box.classList?.add('pt');
    try { part = tools()[spec.type].mount(box, spec, safe); } catch (e) { box.textContent = 'This practice tool broke. The lesson works without it.'; root.console?.error?.(e); }
    return { stop() { try { part?.stop?.(); } catch { /* it is going away */ } part = null; } };
  }
  const api = { has, ready, mount, kit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Practice = api;
})(this);
