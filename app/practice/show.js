// The `diagram` and `flash` practice tools: a moving picture of what causes what, and cards to know by heart.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, el, button } = kit;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, props, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props || {})) if (v !== undefined && v !== false) e.setAttribute(k, v); e.append(...kids.filter(Boolean)); return e; };

  // ---------- things and what runs between them ----------
  // Where each thing sits, on a canvas that is wide or, for a phone, tall.
  function places(layout, n, tall) {
    if (layout === 'chain') return tall ? { w: 400, h: 70 + n * 170, at: Array.from({ length: n }, (_, i) => [200, 85 + i * 170]) } : { w: Math.max(520, n * 210), h: 270, at: Array.from({ length: n }, (_, i) => [Math.max(520, n * 210) * (i + .5) / n, 120]) };
    const w = tall ? 400 : 720, h = tall ? 640 : 500, rx = tall ? 135 : 250, ry = tall ? 240 : 170, ring = layout === 'hub' ? n - 1 : n, cy = h / 2;
    const round = i => { const a = -Math.PI / 2 + i * 2 * Math.PI / ring; return [w / 2 + rx * Math.cos(a), cy + ry * Math.sin(a)]; };
    return { w, h, at: layout === 'hub' ? [[w / 2, cy], ...Array.from({ length: n - 1 }, (_, i) => round(i))] : Array.from({ length: n }, (_, i) => round(i)) };
  }
  const R = 46;
  // Where every line, name and label goes. A label tries many spots near its line and takes the one that covers nothing.
  function lay(s, tall) {
    const p = places(s.layout, s.things.length, tall), index = Object.fromEntries(s.things.map((t, i) => [t.id, i])), hub = s.layout === 'hub';
    const lines = s.flows.map(f => {
      const a = index[f.from], b = index[f.to], [x1, y1] = p.at[a], [x2, y2] = p.at[b], long = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / long, uy = (y2 - y1) / long;
      // Straight between neighbours. Bent when it would run over another thing, or when something also flows back.
      const back = s.flows.some(o => o.from === f.to && o.to === f.from), far = s.layout === 'chain' ? Math.abs(a - b) - 1 : 0;
      const over = hub && a && b && Math.abs((p.at[0][0] - x1) * uy - (p.at[0][1] - y1) * ux) < R + 20;   // two outer things, with the middle one in between
      const bend = far ? (tall ? 95 : 60) + 22 * far : over ? (tall ? 84 : 115) : back ? 34 : s.layout === 'cycle' ? -26 : 0;
      const flip = far && a > b ? -1 : 1, cx = (x1 + x2) / 2 + uy * bend * flip * 1.6, cy = (y1 + y2) / 2 - ux * bend * flip * 1.6;
      const off = (x, y, extra) => { const d = Math.hypot(cx - x, cy - y); return [x + (cx - x) / d * (R + extra), y + (cy - y) / d * (R + extra)]; };
      const [sx, sy] = off(x1, y1, 6), [ex, ey] = off(x2, y2, 16), on = t => [(1 - t) ** 2 * sx + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * sy + 2 * t * (1 - t) * cy + t * t * ey];
      return { d: `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, on, dots: Array.from({ length: 13 }, (_, k) => on(k / 12)) };
    });
    const round = p.at.map(([x, y]) => ({ x, y, w: 2 * R + 6, h: 2 * R + 6 })), taken = [...round];
    const cover = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
    const near = (l, b) => Math.min(...l.dots.map(([x, y]) => Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(y - b.y) - b.h / 2))));
    const price = (b, far, own) => taken.reduce((n, o) => n + (cover(b, o) > 0 ? 400 + cover(b, o) : 0), 0) + lines.reduce((n, l) => n + (l === own ? 5 : 25) * l.dots.filter(([x, y]) => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(y - b.y) < b.h / 2 + 3).length, 0)
      + 20 * (Math.max(0, b.w / 2 + 4 - b.x) + Math.max(0, b.x + b.w / 2 + 4 - p.w) + Math.max(0, b.h / 2 + 2 - b.y) + Math.max(0, b.y + b.h / 2 + 2 - p.h)) + far
      + (own && lines.some(l => l !== own && near(l, b) < near(own, b) + 6) ? 60 : 0);   // it must be clear whose label it is
    const best = (spots, own) => { const [cost, at] = spots.map(([b, far]) => [price(b, far, own), b]).reduce((a, b) => b[0] < a[0] ? b : a); if (own && cost >= 60) return null; taken.push(at); return at; };   // no clear spot: no label, the words come when a part is tapped
    const names = []; s.things.forEach((t, i) => {
      const [x, y] = p.at[i], w = t.label.length * 9.8 + 8, inside = Math.max(w / 2 + 2, Math.min(p.w - w / 2 - 2, x)), up = { x: inside, y: y - R - 19, w, h: 22 }, down = { x: inside, y: y + R + 22, w, h: 22 }; if (hub && !i) return;
      names[i] = s.layout !== 'chain' && y < p.h / 2 - 1 ? up : down; taken.push(names[i]);
    });
    if (hub) { const [x, y] = p.at[0], w = s.things[0].label.length * 9.8 + 8, side = w / 2 + 20; names[0] = best([[0, 1, 0], [0, -1, 1], [1, 1, 4], [-1, 1, 5], [1, -1, 6], [-1, -1, 7]].map(([h, v, far]) => [{ x: x + h * side, y: y + v * (R + 21), w, h: 22 }, far])); }
    const tags = s.flows.map((f, k) => {
      if (!f.label) return null; const w = Math.min(230, f.label.length * 9.8 + 14), spots = [];
      for (const t of [.5, .4, .6, .3, .7, .2, .8]) { const [x, y] = lines[k].on(t); for (const dy of [0, -26, 26, -46, 46, -66, 66, -84, 84]) for (const dx of [0, w / 2 + 12, -w / 2 - 12]) spots.push([{ x: x + dx, y: y + dy, w, h: 26 }, Math.abs(t - .5) * 20 + Math.abs(dy) * .25 + (dx ? 3 : 0)]); }
      return best(spots, lines[k]);
    });
    return { ...p, lines, names, tags, round };
  }
  const diagram = {
    clean(spec) {
      const layout = ['chain', 'cycle', 'hub'].includes(spec.layout) ? spec.layout : 'chain';
      const things = list(spec.things, 'things', 2, 6).map(t => ({ id: text(t?.id, 'the id of a thing', 30), icon: text(t.icon, `the icon of ${t.id}`, 12), label: text(t.label, `the label of ${t.id}`, 28), tell: text(t.tell, `what ${t.id} does`, 160) }));
      const ids = things.map(t => t.id); if (new Set(ids).size < ids.length) throw new Error('two things have the same id');
      for (const t of things) if (/^[\w\s]+$/.test(t.icon)) throw new Error(`the icon of ${t.id} must be an emoji`);
      const flows = list(spec.flows, 'flows', 1, 8).map(f => ({ from: text(f?.from, 'from', 30), to: text(f.to, 'to', 30), label: text(f.label, 'label', 24, false) }));
      for (const f of flows) if (!ids.includes(f.from) || !ids.includes(f.to) || f.from === f.to) throw new Error(`the flow from ${f.from} to ${f.to} does not join two of the things`);
      const lone = ids.find(id => !flows.some(f => f.from === id || f.to === id)); if (lone) throw new Error(`nothing flows to or from ${lone}`);
      return { layout, things, flows };
    },
    places, lay,
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), stage = el('div', { class: 'pt-map' }), calm = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches, seen = new Set(); let tall = null, up = null;
      const mark = `pt${Math.random().toString(36).slice(2, 8)}`, index = Object.fromEntries(s.things.map((t, i) => [t.id, i]));
      function pick(i) {
        up = i; seen.add(i); stage.querySelectorAll('[data-i]').forEach(e => { e.classList.toggle('on', +e.dataset.i === i); e.classList.toggle('seen', seen.has(+e.dataset.i)); e.setAttribute('aria-pressed', +e.dataset.i === i); });
        stage.querySelectorAll('[data-f]').forEach(e => { const f = s.flows[e.dataset.f]; e.classList.toggle('dim', index[f.from] !== i && index[f.to] !== i); });
        say.tell(`${s.things[i].label}: ${s.things[i].tell}`); if (seen.size === s.things.length) ctx.done('You looked at every part.');
      }
      function draw() {
        const p = lay(s, tall), lines = svg('g'), names = svg('g');
        s.flows.forEach((f, k) => {
          const id = `${mark}-${k}`, g = svg('g', { 'data-f': k, class: 'pt-flow' }, svg('path', { d: p.lines[k].d, id, 'marker-end': `url(#${mark})` })), b = p.tags[k];
          if (!calm) for (const wait of [0, 1.1]) { const dot = svg('circle', { r: 7 }), run = svg('animateMotion', { dur: '2.2s', begin: `-${wait}s`, repeatCount: 'indefinite' }); run.append(svg('mpath', { href: `#${id}` })); dot.append(run); g.append(dot); }
          lines.append(g);
          if (b) { const t = svg('text', { x: b.x, y: b.y + 6 }); t.textContent = f.label; names.append(svg('g', { 'data-f': k, class: 'pt-tag' }, svg('rect', { x: b.x - b.w / 2, y: b.y - b.h / 2, width: b.w, height: b.h, rx: 13 }), t)); }
        });
        const things = s.things.map((t, i) => {
          const [x, y] = p.at[i], icon = svg('text', { x, y: y + 17, class: 'pt-icon' }), label = svg('text', { x: p.names[i].x, y: p.names[i].y + 6, class: 'pt-name' }); icon.textContent = t.icon; label.textContent = t.label;
          const g = svg('g', { 'data-i': i, class: 'pt-thing', role: 'button', tabindex: 0, 'aria-label': `${t.label}. Tap to hear what it does.`, 'aria-pressed': false }, svg('circle', { cx: x, cy: y, r: R }), icon, label);
          g.addEventListener('click', () => pick(i)); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); } }); return g;
        });
        const head = svg('marker', { id: mark, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4.2, markerHeight: 4.2, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 10 5 0 10z' }));
        stage.replaceChildren(svg('svg', { viewBox: `0 0 ${p.w} ${p.h}`, style: tall ? `max-width:${p.w}px` : '' }, svg('defs', {}, head), lines, ...things, names)); if (up !== null) pick(up);
      }
      box.append(stage, say); say.tell('Tap a part to see what it does.');
      const fit = () => { const now = stage.clientWidth < 520; if (now !== tall) { tall = now; draw(); } }; fit();
      if (root.ResizeObserver) { const o = new ResizeObserver(fit); o.observe(stage); life.add(() => o.disconnect()); }
      return { stop: life.stop };
    },
  };

  // ---------- cards to know by heart ----------
  const mixed = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const flash = {
    clean(spec) {
      const cards = list(spec.cards, 'cards', 3, 10).map(c => ({ front: text(c?.front, 'the front of a card', 160), back: text(c.back, 'the back of a card', 160), trick: text(c.trick, 'trick', 160, false) }));
      for (const side of ['front', 'back']) if (new Set(cards.map(c => c[side].toLowerCase())).size < cards.length) throw new Error(`two cards have the same ${side}`);
      return { cards };
    },
    // First every card until the learner knows it, then a quick round where they pick the answer. A missed one always comes back.
    mount(box, s, ctx) {
      const say = kit.line(), left = el('p', { class: 'note' }), card = el('section', { class: 'pt-card pt-flash' }), row = el('div', { class: 'row' }); let line = s.cards.map((_, i) => i), missed = new Set(), going = false;
      const put = (main, ...more) => { card.replaceChildren(el('p', { class: 'pt-big' }, main), ...more); }, focus = b => { if (going) b.focus({ preventScroll: true }); going = true; };
      function learn() {
        if (!line.length) { line = mixed(s.cards.map((_, i) => i)); missed = new Set(); return between(); }
        const c = s.cards[line[0]], show = button('Show the answer', () => {
          const knew = button('I knew it', () => { line.shift(); learn(); }, 'btn go');
          put(c.front, el('p', { class: 'pt-back' }, c.back), c.trick && el('p', { class: 'pt-trick' }, c.trick)); row.replaceChildren(knew, button('Not yet', () => { line.push(line.shift()); learn(); say.tell('That card comes back at the end.'); }, 'btn')); knew.focus({ preventScroll: true });
        }, 'btn go');
        left.textContent = `Learn: ${line.length} card${line.length === 1 ? '' : 's'} to go`; say.tell(''); put(c.front); row.replaceChildren(show); focus(show);
      }
      function between() { say.tell(''); left.textContent = 'You know them all'; put('Now prove it, mixed up!'); const b = button('Quick round', recall, 'btn go'); row.replaceChildren(b); focus(b); }
      function recall() {
        if (!line.length) {
          const n = s.cards.length - missed.size, words = `${n} of ${s.cards.length} right the first time.`; left.textContent = ''; put(`Done! ${words}`); say.tell(''); const again = button('Drill it again', () => { line = s.cards.map((_, i) => i); learn(); }); row.replaceChildren(again); ctx.done(words); return;
        }
        const i = line[0], c = s.cards[i], others = mixed(s.cards.filter(o => o !== c)).slice(0, 3); left.textContent = `Quick round: ${line.length} to go`; put(c.front); row.replaceChildren();
        const picks = mixed([c, ...others]).map(o => button(o.back, () => {
          picks.forEach(b => { b.disabled = true; if (b.textContent === c.back) b.classList.add('yes'); else if (b.textContent === o.back) b.classList.add('no'); }); const ok = o === c; line.shift();
          if (!ok) { missed.add(i); line.push(i); } say.tell(ok ? 'Right!' : `It is: ${c.back.replace(/[.!?。]+$/, '')}.${c.trick ? ` ${c.trick}` : ''} I will ask it again.`, ok ? 'good' : 'bad');
          const next = button('Next', () => { say.tell(''); recall(); }, 'btn go'); row.replaceChildren(next); next.focus({ preventScroll: true });
        }, 'btn pt-pick'));
        card.append(el('div', { class: 'pt-picks' }, ...picks));
      }
      box.append(left, card, say, row); learn(); return { stop() {} };
    },
  };

  if (isNode) module.exports = { diagram, flash }; else Object.assign(root.PracticeTools ??= {}, { diagram, flash });
})(this);
