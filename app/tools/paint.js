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
      const off = wide / 2 + 8;
      g.lineWidth = 4; g.strokeStyle = 'rgba(10,33,0,.85)'; g.strokeText(String(o.label), (x1 + x2) / 2 - uy * off, (y1 + y2) / 2 + ux * off);
      g.fillStyle = color(o.text, WHITE); g.fillText(String(o.label), (x1 + x2) / 2 - uy * off, (y1 + y2) / 2 + ux * off); g.restore();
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

  // A stick figure, seen from the side, facing right. Angles are degrees (+ = forward), reach 0..1, bend = the elbow or knee.
  const PARTS = ['torso', 'head', 'armF', 'armB', 'legF', 'legB'];
  const POSES = {
    stand: { torso: [0, 0], head: [0, 0], armF: [15, 1, 10], armB: [-10, 1, 10], legF: [4, 1, 0], legB: [-4, 1, 0] },
    reach: { torso: [5, 0], head: [-12, 0], armF: [155, 1, 8], armB: [-25, 1, 20], legF: [10, 1, 0], legB: [-10, 1, 0] },
    squat: { torso: [-32, 0], head: [24, 0], armF: [82, 1, 6], armB: [74, 1, 10], legF: [70, 0.85, 125], legB: [52, 0.85, 120] },
    lunge: { torso: [6, 0], head: [-4, 0], armF: [30, 1, 10], armB: [-20, 1, 15], legF: [72, 0.9, 88], legB: [-38, 0.85, 85] },
    sit: { torso: [-4, 0], head: [2, 0], armF: [58, 0.9, 55], armB: [48, 0.9, 60], legF: [88, 0.95, 92], legB: [82, 0.95, 88] },
    plank: { torso: [84, 0], head: [-8, 0], armF: [0, 0.9, 0], armB: [-4, 0.9, 0], legF: [3, 1, 0], legB: [-3, 1, 0], side: true },
  };
  // The joints of one pose, or a mix of two poses: ['stand', 'squat', 0.5]. Units: a leg is 2.3 long.
  function joints(pose) {
    const mix = Array.isArray(pose), a = POSES[mix ? pose[0] : pose] || POSES.stand, b = mix ? POSES[pose[1]] || a : a;
    const t = mix ? Math.min(1, Math.max(0, num(pose[2], 0.5))) : 0;
    const part = n => (a[n] || POSES.stand[n]).map((v, i) => v + ((b[n] || POSES.stand[n])[i] - v) * t);
    const spec = Object.fromEntries(PARTS.map(n => [n, part(n)]));
    const rad = d => d * Math.PI / 180, hip = [0, 0];
    const tr = rad(spec.torso[0]), sh = [Math.sin(tr) * 2.2, Math.cos(tr) * 2.2];
    const hr = tr + rad(spec.head[0]), neck = [sh[0] + Math.sin(hr) * 0.62, sh[1] + Math.cos(hr) * 0.62];
    // A limb: two halves from the base, the second one bent by `bend` back from the first.
    const limb = (base, len, [ang, reach, bend]) => {
      const L = len * Math.min(1, Math.max(0, reach)) / 2, r1 = rad(ang), r2 = rad(ang - bend);
      const mid = [base[0] + Math.sin(r1) * L, base[1] + Math.cos(r1) * L];
      return [mid, [mid[0] + Math.sin(r2) * L, mid[1] + Math.cos(r2) * L]];
    };
    const armF = limb(sh, 1.55, spec.armF), armB = limb(sh, 1.55, spec.armB), legF = limb(hip, 2.3, spec.legF), legB = limb(hip, 2.3, spec.legB);
    const side = !!(a.side && b.side);
    // Lift the body so the lowest foot rests on the floor (y = 0), as in a real squat or lunge.
    const up = side ? 0 : -Math.min(0, legF[1][1], legB[1][1]);
    const move = p => [p[0], p[1] + up];
    return { side, hip: move(hip), sh: move(sh), neck: move(neck), armF: armF.map(move), armB: armB.map(move), legF: legF.map(move), legB: legB.map(move) };
  }
  function figure(g, o = {}) {
    if (!g) return;
    if (!o || typeof o !== 'object') o = {};
    const x = num(o.x, 0), y = num(o.y, 0), size = Math.max(4, num(o.size, 160)), c = color(o.color, WHITE);
    const pts = joints(o.pose);
    const flat = pts.side ? Math.min(pts.sh[1], pts.hip[1]) : 0;  // the floor under the figure
    const s = size / 3.5;  // size is a standing person's height, head to toe
    // x is the middle of the body; y is the floor. In a plank the body lies along the floor.
    const P = p => ({ x: x + (p[0] - (pts.side ? 1.3 : 0.05)) * s, y: y - (p[1] - flat) * s });
    g.save(); g.strokeStyle = c; g.fillStyle = c; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, s * 0.22);
    const line = (a, b) => { const A = P(a), B = P(b); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); };
    if (pts.side) {
      // Plank: hands under the shoulders, body straight from the shoulders to the toes, head looking down.
      line(pts.legB[0], pts.legB[1]); line(pts.legF[0], pts.legF[1]);
      line(pts.legB[1], pts.hip); line(pts.hip, pts.sh); line(pts.sh, pts.neck);
      line(pts.sh, [pts.sh[0] + 0.1, flat]); line(pts.sh, [pts.sh[0] - 0.08, flat]);
      const h = P(pts.neck); g.beginPath(); g.arc(h.x, h.y, s * 0.36, 0, Math.PI * 2); g.fill();
      g.restore(); return;
    }
    line(pts.sh, pts.armB[0]); line(pts.armB[0], pts.armB[1]);
    line(pts.hip, pts.legB[0]); line(pts.legB[0], pts.legB[1]);
    line(pts.hip, pts.sh); line(pts.sh, pts.neck);
    line(pts.hip, pts.legF[0]); line(pts.legF[0], pts.legF[1]);
    line(pts.sh, pts.armF[0]); line(pts.armF[0], pts.armF[1]);
    const h = P(pts.neck); g.beginPath(); g.arc(h.x, h.y, s * 0.36, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const api = { panel, words, arrow, meter, ring, grid, graph, figure };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.paint = api;
})(this);
