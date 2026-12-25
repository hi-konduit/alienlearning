// A small Rubik's cube: x = right, y = up, z = front. Yellow up, green front.
// Works in the browser (window.Cube) and in Node, so the tests prove the same code the page uses.
(function (root) {
  const COLORS = { U: 'Y', D: 'W', F: 'G', B: 'B', R: 'O', L: 'R' };
  // One clockwise quarter turn, seen from the positive end of the axis.
  const TURN = {
    x: ([x, y, z]) => [x, z, -y],
    y: ([x, y, z]) => [-z, y, x],
    z: ([x, y, z]) => [y, -x, z],
  };
  // axis, which layers move, how many clockwise quarter turns
  const MOVES = {
    R: ['x', [1], 1], L: ['x', [-1], 3], M: ['x', [0], 3], r: ['x', [0, 1], 1], l: ['x', [-1, 0], 3],
    U: ['y', [1], 1], D: ['y', [-1], 3], u: ['y', [0, 1], 1],
    F: ['z', [1], 1], B: ['z', [-1], 3], f: ['z', [0, 1], 1],
    x: ['x', [-1, 0, 1], 1], y: ['y', [-1, 0, 1], 1], z: ['z', [-1, 0, 1], 1],
  };
  const AXIS = { x: 0, y: 1, z: 2 };

  function solved() {
    const out = [];
    const faces = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };
    for (const f in faces) {
      const [a, s] = faces[f];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const p = [i, j]; p.splice(a, 0, s);
        const n = [0, 0, 0]; n[a] = s;
        out.push({ p, n, c: COLORS[f], home: p.join() + '|' + n.join() });
      }
    }
    return out;
  }
  function parse(alg) { return alg.replace(/[()]/g, ' ').trim().split(/\s+/).filter(Boolean); }
  function move(state, m) {
    const def = MOVES[m[0]];
    if (!def) throw new Error('Unknown move ' + m);
    let times = def[2] * (m.includes('2') ? 2 : 1) * (m.includes("'") ? 3 : 1) % 4;
    const ax = AXIS[def[0]], t = TURN[def[0]];
    return state.map(s => {
      if (!def[1].includes(s.p[ax])) return s;
      let p = s.p, n = s.n;
      for (let i = 0; i < times; i++) { p = t(p); n = t(n); }
      return { ...s, p, n };
    });
  }
  // Is this sticker in a layer that m turns? A centre in that layer stays in its place, and still counts.
  const turns = (k, m) => MOVES[m[0]][1].includes(k.p[AXIS[MOVES[m[0]][0]]]);
  const run = (state, alg) => parse(alg).reduce(move, state);
  const invert = alg => parse(alg).reverse().map(m => m.includes('2') ? m : m.includes("'") ? m[0] : m + "'").join(' ');

  // Which stickers get colour. Everything else is drawn grey.
  const home = s => s.home.split('|')[0].split(',').map(Number);
  const nz = p => p.filter(Boolean).length;
  const KEEP = {
    all: () => true,
    spineL: s => { const p = home(s); return p[0] === -1 && p[1] < 1 && p[2] === 0; },
    backL: s => { const p = home(s); return p[0] === -1 && p[1] < 1 && p[2] < 1; },
    left: s => { const p = home(s); return p[0] === -1 && p[1] < 1; },
    spineR: s => { const p = home(s); return p[1] < 1 && (p[0] === -1 || (p[0] === 1 && p[2] === 0)); },
    backR: s => { const p = home(s); return p[1] < 1 && (p[0] === -1 || (p[0] === 1 && p[2] < 1)); },
    blocks: s => { const p = home(s); return p[0] !== 0 && p[1] < 1; },
    hats: s => { const p = home(s); return p[0] !== 0 && (p[1] < 1 || (nz(p) === 3 && s.c === 'Y')); },
    sides: s => { const p = home(s); return p[0] !== 0; },
    corners: s => { const p = home(s); return p[0] !== 0 && (p[1] < 1 || nz(p) === 3); },
  };
  const HEX = { Y: '#ffd600', W: '#f7f7f2', G: '#12a150', B: '#2f6fed', O: '#ff7a1a', R: '#e0312f' };

  const GREY = '#454d49';

  // Isometric drawing. view 'right' shows F and R, 'left' shows L and F. paint picks each sticker's colour itself.
  function svg(state, { keep = 'all', view = 'right', label = 'Rubik’s cube', paint, sides } = {}) {
    let s = state.map(k => ({ ...k, fill: paint ? paint(k) : KEEP[keep](k) ? HEX[k.c] : GREY }));
    const spin = a => { s = s.map(k => ({ ...k, p: TURN[a](k.p), n: TURN[a](k.n) })); };
    if (view === 'left') for (let i = 0; i < 3; i++) spin('y');
    const P = (x, y, z) => [120 + (x - z) * 34, 100 + (x + z) * 19.6 - y * 39];
    const poly = (pts, fill) => `<polygon points="${pts.map(q => q.map(v => v.toFixed(1)).join()).join(' ')}" fill="${fill}"/>`;
    const parts = [poly([P(-1.5, 1.5, -1.5), P(1.5, 1.5, -1.5), P(1.5, -1.5, -1.5), P(1.5, -1.5, 1.5), P(-1.5, -1.5, 1.5), P(-1.5, 1.5, 1.5)], '#0b0d0c')];
    for (const k of s) {
      const a = k.n.findIndex(Boolean);
      if (k.n[a] !== 1) continue;
      const h = 0.44, [u, v] = [0, 1, 2].filter(i => i !== a);
      const pts = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([d, e]) => {
        const q = [...k.p]; q[a] = 1.5; q[u] += d; q[v] += e; return P(...q);
      });
      parts.push(poly(pts, k.fill));
    }
    // Which side is which, written on the three you can see.
    if (sides) for (const [x, y, name] of [[120, 47, 'TOP'], ...(view === 'left' ? [[69, 136, 'LEFT'], [171, 136, 'FRONT']] : [[69, 136, 'FRONT'], [171, 136, 'RIGHT']])])
      parts.push(`<text x="${x}" y="${y}" text-anchor="middle" font-size="19" font-weight="700" fill="#fff" stroke="#0a2100" stroke-width="5" paint-order="stroke">${name}</text>`);
    return `<svg viewBox="12 -20 216 238" role="img" aria-label="${label}">${parts.join('')}</svg>`;
  }
  const api = { solved, move, turns, run, parse, invert, svg, home, KEEP, HEX, GREY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Cube = api;
})(this);
