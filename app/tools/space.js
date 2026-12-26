// The `space` helper: a small 3D drawer with no WebGL, and a small 2D world with gravity, bumps and springs.
(function (root) {
  const WHITE = '#ffffff', GREY = '#8a8a8a', GREEN = '#6ce600';
  const num = (v, fallback) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const color = (v, fallback) => typeof v === 'string' && v ? v : fallback;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const point = p => Array.isArray(p) && p.length >= 3 ? [num(p[0], 0), num(p[1], 0), num(p[2], 0)] : [0, 0, 0];
  // Colours are #rgb, #rrggbb or rgb(...). Anything else gives null.
  function rgb(c) {
    if (typeof c !== 'string') return null;
    const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
    if (h) { const s = h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1]; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); }
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c);
    return m ? [m[1], m[2], m[3]].map(Number) : null;
  }
  // Shade a colour by k (0 dark .. 1.3 light), keeping the colour's own alpha.
  function shade(c, k) {
    const v = rgb(c) || [138, 138, 138], a = /rgba\([^)]*,\s*([\d.]+)\s*\)/i.exec(c || '');
    return `rgba(${v.map(x => Math.round(clamp(x * k, 0, 255))).join(',')}${a ? ',' + a[1] : ''})`;
  }
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const css = v => `rgb(${v[0]},${v[1]},${v[2]})`;
  // One light, from the upper left in front of the scene.
  const LIGHT = (() => { const l = [-0.45, 0.8, 0.55], n = Math.hypot(...l); return l.map(x => x / n); })();
  const light = n => { const len = Math.hypot(n[0], n[1], n[2]) || 1; return 0.45 + 0.8 * Math.max(0, (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len); };
  const normal = pts => {
    // Newell's method: works for any flat face, however its corners are listed.
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return [nx, ny, nz];
  };
  const BOX_FACES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];  // corner bits: 4 x, 2 y, 1 z

  function scene(o = {}) {
    if (!o || typeof o !== 'object') o = {};
    const s = { x: num(o.x, 480), y: num(o.y, 270), zoom: num(o.zoom, 60), turn: num(o.turn, 0.6), tilt: num(o.tilt, 0.4), items: [] };
    // World -> rotated -> camera depth. y is up. The eye looks down at the scene and never goes under the floor.
    function rot(p) {
      const c = Math.cos(s.turn), sn = Math.sin(s.turn), x = p[0] * c - p[2] * sn, z1 = p[0] * sn + p[2] * c;
      const ct = Math.cos(s.tilt), st = Math.sin(s.tilt);
      return [x, p[1] * ct - z1 * st, p[1] * st + z1 * ct];
    }
    // Gentle perspective: a thing in the middle of the scene keeps the plain zoom size. The eye stands further back for a big scene.
    const eye = () => 900 / Math.max(1, s.zoom);
    const near = z => eye() / Math.max(0.6, eye() - z);
    const project = r => { const f = near(r[2]) * s.zoom; return [s.x + r[0] * f, s.y - r[1] * f]; };
    function spot(p) {
      const q = project(rot(point(p))); return { x: q[0], y: q[1] };
    }
    s.spot = spot;
    const keep = (kind, o2) => {
      const it = { kind, hide: false, at: point(o2.at), color: color(o2.color, GREY), label: o2.label == null ? '' : String(o2.label), size: o2.size ?? 1, r: num(o2.r, 0.5) };
      s.items.push(it); return it;
    };
    s.box = o2 => { if (!o2 || typeof o2 !== 'object') o2 = {}; return keep('box', o2); };
    s.ball = o2 => { if (!o2 || typeof o2 !== 'object') o2 = {}; return keep('ball', o2); };
    s.line = (from, to, o2) => { o2 = o2 && typeof o2 === 'object' ? o2 : {}; const it = { kind: 'line', hide: false, from: point(from), to: point(to), color: color(o2.color, WHITE), wide: Math.max(0.5, num(o2.wide, 3)), label: o2.label == null ? '' : String(o2.label) }; s.items.push(it); return it; };
    s.arrow = (from, to, o2) => { const it = s.line(from, to, o2); it.kind = 'arrow'; return it; };
    s.solid = o2 => {
      o2 = o2 && typeof o2 === 'object' ? o2 : {};
      const pts = (Array.isArray(o2.points) ? o2.points : []).map(point), faces = (Array.isArray(o2.faces) ? o2.faces : []).filter(f => Array.isArray(f) && f.length >= 3);
      const it = { kind: 'solid', hide: false, at: point(o2.at), points: pts, faces, color: color(o2.color, GREY), label: o2.label == null ? '' : String(o2.label) };
      s.items.push(it); return it;
    };
    s.floor = (size, o2) => {
      o2 = o2 && typeof o2 === 'object' ? o2 : {};
      const n = clamp(Math.round(num(Array.isArray(size) ? size[0] : size, 6)), 1, 30);
      const it = { kind: 'floor', hide: false, n, color: color(o2.color, '#3a6b2a'), at: point(o2.at) };
      s.items.push(it); return it;
    };
    s.clear = () => { s.items.length = 0; };
    // A flat face, lit from the upper left. inside is a point inside the body: then a face that looks away from the eye is left out.
    function face(corners, c, inside) {
      const r = corners.map(rot), mid = [0, 1, 2].map(k => r.reduce((a, p) => a + p[k], 0) / r.length), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      let n = normal(r);
      const look = [-mid[0], -mid[1], eye() - mid[2]], out = inside ? mid.map((v, k) => v - inside[k]) : look;
      if (dot(n, out) < 0) n = n.map(v => -v);
      return dot(n, look) <= 0 ? null : { z: mid[2], kind: 'face', pts: r.map(project), color: shade(c, light(n)) };
    }
    // Everything to draw, back to front: a bigger z is closer to the eye.
    function parts() {
      const out = [], add = p => { if (p) out.push(p); };
      for (const it of s.items) {
        if (it.hide) continue;
        const at = point(it.at), move = p => p.map((v, k) => v + at[k]);
        if (it.kind === 'box') {
          const size = [0, 1, 2].map(k => Math.max(0.001, num(Array.isArray(it.size) ? it.size[k] : it.size, 1)) / 2);
          const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => move([i & 4 ? size[0] : -size[0], i & 2 ? size[1] : -size[1], i & 1 ? size[2] : -size[2]]));
          for (const f of BOX_FACES) add(face(f.map(i => corners[i]), it.color, rot(at)));
        } else if (it.kind === 'solid') {
          for (const f of it.faces) { const pts = f.map(i => it.points[i]).filter(Boolean).map(move); if (pts.length > 2) add(face(pts, it.color)); }
        } else if (it.kind === 'floor') {
          // Things stand on the floor, so from above it is drawn first.
          for (let i = 0; i < it.n; i++) for (let j = 0; j < it.n; j++) {
            const x = i - it.n / 2, z = j - it.n / 2, r = [[x, 0, z], [x + 1, 0, z], [x + 1, 0, z + 1], [x, 0, z + 1]].map(p => rot(move(p)));
            add({ z: r.reduce((a, p) => a + p[2], 0) / 4 - (s.tilt >= 0 ? 1e6 : 0), kind: 'face', pts: r.map(project), color: shade(it.color, (i + j) % 2 ? 1 : 0.82) });
          }
        } else if (it.kind === 'ball') {
          const r = rot(at), p = project(r), size = Math.max(0.001, num(it.r, 0.5));
          add({ z: r[2] + size * 0.5, kind: 'ball', x: p[0], y: p[1], r: size * s.zoom * near(r[2]), color: it.color });
        } else {
          const a = rot(point(it.from)), b = rot(point(it.to));
          add({ z: (a[2] + b[2]) / 2, kind: it.kind, a: project(a), b: project(b), color: it.color, wide: it.wide });
        }
      }
      return out.sort((a, b) => a.z - b.z);
    }
    // Where a label stands: over the top of a box or a ball, at the tip of an arrow, at the middle of a line.
    function labelSpot(it) {
      const at = point(it.at);
      if (it.kind === 'arrow') return project(rot(point(it.to)));
      if (it.kind === 'line') { const a = point(it.from), b = point(it.to); return project(rot(a.map((v, k) => (v + b[k]) / 2))); }
      if (it.kind === 'ball') { const r = rot(at), p = project(r); return [p[0], p[1] - num(it.r, 0.5) * s.zoom * near(r[2])]; }
      const top = it.kind === 'solid' ? Math.max(0, ...it.points.map(p => p[1])) : num(Array.isArray(it.size) ? it.size[1] : it.size, 1) / 2;
      return project(rot([at[0], at[1] + top, at[2]]));
    }
    function text(g, t, x, y) {
      if (!t) return;
      const size = 20; g.font = `bold ${size}px Rubik, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
      const lines = [t];
      // Break a long label at a space when it is wider than the stage.
      if (g.measureText(t).width > 260 && t.includes(' ')) { const k = t.indexOf(' ', t.length >> 2); lines[0] = t.slice(0, k); lines.push(t.slice(k + 1)); }
      lines.forEach((l, i) => {
        const ly = y - (lines.length - 1 - i) * (size + 4);
        g.lineWidth = 5; g.strokeStyle = 'rgba(10,33,0,.9)'; g.strokeText(l, x, ly); g.fillStyle = WHITE; g.fillText(l, x, ly);
      });
    }
    s.draw = g => {
      if (!g) return;
      g.save(); g.lineJoin = 'round';
      for (const p of parts()) {
        if (p.kind === 'face') {
          g.beginPath(); p.pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath();
          g.fillStyle = p.color; g.fill();
          g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke();
        } else if (p.kind === 'ball') {
          const r = Math.max(1, p.r), c = rgb(p.color) || [138, 138, 138];
          g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fillStyle = css(mix(c, [0, 0, 0], 0.35)); g.fill();
          g.beginPath(); g.arc(p.x, p.y, r * 0.86, 0, Math.PI * 2); g.fillStyle = p.color; g.fill();
          const hx = p.x - r * 0.32, hy = p.y - r * 0.34, hr = r * 0.36;
          const grad = g.createRadialGradient ? g.createRadialGradient(hx, hy, 0, hx, hy, hr) : null;
          if (grad) { grad.addColorStop(0, 'rgba(255,255,255,.95)'); grad.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grad; } else g.fillStyle = 'rgba(255,255,255,.5)';
          g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.fill();
        } else if (p.kind === 'line' || p.kind === 'arrow') {
          const wide = Math.max(1, p.wide), dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], len = Math.hypot(dx, dy);
          g.strokeStyle = p.color; g.fillStyle = p.color; g.lineWidth = wide; g.lineCap = 'round';
          g.beginPath(); g.moveTo(p.a[0], p.a[1]);
          if (p.kind === 'arrow' && len > 1) {
            const head = Math.min(len, Math.max(12, wide * 4)), ux = dx / len, uy = dy / len, bx = p.b[0] - ux * head, by = p.b[1] - uy * head, side = head * 0.5;
            g.lineTo(bx, by); g.stroke();
            g.beginPath(); g.moveTo(p.b[0], p.b[1]); g.lineTo(bx - uy * side, by + ux * side); g.lineTo(bx + uy * side, by - ux * side); g.closePath(); g.fill();
          } else { g.lineTo(p.b[0], p.b[1]); g.stroke(); }
        }
      }
      // Labels last and flat, so nothing covers them.
      for (const it of s.items) if (it.label && !it.hide) { const q = labelSpot(it); text(g, it.label, q[0], q[1] - 8); }
      g.restore();
    };
    return s;
  }

  // ---- The 2D world ----
  const SMALL = 1 / 240, MOST = 0.1;  // seconds: the longest small step, and the most time one call moves on
  function world(o = {}) {
    if (!o || typeof o !== 'object') o = {};
    const b = Array.isArray(o.box) && o.box.length >= 4 ? o.box.map(v => num(v, 0)) : [0, 0, 960, 540];
    const w = { gravity: num(o.gravity, 900), bounce: clamp(num(o.bounce, 0.7), 0, 1), box: [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])], balls: [], springs: [], time: 0 };
    let last = null;
    w.ball = p => {
      p = p && typeof p === 'object' ? p : {};
      const ball = { x: num(p.x, 0), y: num(p.y, 0), vx: num(p.vx, 0), vy: num(p.vy, 0), r: Math.max(0.5, num(p.r, 20)), mass: Math.max(0.01, num(p.mass, 1)), color: color(p.color, GREEN), fixed: !!p.fixed };
      w.balls.push(ball); return ball;
    };
    w.spring = (a, b2, opt) => {
      if (!a || !b2 || typeof a !== 'object' || typeof b2 !== 'object') return null;
      opt = opt && typeof opt === 'object' ? opt : {};
      const rest = Math.hypot((b2.x - a.x) || 0, (b2.y - a.y) || 0);
      const sp = { a, b: b2, long: Math.max(0, num(opt.long, rest)), stiff: Math.max(0, num(opt.stiff, 20)) };
      w.springs.push(sp); return sp;
    };
    // The forces at the current places, written straight into each ball's vx, vy as a change of speed.
    function push(h) {
      for (const b2 of w.balls) if (!b2.fixed) b2.vy += w.gravity * h;
      for (const sp of w.springs) {
        const dx = sp.b.x - sp.a.x, dy = sp.b.y - sp.a.y, len = Math.hypot(dx, dy);
        if (len < 1e-6) continue;
        const k = sp.stiff * (len - sp.long) / len * h, ma = sp.a.fixed ? 0 : 1 / sp.a.mass, mb = sp.b.fixed ? 0 : 1 / sp.b.mass;
        sp.a.vx += k * dx * ma; sp.a.vy += k * dy * ma; sp.b.vx -= k * dx * mb; sp.b.vy -= k * dy * mb;
      }
    }
    // Move, then walls, then bumps. Walls and bumps only turn the speed along the line between the two; nothing is added.
    function move(h) {
      const [x0, y0, x1, y1] = w.box, e = w.bounce;
      for (const b2 of w.balls) {
        if (b2.fixed) continue;
        b2.x += b2.vx * h; b2.y += b2.vy * h;
        if (b2.x - b2.r < x0) { b2.x = x0 + b2.r; if (b2.vx < 0) b2.vx = -b2.vx * e; }
        if (b2.x + b2.r > x1) { b2.x = x1 - b2.r; if (b2.vx > 0) b2.vx = -b2.vx * e; }
        if (b2.y - b2.r < y0) { b2.y = y0 + b2.r; if (b2.vy < 0) b2.vy = -b2.vy * e; }
        if (b2.y + b2.r > y1) { b2.y = y1 - b2.r; if (b2.vy > 0) b2.vy = -b2.vy * e; }
        // A ball too big for the box stays in its middle.
        b2.x = clamp(b2.x, Math.min(x0 + b2.r, (x0 + x1) / 2), Math.max(x1 - b2.r, (x0 + x1) / 2));
        b2.y = clamp(b2.y, Math.min(y0 + b2.r, (y0 + y1) / 2), Math.max(y1 - b2.r, (y0 + y1) / 2));
      }
      for (let i = 0; i < w.balls.length; i++) for (let j = i + 1; j < w.balls.length; j++) {
        const a = w.balls[i], c = w.balls[j];
        if (a.fixed && c.fixed) continue;
        let dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy); const want = a.r + c.r;
        if (d >= want) continue;
        if (d < 1e-9) { dx = 1; dy = 0; d = 1; }
        const nx = dx / d, ny = dy / d, ia = a.fixed ? 0 : 1 / a.mass, ic = c.fixed ? 0 : 1 / c.mass, all = ia + ic;
        const part = (want - d) / all;
        a.x -= nx * part * ia; a.y -= ny * part * ia; c.x += nx * part * ic; c.y += ny * part * ic;
        const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (rel < 0) { const k = -(1 + e) * rel / all; a.vx -= nx * k * ia; a.vy -= ny * k * ia; c.vx += nx * k * ic; c.vy += ny * k * ic; }
      }
    }
    w.step = t => {
      t = num(t, null);
      if (t === null) return;
      const now = t / 1000;
      // The first call only sets the clock. After a long pause the world goes on from where it was, so nothing jumps.
      const dt = last === null ? 0 : Math.min(MOST, now - last);
      last = now;
      if (dt <= 0) return;
      const n = Math.ceil(dt / SMALL - 1e-9), h = dt / n;
      // Velocity Verlet: push half, move, push half. Speed and energy stay steady.
      for (let i = 0; i < n; i++) { push(h / 2); move(h); push(h / 2); }
      w.time += dt;
    };
    // Energy of the movement, the height and the springs together.
    w.energy = () => {
      let e = 0;
      for (const b2 of w.balls) {
        if (b2.fixed) continue;
        e += 0.5 * b2.mass * (b2.vx * b2.vx + b2.vy * b2.vy) + b2.mass * w.gravity * (w.box[3] - b2.y);
      }
      for (const sp of w.springs) { const d = Math.hypot(sp.b.x - sp.a.x, sp.b.y - sp.a.y) - sp.long; e += 0.5 * sp.stiff * d * d; }
      return e;
    };
    w.draw = g => {
      if (!g) return;
      g.save();
      for (const sp of w.springs) {
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(sp.a.x, sp.a.y); g.lineTo(sp.b.x, sp.b.y); g.stroke();
      }
      for (const b2 of w.balls) {
        g.beginPath(); g.arc(b2.x, b2.y, b2.r, 0, Math.PI * 2); g.fillStyle = b2.color; g.fill();
        g.beginPath(); g.arc(b2.x - b2.r * 0.3, b2.y - b2.r * 0.3, b2.r * 0.3, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill();
      }
      g.restore();
    };
    return w;
  }

  const api = { scene, world };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.space = api;
})(this);
