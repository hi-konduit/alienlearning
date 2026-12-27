// The stages of the origami crane, two pictures each: what to do, and what it looks like then. projects.py names them (crane-1 to crane-8).
// Every corner is worked out from the folds (halves of 90, 45 and 22.5 degrees), so the shapes are the ones the paper really makes.
(function (root) {
  const TOP = '#ff6b9d', FLAP = '#e0477c', UNDER = '#b52f61', WHITE = '#f4ecf1', LINE = '#3a0c1f', GO = '#6ce600', TAN = Math.tan(Math.PI / 8);
  const f = v => Number(v.toFixed(1)), pts = list => list.map(p => p.map(f).join(',')).join(' ');
  const shape = (list, fill) => `<polygon points="${pts(list)}" fill="${fill}" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/>`;
  const line = (a, b, dash = true) => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${LINE}" stroke-width="2"${dash ? ' stroke-dasharray="6 5"' : ''}/>`;
  const words = (x, y, t) => `<text x="${x}" y="${y}" font-size="15" fill="#f4ecf1" text-anchor="middle">${t}</text>`;
  // A curved arrow from a to b. bend: how far it swings out to the side.
  function arrow(a, b, bend = 0) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(dx, dy), c = [(a[0] + b[0]) / 2 - dy / n * bend, (a[1] + b[1]) / 2 + dx / n * bend], t = Math.atan2(b[1] - c[1], b[0] - c[0]);
    const wing = s => [b[0] - 15 * Math.cos(t) + s * 8 * Math.sin(t), b[1] - 15 * Math.sin(t) - s * 8 * Math.cos(t)], end = [b[0] - 10 * Math.cos(t), b[1] - 10 * Math.sin(t)];
    return `<path d="M${pts([a])} Q${pts([c])} ${pts([end])}" fill="none" stroke="${GO}" stroke-width="5" stroke-linecap="round"/><polygon points="${pts([b, wing(1), wing(-1)])}" fill="${GO}"/>`;
  }
  // Shapes round x, y. b: half the height of the square base.
  const at = (x, y, b) => (u, v) => [x + u * b, y + v * b];
  const K = 2 - Math.SQRT2, H = 1 - Math.SQRT2, TIP = H - Math.SQRT2;   // the side corners of the kite, the height of its hinge, the tip after the petal fold
  const base = p => [p(0, -1), p(1, 0), p(0, 1), p(-1, 0)], bird = p => [p(0, TIP), p(K, H), p(0, 1), p(-K, H)];
  const q = Math.tan(Math.PI / 16), up = (K - q * Math.SQRT2) / (q + TAN), NX = K - TAN * up, NY = H - up;   // where the narrow legs leave the wings
  const thin = p => [p(0, TIP), p(NX, NY), p(0, 1), p(-NX, NY)];
  const L = 92, R = 268;
  const both = (left, right) => words(L, 236, left[0]) + words(L, 255, left[1]) + words(R, 236, right[0]) + words(R, 255, right[1]);
  const ART = {
    'crane-1'() {
      const s = 62, y = 110, sq = x => [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]], [a, b] = [sq(L), sq(R)];
      return shape(a, TOP) + line(a[0], a[2]) + line(a[1], a[3]) + shape(b, WHITE) + line([R - s, y], [R + s, y]) + line([R, y - s], [R, y + s])
        + arrow([L - s + 14, y + s - 6], [L + s - 12, y - s + 18], -34) + arrow([R - s + 8, y + 24], [R + s - 6, y + 24], -40) + both(['Colour up: corner to', 'corner, both ways'], ['White up: edge to', 'edge, both ways']);
    },
    'crane-2'() {
      const p = at(L, 112, 84), r = at(R, 122, 62), m = [[.5, .5], [-.5, -.5], [.5, -.5], [-.5, .5]].map(v => p(...v));
      return shape(base(p), WHITE) + line(p(0, -1), p(0, 1)) + line(p(-1, 0), p(1, 0)) + line(m[0], m[1]) + line(m[2], m[3])
        + arrow(p(-.9, .1), p(-.12, .86), 26) + arrow(p(.9, .1), p(.12, .86), -26) + arrow(p(0, -.86), p(0, .66), 0)
        + shape(base(r), TOP) + line(r(0, -1), r(0, 1)) + words(R, 46, 'closed') + words(R, 206, 'open: 4 layers') + both(['Three corners down', 'to the bottom one'], ['A small square,', 'flat']);
    },
    'crane-3'() {
      const p = at(L, 112, 84), r = at(R, 112, 84);
      return shape(base(p), TOP) + line(p(0, 1), p(K, H)) + line(p(0, 1), p(-K, H)) + line(p(-K, H), p(K, H)) + arrow(p(-.88, .08), p(-.06, -.06), -16) + arrow(p(.88, .08), p(.06, -.06), 16)
        + shape(base(r), UNDER) + shape([r(-K, H), r(0, H), r(0, 1)], FLAP) + shape([r(K, H), r(0, H), r(0, 1)], FLAP) + shape([r(-K, H), r(K, H), r(0, 2 * H + 1)], TOP) + both(['Top layer: edges in', 'to the middle line'], ['Tip down. Crease,', 'then open all three']);
    },
    'crane-4'() {
      const p = at(L, 148, 62), r = at(R, 148, 62);
      return shape(base(p), TOP) + line(p(0, 1), p(K, H)) + line(p(0, 1), p(-K, H)) + line(p(-K, H), p(K, H)) + arrow(p(0, .85), p(0, TIP + .1), 0)
        + shape(base(r), UNDER) + shape([r(-K, H), r(0, H), r(0, 1)], FLAP) + shape([r(K, H), r(0, H), r(0, 1)], FLAP) + shape([r(0, TIP), r(K, H), r(-K, H)], TOP) + both(['Top layer: bottom', 'corner all the way up'], ['Sides come in.', 'Press it flat']);
    },
    'crane-5'() {
      const p = at(L, 148, 62), r = at(R, 148, 62);
      return shape([p(0, TIP), p(K, H), p(-K, H)], UNDER) + shape(base(p), TOP) + line(p(0, 1), p(K, H)) + line(p(0, 1), p(-K, H)) + line(p(-K, H), p(K, H)) + arrow(p(0, .85), p(0, TIP + .1), 0)
        + shape(bird(r), TOP) + line(r(-K, H), r(K, H), false) + line(r(0, H), r(0, 1), false) + words(R + 52, 176, 'two legs') + both(['Turn it over. Do the', 'same on this side'], ['The bird base: long,', 'with two legs']);
    },
    'crane-6'() {
      const p = at(L, 148, 62), r = at(R, 148, 62);
      return shape(bird(p), TOP) + line(p(0, H), p(0, 1), false) + line(p(0, 1), p(NX, NY)) + line(p(0, 1), p(-NX, NY)) + arrow(p(-.74, .1), p(-.04, .1), -10) + arrow(p(.74, .1), p(.04, .1), 10)
        + shape(thin(r), TOP) + line(r(0, H), r(0, 1), false) + both(['Lower edges in to the', 'slit, front and back'], ['Two thin legs', 'below']);
    },
    'crane-7'() {
      const p = at(L, 140, 62), r = at(R, 140, 62), limb = s => [r(0, .02), r(s * NX, NY + .12), r(s * 1.18, -1.42)];
      return shape(thin(p), TOP) + line(p(0, H), p(0, 1), false) + arrow(p(-.1, .8), p(-1.05, -.9), 34) + arrow(p(.1, .8), p(1.05, -.9), -34)
        + shape(limb(1), FLAP) + shape([r(0, .02), r(-NX, NY + .12), r(-1.0, -1.3), r(-1.42, -1.02), r(-1.02, -1.02)], FLAP) + shape([r(0, TIP), r(NX, NY), r(0, .02), r(-NX, NY)], TOP)
        + words(R - 66, 48, 'head') + words(R + 68, 38, 'tail') + both(['Push each leg up', 'between its layers'], ['Neck and tail. Bend', 'the tip: the head']);
    },
    'crane-8'() {
      const bird8 = (x, y, wings) => { const r = at(x, y, 58); return shape([r(.1, .05), r(.42, -.6), r(1.25, -1.35)], FLAP) + shape([r(-.1, .05), r(-.42, -.6), r(-1.0, -1.3), r(-1.42, -1.0), r(-1.02, -1.0)], FLAP) + wings(r); };
      const p = at(L, 132, 58), r = at(R, 132, 58);
      return bird8(L, 132, s => shape([s(-.42, -.6), s(.42, -.6), s(0, .05)], UNDER) + shape([s(0, TIP + .1), s(.42, -.6), s(-.42, -.6)], TOP)) + arrow(p(.06, -1.45), p(.16, .75), -46)
        + bird8(R, 132, s => shape([s(-.36, -.62), s(.42, -.62), s(.9, -1.5)], UNDER) + shape([s(-.42, -.6), s(.42, -.6), s(.3, .1), s(-.3, .1)], FLAP) + shape([s(-.42, -.6), s(.42, -.6), s(-.35, .85)], TOP))
        + arrow(r(-.7, .35), r(-1.45, .35)) + arrow(r(.7, .35), r(1.45, .35)) + both(['One wing down in', 'front, one behind'], ['Pull neck and tail', 'gently: it opens']);
    },
  };
  const svg = (name, alt) => (Object.hasOwn(ART, name) ? `<svg class="art fold" viewBox="0 0 360 264" role="img" aria-label="${String(alt).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}">${ART[name]()}</svg>` : '');
  const api = { svg, names: Object.keys(ART), corners: { K, H, TIP, NX, NY } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Fold = api;
})(typeof window !== 'undefined' ? window : globalThis);
