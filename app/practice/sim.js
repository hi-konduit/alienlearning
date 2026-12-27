// The `sandbox` and `piston` practice tools: move a slider, see what follows, reach the goals.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, number, list, el, button } = kit;

  // ---------- formulas ----------
  // A formula of the AI is only ever read here, never run as code: numbers, names, + - * / ^ ( ) and a few functions.
  const FN = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor };
  const near = (a, b) => Math.abs(a - b) <= .01 * Math.max(Math.abs(a), Math.abs(b), 1e-9);
  const SAYS = { '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '=': near };
  // Gives f(values). names: what may be used. With compare it must be a condition such as "P > 2 and T < 400".
  function formula(words, names, compare = false) {
    const src = text(words, 'a formula', 200).replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/\*\*/g, '^').replace(/&&/g, ' and ').replace(/==+/g, '='), toks = [];
    const wrong = why => { throw new Error(`the formula “${src}” does not work: ${why}`); };
    for (let rest = src.trim(); rest;) {
      const m = /^(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-z_]\w*|>=|<=|[-+*/^(),<>=])\s*/i.exec(rest); if (!m) wrong(`“${rest[0]}” is not allowed`);
      toks.push(m[1]); rest = rest.slice(m[0].length);
    }
    let at = 0; const peek = () => toks[at], eat = t => (peek() === t ? (at++, true) : false), need = t => { if (!eat(t)) wrong(`“${t}” is missing`); };
    function sum() { let a = product(); for (;;) { if (eat('+')) { const x = a, y = product(); a = v => x(v) + y(v); } else if (eat('-')) { const x = a, y = product(); a = v => x(v) - y(v); } else return a; } }
    function product() { let a = sign(); for (;;) { if (eat('*')) { const x = a, y = sign(); a = v => x(v) * y(v); } else if (eat('/')) { const x = a, y = sign(); a = v => x(v) / y(v); } else return a; } }
    function sign() { if (eat('-')) { const x = sign(); return v => -x(v); } eat('+'); return power(); }
    function power() { const x = atom(); if (!eat('^')) return x; const y = sign(); return v => x(v) ** y(v); }
    function atom() {
      const t = toks[at++]; if (t === undefined) wrong('it stops too early');
      if (/^[\d.]/.test(t)) { const n = Number(t); return () => n; }
      if (t === '(') { const x = sum(); need(')'); return x; }
      if (peek() === '(' && Object.hasOwn(FN, t.toLowerCase())) { at++; const all = [sum()]; while (eat(',')) all.push(sum()); need(')'); const f = FN[t.toLowerCase()]; return v => f(...all.map(x => x(v))); }
      if (names.includes(t)) return v => v[t];
      if (/^pi$/i.test(t)) return () => Math.PI;
      return wrong(`“${t}” is not one of ${names.join(', ')}`);
    }
    function condition() { const x = sum(), says = SAYS[toks[at++]]; if (!says) wrong('it needs >, < or ='); const y = sum(); return v => says(x(v), y(v)); }
    let out;
    if (compare) { const all = [condition()]; while (/^and$/i.test(peek() || '')) { at++; all.push(condition()); } out = v => all.every(f => f(v)); } else out = sum();
    if (at < toks.length) wrong(`“${toks[at]}” does not fit there`);
    return out;
  }
  const nice = n => (!Number.isFinite(n) ? '–' : Math.abs(n) >= 1e6 || n && Math.abs(n) < .001 ? n.toExponential(2).replace('e+', ' × 10^').replace('e-', ' × 10^-') : String(Number(n.toPrecision(Math.abs(n) >= 1000 ? 4 : 3))));
  // The goals, checked for real: each can be reached, and none is reached already. states: all that the sliders can do, the start first.
  function goalsOf(given, names, states, most = 3) {
    return given.slice(0, most).map(g => {
      const say = text(g?.say, 'the words of a goal', 120), when = text(g?.when, 'the condition of a goal', 200), met = formula(when, names, true);
      if (met(states[0])) throw new Error(`the goal “${when}” is true before the learner does anything`);
      if (!states.some(met)) throw new Error(`the goal “${when}” can not be reached with the sliders`);
      return { say, when };
    });
  }
  // The list of goals on the page. look(values) ticks off the one that is up, and calls done after the last.
  function goalList(goals, names, say, done) {
    const mets = goals.map(g => (typeof g.met === 'function' ? g.met : formula(g.when, names, true))), rows = goals.map(g => el('li', {}, g.say)); let at = 0;
    const show = () => rows.forEach((r, i) => { r.className = i < at ? 'on' : i === at ? 'now' : ''; }); show();
    return { box: goals.length ? el('ol', { class: 'pt-goals', 'aria-label': 'Goals' }, ...rows) : null, get left() { return goals.length - at; },
      look(v) {
        if (at >= goals.length || !mets[at](v)) return;
        at++; show(); say.tell(at < goals.length ? `Yes! Now: ${goals[at].say}` : 'You reached every goal!', 'good'); if (at === goals.length) done(goals.length > 1 ? 'You reached every goal!' : 'You reached the goal!');
      } };
  }
  function slider(name, o, change) {
    const out = el('b', { class: 'pt-num' }), input = el('input', { type: 'range', min: o.min, max: o.max, step: o.step || 'any', 'aria-label': name });
    const tell = () => { out.textContent = o.words(+input.value); input.setAttribute('aria-valuetext', out.textContent); };
    input.value = o.start; input.oninput = () => { tell(); change(+input.value); }; tell();
    return { box: el('label', { class: 'pt-slide' }, el('span', {}, el('span', {}, name), out), input, o.ends && el('span', { class: 'note' }, el('span', {}, o.ends[0]), el('span', {}, o.ends[1]))), input, set(v) { input.value = v; tell(); } };
  }

  // ---------- sliders in, true numbers out ----------
  const ID = /^[A-Za-z]\w{0,11}$/;
  const sandbox = {
    clean(spec) {
      const seen = new Set(), idOf = (v, what) => { const id = text(v, `the id of ${what}`, 12); if (!ID.test(id) || Object.hasOwn(FN, id) || seen.has(id)) throw new Error(`the id “${id}” can not be used`); seen.add(id); return id; };
      const inputs = list(spec.inputs, 'inputs', 1, 3).map(i => {
        const id = idOf(i?.id, 'a slider'), min = number(i.min, `min of ${id}`, -1e9, 1e9), max = number(i.max, `max of ${id}`, -1e9, 1e9); if (min >= max) throw new Error(`the slider ${id} needs min below max`);
        const big = 10 ** Math.floor(Math.log10((max - min) / 40)), step = [1, 2, 5, 10].map(n => n * big).find(s => (max - min) / s <= 100);
        return { id, name: text(i.name, `the name of ${id}`, 40), min, max, step: Number(step.toPrecision(2)), start: number(i.start, 'start', min, max, min), unit: text(i.unit, 'unit', 12, false) };
      });
      const outputs = list(spec.outputs, 'outputs', 1, 3).map(o => {
        const names = [...seen], id = idOf(o?.id, 'a result'), is = text(o.is, `the formula of ${id}`, 200); formula(is, names);
        return { id, name: text(o.name, `the name of ${id}`, 40), is, names, unit: text(o.unit, 'unit', 12, false) };
      });
      const at = v => sandbox.work(outputs, v), first = at(Object.fromEntries(inputs.map(i => [i.id, i.start])));
      const n = [0, 200, 50, 20][inputs.length]; let states = [{}];
      for (const i of inputs) states = states.flatMap(s => Array.from({ length: n + 1 }, (_, k) => ({ ...s, [i.id]: i.min + (i.max - i.min) * k / n })));
      states = states.map(at); for (const o of outputs) if (!Number.isFinite(first[o.id])) throw new Error(`${o.id} is not a number at the start`);
      const ends = outputs.map(o => { const all = states.map(s => s[o.id]).filter(Number.isFinite); return [all.reduce((a, b) => Math.min(a, b), Infinity), all.reduce((a, b) => Math.max(a, b), -Infinity)]; });
      return { inputs, outputs: outputs.map((o, i) => ({ ...o, low: Math.min(0, ends[i][0]), high: ends[i][1] })), goals: goalsOf(list(spec.goals, 'goals', 1, 3), [...seen], [first, ...states]) };
    },
    work(outputs, v) { const all = { ...v }; for (const o of outputs) all[o.id] = formula(o.is, o.names)(all); return all; },
    mount(box, s, ctx) {
      const say = kit.line(), unit = (n, u) => nice(n) + (u ? ` ${u}` : ''), now = Object.fromEntries(s.inputs.map(i => [i.id, i.start])), works = s.outputs.map(o => formula(o.is, o.names));
      const goals = goalList(s.goals, [...s.inputs, ...s.outputs].map(x => x.id), say, ctx.done);
      const outs = s.outputs.map(o => { const n = el('b', { class: 'pt-big' }), bar = el('i'); return { o, n, bar, box: el('div', { class: 'pt-tile' }, el('span', {}, o.name), n, el('div', { class: 'pt-fill' }, bar)) }; });
      function draw(moved) {
        const v = { ...now }; s.outputs.forEach((o, i) => { v[o.id] = works[i](v); });
        for (const { o, n, bar } of outs) { n.textContent = unit(v[o.id], o.unit); bar.style.width = `${Math.max(0, Math.min(100, 100 * (v[o.id] - o.low) / (o.high - o.low || 1))) || 0}%`; }
        if (moved) goals.look(v);
      }
      box.append(goals.box, el('div', { class: 'pt-outs' }, ...outs.map(o => o.box)), el('div', { class: 'pt-card' }, ...s.inputs.map(i => slider(i.name, { ...i, words: n => unit(n, i.unit) }, n => { now[i.id] = n; draw(true); }).box)), say); draw();
      return { stop() {} };
    },
  };

  // ---------- a gas under a lid ----------
  // An ideal gas with one kind of atom: P V = T / 300 (bar, litres, kelvin). With "heat" held, nothing gets in or out while the lid moves: T V^(2/3) stays the same.
  const GAS = { T: [150, 900], V: [.4, 3] };
  const gas = (hold, x) => (hold === 'volume' ? { T: x, V: 1, P: x / 300 } : hold === 'pressure' ? { T: x, V: x / 300, P: 1 } : hold === 'temperature' ? { T: 300, V: x, P: 1 / x } : { T: 300 * x ** (-2 / 3), V: x, P: x ** (-5 / 3) });
  const HOLD = { volume: ['Heat it or cool it', ['colder', 'hotter'], 'T'], pressure: ['Heat it or cool it', ['colder', 'hotter'], 'T'], temperature: ['Move the lid slowly', ['push in', 'pull out'], 'V'], heat: ['Move the lid fast', ['push in', 'pull out'], 'V'] };
  const STAYS = { volume: 'V', pressure: 'P', temperature: 'T' };
  const TOUCH = [{ say: 'Let them touch until both are the same', met: v => v.touch && Math.abs(v.A - v.B) < 5 }, { say: 'Now make heat flow from right to left', met: v => v.touch && v.B - v.A > 5 }];
  const celsius = k => `${Math.round(k)} K (${Math.round(k - 273.15)} °C)`.replace('(-', '(−');
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const COLD = [47, 155, 255], WARM = [255, 194, 26], HOT = [255, 77, 90];
  const heatColour = t => { const u = Math.max(0, Math.min(1, t)); return `rgb(${(u < .5 ? mix(COLD, WARM, u * 2) : mix(WARM, HOT, u * 2 - 1)).join()})`; };
  const warmth = T => (T - 150) / 600;

  const piston = {
    clean(spec) {
      if (spec.scene === 'contact') return { scene: 'contact', flip: spec.flip !== false, hot: number(spec.hot, 'hot', 150, 900, 750), cold: number(spec.cold, 'cold', 150, 900, 200) };
      const hold = Object.hasOwn(HOLD, spec.hold ?? '') ? spec.hold : null; if (!hold) throw new Error('hold must be volume, pressure, temperature or heat');
      const [lo, hi] = GAS[HOLD[hold][2]], start = HOLD[hold][2] === 'T' ? 300 : 1, states = [start, ...Array.from({ length: 301 }, (_, i) => lo + (hi - lo) * i / 300)].map(x => gas(hold, x));
      return { scene: 'piston', hold, goals: goalsOf(spec.goals === undefined ? [] : list(spec.goals, 'goals', 0, 3), ['T', 'V', 'P'], states) };
    },
    gas,
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), calm = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches, two = s.scene === 'contact';
      const canvas = el('canvas', { class: 'pt-gas', role: 'img', 'aria-label': two ? 'Two gases, one hot and one cold, side by side' : 'Gas particles in a cylinder with a lid' }), g = canvas.getContext('2d');
      const atoms = n => Array.from({ length: n }, () => { const a = Math.random() * 6.283, v = .55 + .9 * Math.random(); return { x: Math.random(), y: Math.random(), a: Math.cos(a) * v, b: Math.sin(a) * v, v }; });
      // The height is fixed when it opens, so on a low screen the slider below it is still in sight.
      let W = 0, last = 0; const H = two ? 320 : Math.round(Math.max(250, Math.min(320, (root.innerHeight || 900) * .29))); canvas.style.height = `${H}px`;
      // Dots of one gas in a box on the canvas. Faster and warmer in colour when T is higher.
      function dots(all, T, x, y, w, h, dt) {
        const r = 6, speed = 190 * Math.sqrt(T / 300);
        for (const d of all) {
          if (!calm) {
            d.x += d.a * speed * dt / Math.max(1, w - 2 * r); d.y += d.b * speed * dt / Math.max(1, h - 2 * r);
            if (d.x < 0 || d.x > 1) { d.a = Math.abs(d.a) * (d.x < 0 ? 1 : -1); d.x = Math.max(0, Math.min(1, d.x)); }
            if (d.y < 0 || d.y > 1) { d.b = Math.abs(d.b) * (d.y < 0 ? 1 : -1); d.y = Math.max(0, Math.min(1, d.y)); }
          }
          const px = x + r + d.x * (w - 2 * r), py = y + r + d.y * (h - 2 * r), c = heatColour(warmth(T * (.55 + .45 * d.v * d.v)));
          g.strokeStyle = c; g.lineWidth = 4; g.globalAlpha = .4; g.beginPath(); g.moveTo(px, py); g.lineTo(px - d.a * speed * .05, py - d.b * speed * .05); g.stroke(); g.globalAlpha = 1;
          g.fillStyle = c; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
        }
      }
      const wall = (x, y, w, h, colour = '#f4ecf1') => { g.fillStyle = colour; g.beginPath(); g.roundRect(x, y, w, h, 5); g.fill(); };
      const words = (t, x, y, size = 17, colour = '#fff', align = 'center') => { g.font = `700 ${size}px Rubik, system-ui, sans-serif`; g.textAlign = align; g.fillStyle = colour; g.fillText(t, x, y); };
      let frame, parts;

      if (!two) {
        const [name, ends, key] = HOLD[s.hold], [lo, hi] = GAS[key], gasNow = atoms(46), goals = goalList(s.goals, ['T', 'V', 'P'], say, ctx.done);
        let x = key === 'T' ? 300 : 1, now = gas(s.hold, x);
        const tiles = { T: ['Temperature', v => celsius(v.T)], V: ['Volume', v => `${v.V.toFixed(2)} L`], P: ['Pressure', v => `${v.P.toFixed(2)} bar`] };
        const nums = Object.entries(tiles).map(([k, [label, show]]) => { const n = el('b', { class: 'pt-num' }); return { k, n, show, box: el('div', { class: `pt-tile${STAYS[s.hold] === k ? ' still' : ''}` }, el('span', {}, label), n, STAYS[s.hold] === k && el('small', {}, 'stays the same')) }; });
        const change = v => { x = v; now = gas(s.hold, x); nums.forEach(t => { t.n.textContent = t.show(now); }); };
        const slide = slider(name, { min: lo, max: hi, start: x, ends, words: () => '' }, v => { change(v); goals.look(now); });
        const high = s.hold === 'volume' ? H - 130 : (H - 80) / 3, lidAt = V => H - 56 - V * high; change(x);
        frame = dt => {
          const w = Math.min(W - 90, 330), left = (W - w) / 2 - 14, floor = H - 56, top = lidAt(now.V), closed = s.hold === 'heat';
          dots(gasNow, now.T, left, top, w, floor - top, dt);
          const side = closed ? '#ffc21a' : '#f4ecf1', thick = closed ? 16 : 10;
          wall(left - thick, 24, thick, floor - 24 + thick, side); wall(left + w, 24, thick, floor - 24 + thick, side); wall(left - thick, floor, w + 2 * thick, thick, side);
          wall(left + 2, top - 16, w - 4, 16, '#ff6b9d'); wall(left + w / 2 - 7, Math.min(top - 16, 12), 14, Math.max(0, top - 28), '#ff6b9d');
          if (s.hold === 'volume') { wall(left - 14, top - 24, 40, 10, '#cfc4cd'); wall(left + w - 26, top - 24, 40, 10, '#cfc4cd'); }
          if (key === 'T' && Math.abs(now.T - 300) > 12) { const hot = now.T > 300, n = 3, size = Math.min(34, 16 + Math.abs(now.T - 300) / 14); for (let i = 0; i < n; i++) { g.font = `${size}px sans-serif`; g.textAlign = 'center'; g.fillText(hot ? '🔥' : '🧊', left + w * (i + 1) / (n + 1), H - 8); } }
          const tx = left + w + 42, full = floor - 40; wall(tx - 7, 30, 14, full, '#453c46'); const part = Math.max(.03, Math.min(1, (now.T - 100) / 850)); wall(tx - 7, 30 + full * (1 - part), 14, full * part, heatColour(warmth(now.T))); g.beginPath(); g.arc(tx, floor, 14, 0, 7); g.fill();
        };
        if (key === 'V') {   // the lid itself can be dragged too
          canvas.classList.add('grab'); let held = false; const move = e => { const y = (e.clientY - canvas.getBoundingClientRect().top); const v = Math.max(lo, Math.min(hi, (H - 56 - y - 8) / high)); slide.set(v); change(v); goals.look(now); };
          canvas.addEventListener('pointerdown', e => { held = true; canvas.setPointerCapture?.(e.pointerId); move(e); }); canvas.addEventListener('pointermove', e => { if (held) move(e); }); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { held = false; });
        }
        parts = [goals.box, canvas, el('div', { class: 'pt-card' }, slide.box), el('div', { class: 'pt-outs' }, ...nums.map(n => n.box))];
      } else {
        const goals = goalList(TOUCH.slice(0, s.flip ? 2 : 1), [], say, ctx.done), left = atoms(26), right = atoms(26); let A = s.hot, B = s.cold, touch = false, gap = 1, flow = 0, told = '';
        const set = (name, start, put) => slider(name, { min: 150, max: 900, start, words: celsius }, v => { put(v); apart(); });
        const a = set('Left', A, v => { A = v; }), b = set('Right', B, v => { B = v; });
        const go = button('Let them touch', () => { touch = !touch; tell(); }, 'btn go');
        function tell() { go.textContent = touch ? 'Pull them apart' : 'Let them touch'; }
        function apart() { touch = false; told = ''; say.tell(''); tell(); }
        frame = dt => {
          gap = calm ? +!touch : Math.max(0, Math.min(1, gap + (touch ? -dt : dt) * 3));
          if (touch && gap === 0) { const q = (A - B) * Math.min(.5, dt * .28); A -= q; B += q; flow = A - B; a.set(A); b.set(B); goals.look({ A, B, touch }); if (Math.abs(flow) < 5 && told !== 'same') { told = 'same'; if (!goals.left || !s.flip) say.tell('Same temperature. No more heat flows.', 'good'); } } else flow = 0;
          const w = Math.min((W - 90) / 2, 200), y = 64, h = 190, mid = W / 2, space = gap * 26;
          for (const [all, T, x, label] of [[left, A, mid - w - space - 5, 'Left'], [right, B, mid + space + 5, 'Right']]) { dots(all, T, x, y, w, h, dt); g.strokeStyle = '#f4ecf1'; g.lineWidth = 8; g.strokeRect(x - 4, y - 4, w + 8, h + 8); words(`${label}: ${Math.round(T)} K`, x + w / 2, y + h + 38); }
          if (Math.abs(flow) >= 5) {
            const way = Math.sign(flow), size = 14 + Math.min(22, Math.abs(flow) / 18); g.fillStyle = '#ffc21a'; g.beginPath(); const x0 = mid - way * 62, x1 = mid + way * 62;
            g.moveTo(x0, 34 - size / 3); g.lineTo(x1 - way * size, 34 - size / 3); g.lineTo(x1 - way * size, 34 - size / 1.2); g.lineTo(x1, 34); g.lineTo(x1 - way * size, 34 + size / 1.2); g.lineTo(x1 - way * size, 34 + size / 3); g.lineTo(x0, 34 + size / 3); g.fill(); words('heat', x0 - way * 26, 40, 17, '#ffc21a');
          }
        };
        parts = [goals.box, canvas, el('div', { class: 'row' }, go), el('div', { class: 'pt-card' }, a.box, b.box)];
      }
      box.append(...parts.filter(Boolean), say, el('p', { class: 'note' }, 'Each dot stands for a huge number of particles. Color shows speed: blue is slow, red is fast.'));
      function tick(t) {
        if (life.dead) return;
        const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; const wide = canvas.clientWidth;
        if (wide) { const d = Math.min(2, root.devicePixelRatio || 1); if (W !== wide || canvas.width !== Math.round(wide * d)) { W = wide; canvas.width = Math.round(wide * d); canvas.height = H * d; } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); frame(dt); }
        next = requestAnimationFrame(tick);
      }
      let next = requestAnimationFrame(tick); life.add(() => cancelAnimationFrame(next));
      return { stop: life.stop };
    },
  };

  if (isNode) module.exports = { sandbox, piston, formula }; else Object.assign(root.PracticeTools ??= {}, { sandbox, piston });
})(this);
