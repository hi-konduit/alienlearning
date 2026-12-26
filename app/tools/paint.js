// The `paint` helper: panels, words, arrows, meters, rings, grids, graphs and stick figures. Everything draws at once on g.
(function (root) {
  const CREAM = '#f4ecf1', WHITE = '#ffffff', GREEN = '#6ce600', PINK = '#ff6b9d', DARK = '#0d1a08', SOFT = '#cfc4cd';
  const num = (v, fallback) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const color = (v, fallback) => typeof v === 'string' && v ? v : fallback;
  const font = (size, bold) => `${bold ? 'bold ' : ''}${size}px Rubik, sans-serif`;
  // A nicer number for a tick: 1, 2, 2.5, 5 times a power of ten.
  const nice = v => { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
  const tidy = v => { const r = Number(v.toPrecision(6)); return Math.abs(r) < 1e-12 ? '0' : String(r); };
  const roundRect = (g, x, y, w, h, r) => {
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };

  function panel(g, x, y, w, h, c) {
    if (!g) return;
    x = num(x, 0); y = num(y, 0); w = Math.max(0, num(w, 0)); h = Math.max(0, num(h, 0));
    g.save(); roundRect(g, x, y, w, h, Math.min(18, w / 4, h / 4)); g.fillStyle = color(c, 'rgba(10,33,0,.78)'); g.fill(); g.restore();
  }

  // Break one word that is wider than the box into pieces. Always makes progress.
  function pieces(g, word, wide) {
    if (g.measureText(word).width <= wide) return [word];
    const out = []; let part = '';
    for (const ch of word) {
      const tried = part + ch;
      if (part && g.measureText(tried).width > wide) { out.push(part); part = ch; } else part = tried;
    }
    if (part) out.push(part);
    return out;
  }
  // Lines that fit in wide. A long word is broken; a line with no spaces is still broken by letter count.
  function wrap(g, text, wide, count = false) {
    const lines = [], words = String(text ?? '').split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const tried = line ? `${line} ${word}` : word;
      if (g.measureText(tried).width <= wide) { line = tried; continue; }
      if (line) { lines.push(line); line = ''; }
      const bits = pieces(g, word, wide);
      for (const b of bits.slice(0, -1)) lines.push(b);
      line = bits[bits.length - 1];
    }
    if (line || !lines.length) lines.push(line);
    return count ? lines.length : lines;
  }
  // Draw wrapped words; y is the top. Returns the height used.
  function words(g, text, x, y, o = {}) {
    if (!g) return 0;
    if (!o || typeof o !== 'object') o = {};
    const size = Math.max(4, num(o.size, 24)), bold = !!o.bold, lineH = size * 1.3;
    x = num(x, 0); y = num(y, 0); const wide = Math.max(1, num(o.width, 600));
    g.save(); g.font = font(size, bold); g.fillStyle = color(o.color, WHITE); g.textBaseline = 'top'; g.textAlign = o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left';
    const lines = wrap(g, text, wide);
    lines.forEach((l, i) => g.fillText(l, x, y + i * lineH));
    g.restore();
    return lines.length * lineH;
  }

  function arrow(g, x1, y1, x2, y2, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    x1 = num(x1, 0); y1 = num(y1, 0); x2 = num(x2, 0); y2 = num(y2, 0);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 0.5) return;
    const wide = Math.max(1, num(o.wide, 5)), c = color(o.color, WHITE), ux = dx / len, uy = dy / len;
    const head = Math.min(len, Math.max(wide * 3, 12)), side = head * 0.5;
    const bx = x2 - ux * head, by = y2 - uy * head;
    g.save(); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = wide; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(bx, by); g.stroke();
    g.beginPath(); g.moveTo(x2, y2); g.lineTo(bx - uy * side, by + ux * side); g.lineTo(bx + uy * side, by - ux * side); g.closePath(); g.fill();
    g.restore();
    if (o.label != null && o.label !== '') {
      const size = Math.max(14, Math.round(num(o.size, 20)));
      g.save(); g.font = font(size, true); g.textAlign = 'center'; g.textBaseline = 'bottom';
      const side = ux < 0 ? 1 : -1, wideLabel = Math.abs(uy) * g.measureText(String(o.label)).width / 2, off = wide / 2 + 8 + wideLabel;
      const lx = (x1 + x2) / 2 - side * uy * off, ly = (y1 + y2) / 2 + side * ux * off + (Math.abs(uy) * size) / 2;  // above the arrow, or beside a steep one
      g.lineWidth = 4; g.strokeStyle = 'rgba(10,33,0,.85)'; g.strokeText(String(o.label), lx, ly);
      g.fillStyle = color(o.text, WHITE); g.fillText(String(o.label), lx, ly); g.restore();
    }
  }

  function meter(g, x, y, w, h, value, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    x = num(x, 0); y = num(y, 0); w = Math.max(0, num(w, 200)); h = Math.max(0, num(h, 28));
    const v = Math.min(1, Math.max(0, num(value, 0))), c = color(o.color, GREEN), r = Math.min(h / 2, 12);
    g.save();
    roundRect(g, x, y, w, h, r); g.fillStyle = color(o.back, '#2e282f'); g.fill();
    if (Array.isArray(o.good)) {
      const a = Math.min(1, Math.max(0, num(o.good[0], 0))), b = Math.min(1, Math.max(0, num(o.good[1], 1)));
      if (b > a) { g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + w * a, y, w * (b - a), h); }
    }
    if (v > 0) { roundRect(g, x, y, Math.max(h, w * v), h, r); g.fillStyle = c; g.fill(); }
    if (o.label != null && o.label !== '') {
      g.font = font(Math.max(14, Math.round(Math.min(h * 0.7, 22))), true); g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillStyle = WHITE; g.fillText(String(o.label), x + 12, y + h / 2);
    }
    g.restore();
  }

  function ring(g, x, y, r, part, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    x = num(x, 0); y = num(y, 0); r = Math.max(0, num(r, 40));
    const p = Math.min(1, Math.max(0, num(part, 0))), c = color(o.color, GREEN), wide = Math.max(1, num(o.wide, Math.max(6, r * 0.2)));
    g.save();
    g.lineWidth = wide; g.lineCap = 'round';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.strokeStyle = color(o.back, '#2e282f'); g.stroke();
    if (p > 0) { g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.strokeStyle = c; g.stroke(); }
    if (o.label != null && o.label !== '') {
      const size = Math.max(14, Math.round(r * 0.5)); g.font = font(size, true); g.fillStyle = WHITE; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(o.label), x, y);
    }
    g.restore();
  }

  function grid(g, x, y, w, h, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    x = num(x, 0); y = num(y, 0); w = Math.max(0, num(w, 200)); h = Math.max(0, num(h, 200));
    const step = Math.max(2, num(o.step, 40)), c = color(o.color, 'rgba(255,255,255,.25)');
    g.save(); g.strokeStyle = c; g.lineWidth = Math.max(1, num(o.wide, 1.5)); g.beginPath();
    for (let i = x; i <= x + w + 0.01; i += step) { g.moveTo(i, y); g.lineTo(i, y + h); }
    for (let j = y; j <= y + h + 0.01; j += step) { g.moveTo(x, j); g.lineTo(x + w, j); }
    g.stroke(); g.restore();
  }

  // One range for an axis: the min, max and tick gap. Round gaps, about 4 to 7 ticks.
  function axis(min, max) {
    if (max - min < 1e-9 * Math.max(1, Math.abs(min), Math.abs(max))) { const d = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1; min -= d; max += d; }
    const gap = nice((max - min) / 5);
    return { min, max, gap };
  }
  function graph(g, o = {}) {
    if (!o || typeof o !== 'object') o = {};
    const x = num(o.x, 0), y = num(o.y, 0), w = Math.max(0, num(o.w, 400)), h = Math.max(0, num(o.h, 300));
    const back = { to: () => ({ x: x + w / 2, y: y + h / 2 }), from: () => ({ x: NaN, y: NaN }) };
    if (!g || w < 20 || h < 20) return back;
    const xr = Array.isArray(o.xs) ? o.xs : [], yr = Array.isArray(o.ys) ? o.ys : [];
    const ax = axis(num(xr[0], -5), num(xr[1], 5)), ay = axis(num(yr[0], -5), num(yr[1], 5));
    const L = 60, B = 44, T = 12, R = 16, px = x + L, py = y + T, pw = Math.max(1, w - L - R), ph = Math.max(1, h - T - B);
    const to = (a, b) => ({ x: px + (a - ax.min) / (ax.max - ax.min) * pw, y: py + ph - (b - ay.min) / (ay.max - ay.min) * ph });
    const from = (qx, qy) => ({ x: ax.min + (qx - px) / pw * (ax.max - ax.min), y: ay.min + (py + ph - qy) / ph * (ay.max - ay.min) });
    const label = Math.max(12, Math.round(num(o.size, 16)));
    g.save();
    g.fillStyle = color(o.back, 'rgba(10,33,0,.55)'); g.fillRect(x, y, w, h);
    // ticks and numbers
    g.font = font(label, false); g.lineWidth = 1.5;
    const ticks = (min, max, gap) => { const out = []; for (let i = Math.ceil(min / gap - 1e-9); i * gap <= max + gap * 1e-9; i++) out.push(i * gap); return out; };
    for (const v of ticks(ay.min, ay.max, ay.gap)) {
      const p = to(ax.min, v);
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(px, p.y); g.lineTo(px + pw, p.y); g.stroke();
      g.fillStyle = SOFT; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(tidy(v), px - 8, p.y);
    }
    for (const v of ticks(ax.min, ax.max, ax.gap)) {
      const p = to(v, ay.min);
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(p.x, py); g.lineTo(p.x, py + ph); g.stroke();
      g.fillStyle = SOFT; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(tidy(v), p.x, py + ph + 6);
    }
    // axes through zero when it is in view
    g.strokeStyle = WHITE; g.lineWidth = 2.5; g.beginPath();
    const zeroX = 0 >= ax.min && 0 <= ax.max, zeroY = 0 >= ay.min && 0 <= ay.max;
    const ay0 = zeroX ? to(0, 0).x : px, ax0 = zeroY ? to(0, 0).y : py + ph;
    g.moveTo(px, ax0); g.lineTo(px + pw, ax0); g.moveTo(ay0, py); g.lineTo(ay0, py + ph); g.stroke();
    // The lines stay inside the graph. The pen lifts at a gap (NaN) and where a function leaps, like 1/x and tan.
    const span = ay.max - ay.min, inside = b => Math.min(ay.max + 50 * span, Math.max(ay.min - 50 * span, b));
    g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip(); g.lineJoin = 'round'; g.lineCap = 'round';
    const names = [];
    for (const ln of Array.isArray(o.lines) ? o.lines : []) {
      if (!ln || typeof ln !== 'object') continue;
      const f = typeof ln.f === 'function' ? ln.f : null, n = Math.max(2, Math.round(pw / 2));
      const pts = Array.isArray(ln.points) ? ln.points : f ? Array.from({ length: n + 1 }, (_, i) => { const a = ax.min + (ax.max - ax.min) * i / n; return [a, f(a)]; }) : [];
      g.strokeStyle = color(ln.color, GREEN); g.lineWidth = Math.max(1, num(ln.wide, 3.5)); g.beginPath();
      let was = null, end = null;
      for (const q of pts) {
        const a = Array.isArray(q) ? q[0] : NaN, b = Array.isArray(q) ? q[1] : NaN;
        if (!Number.isFinite(a) || !Number.isFinite(b)) { was = null; continue; }
        let leap = false;
        if (f && was && Math.abs(b - was.b) > span) { const m = f((a + was.a) / 2); leap = !(m >= Math.min(b, was.b) && m <= Math.max(b, was.b)); }
        const p = to(a, inside(b));
        if (was && !leap) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
        was = { a, b };
        if (p.x <= px + pw && p.y >= py && p.y <= py + ph) end = p;
      }
      g.stroke();
      if (ln.label && end) names.push([String(ln.label), end, color(ln.color, GREEN)]);
    }
    // Each line's name stands at its right end, inside the graph.
    g.font = font(label + 2, true); g.textAlign = 'right'; g.textBaseline = 'bottom'; g.lineWidth = 4; g.strokeStyle = 'rgba(10,33,0,.9)';
    for (const [t, p, c] of names) { const x = Math.max(p.x - 8, px + g.measureText(t).width + 4), y = Math.max(p.y - 6, py + label + 8); g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); }
    g.restore();
    for (const q of Array.isArray(o.dots) ? o.dots : []) {
      const a = Array.isArray(q) ? q[0] : NaN, b = Array.isArray(q) ? q[1] : NaN;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const p = to(a, b);
      g.beginPath(); g.arc(p.x, p.y, 7, 0, Math.PI * 2); g.fillStyle = PINK; g.fill(); g.lineWidth = 2; g.strokeStyle = WHITE; g.stroke();
    }
    if (o.label) { g.font = font(Math.max(14, Math.round(label * 1.1)), true); g.fillStyle = WHITE; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(String(o.label), px + 8, py + 6); }
    g.restore();
    return { to, from };
  }

  // A stick figure, seen from the side, facing right. All angles are degrees, + is forward.
  // lean: the back, from upright. An arm or leg: [upper half from straight down, how far the elbow or knee bends].
  const POSES = {
    stand: { lean: 0, arms: [[8, 6], [-8, 6]], legs: [[5, 2], [-5, 2]] },
    reach: { lean: 0, arms: [[170, 4], [-10, 8]], legs: [[5, 2], [-5, 2]] },
    squat: { lean: 38, arms: [[84, 4], [76, 4]], legs: [[96, 114], [88, 108]] },
    lunge: { lean: 2, arms: [[-20, 50], [25, 50]], legs: [[82, 82], [-14, 68]] },
    sit: { lean: 2, arms: [[35, 45], [28, 45]], legs: [[90, 90], [84, 86]], seat: 1 },
    plank: { lean: 78, arms: [[0, 90], [-4, 92]], legs: [[-78, 0], [-76, 0]] },
  };
  const THIGH = 0.9, SHIN = 0.9, BACK = 1.15, NECK = 0.42, ARM = 0.58, HEAD = 0.25, TALL = THIGH + SHIN + BACK + NECK + HEAD;
  // The joints of a pose, or of a mix of two: ['stand', 'squat', 0.5]. y is up and the lowest joint stands on 0; x is 0 in the middle.
  function joints(pose) {
    const two = Array.isArray(pose), find = n => Object.hasOwn(POSES, n) ? POSES[n] : POSES.stand;
    const a = find(two ? pose[0] : pose), b = find(two ? pose[1] : pose), t = two ? Math.min(1, Math.max(0, num(pose[2], 0.5))) : 0;
    const mix = (u, v) => Array.isArray(u) ? u.map((x, i) => mix(x, v[i])) : u + (v - u) * t;
    const from = ([x, y], deg, long) => [x + Math.sin(deg * Math.PI / 180) * long, y - Math.cos(deg * Math.PI / 180) * long];
    const lean = mix(a.lean, b.lean), hip = [0, 0], neck = from(hip, 180 - lean, BACK), head = from(neck, 180 - lean * (lean > 60 ? 1 : 0.5), NECK);
    const arms = mix(a.arms, b.arms).map(([up, bend]) => { const e = from(neck, up, ARM); return [neck, e, from(e, up + bend, ARM)]; });
    const legs = mix(a.legs, b.legs).map(([up, bend]) => { const k = from(hip, up, THIGH), foot = from(k, up - bend, SHIN); return up - bend > -40 ? [hip, k, foot, from(foot, 90, 0.25)] : [hip, k, foot]; });
    const all = [hip, neck, head, ...arms.flat(), ...legs.flat()], low = Math.min(...all.map(p => p[1])), xs = all.map(p => p[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const put = p => [p[0] - mid, p[1] - low];
    return { head: put(head), back: [put(hip), put(neck)], arms: arms.map(l => l.map(put)), legs: legs.map(l => l.map(put)), seat: mix(a.seat || 0, b.seat || 0) > 0.95 };
  }
  // x is the middle of the body, y is the floor, size is how tall it is when it stands.
  function figure(g, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    const x = num(o.x, 0), y = num(o.y, 0), s = Math.max(4, num(o.size, 160)) / TALL, wide = Math.max(3, s * 0.17), c = color(o.color, WHITE);
    const j = joints(o.pose), X = p => x + p[0] * s, Y = p => y - wide / 2 - p[1] * s;
    const line = points => { g.beginPath(); points.forEach((p, i) => i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p))); g.stroke(); };
    g.save(); g.strokeStyle = c; g.fillStyle = c; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = wide;
    if (j.seat) { const h = j.back[0]; g.save(); g.globalAlpha = 0.45; g.beginPath(); g.moveTo(X(h) - s * 0.35, Y(h) + wide); g.lineTo(X(h) + s * 0.35, Y(h) + wide); g.moveTo(X(h), Y(h) + wide); g.lineTo(X(h), y); g.stroke(); g.restore(); }
    // The far arm and leg are a little fainter, so the two sides do not melt together.
    g.save(); g.globalAlpha = 0.6; line(j.arms[1]); line(j.legs[1]); g.restore();
    line(j.back); line(j.legs[0]); line(j.arms[0]);
    g.beginPath(); g.arc(X(j.head), Y(j.head), s * HEAD, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const api = { panel, words, arrow, meter, ring, grid, graph, figure, joints };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.paint = api;
})(this);
