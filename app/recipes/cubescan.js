// The maths of the cube scan: what each scanned side is, which colour each square is, whether that cube can exist,
// and where a Roux solve stands. Every place comes from cube.js, never from a guess. Node tests use the same file.
(function (root) {
  const node = typeof require !== 'undefined';
  const C = node ? require('../cube.js') : root.Cube;
  const L = node ? require('../lse.js') : root.LSE;
  const T = node ? require('../tables.js') : root.Tables;
  const S = C.solved();
  const NAMES = { Y: 'yellow', W: 'white', G: 'green', B: 'blue', O: 'orange', R: 'red' };

  // Held with yellow up and green to the camera, as in the course; then these whole-cube turns, one after another.
  // move: the turn from the start to this holding, in cube.js letters.
  const HOLDS = [
    { front: 'G', top: 'Y', move: '', how: 'Yellow on top. Green faces the camera.' },
    { front: 'O', top: 'Y', move: 'y', how: 'Keep yellow on top. Turn the whole cube a quarter, so orange faces the camera.' },
    { front: 'B', top: 'Y', move: 'y2', how: 'Same turn again. Keep yellow on top, so blue faces the camera.' },
    { front: 'R', top: 'Y', move: "y'", how: 'Same turn again. Keep yellow on top, so red faces the camera.' },
    { front: 'Y', top: 'B', move: "x'", how: 'Turn once more so green faces the camera. Then tip the top away from you: yellow faces the camera, blue is on top.' },
    { front: 'W', top: 'G', move: 'x', how: 'Tip the cube half way round, so white faces the camera and green is on top.' },
  ];
  const key = (p, n) => p.join() + '|' + n.join();
  // For each holding, the 9 places on the real cube that the camera sees, row by row, as an unmirrored camera shows them.
  const PLACES = HOLDS.map(h => {
    const turned = C.run(S, h.move);
    return Array.from({ length: 9 }, (_, i) => turned.find(k => k.p.join() === [i % 3 - 1, 1 - (i / 3 | 0), 1].join() && k.n.join() === '0,0,1').home);
  });

  // ---------- colours ----------
  // Each square as its share of red, green and blue, plus a little brightness (that is what parts white from yellow
  // the least and matters least: each side is lit differently). Shares stay put when the camera changes exposure.
  function feel([r, g, b]) {
    const s = r + g + b + 20;
    return [(r + 7) / s * 100, (g + 7) / s * 100, (b + 7) / s * 100, 1.5 * Math.sqrt(s)];
  }
  const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

  // Cheapest way to give each row one column (the Hungarian method). Gives the column of each row.
  function assign(cost) {
    const n = cost.length, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const min = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (c < min[j]) { min[j] = c; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const out = Array(n);
    for (let j = 1; j <= n; j++) out[p[j] - 1] = j - 1;
    return out;
  }
  // samples: 6 sides of 9 [r,g,b], in the order of HOLDS. Sorted against the six centres, nine of each colour, so no
  // fixed colour limits: warm light moves orange, red and yellow together, and their centres move with them.
  // fixed: { squareNumber: 'R' } for squares the learner set by hand. Gives 54 letters and how sure each one is (0..1).
  function sortColours(samples, fixed = {}) {
    const x = samples.flat().map(feel), letters = HOLDS.map(h => h.front), letter = Array(54), sure = Array(54).fill(1);
    const free = [];
    for (let i = 0; i < 54; i++) { if (i % 9 === 4) letter[i] = letters[i / 9 | 0]; else if (fixed[i]) letter[i] = fixed[i]; else free.push(i); }
    const room = letters.map(c => Math.max(0, 9 - letter.filter(v => v === c).length));
    let slots = room.flatMap((n, k) => Array(n).fill(k));
    let spare = slots.length - free.length;  // hand-set squares may have broken the nine of each
    while (slots.length < free.length) slots.push(slots.length % 6);
    let middle = letters.map((_, k) => x[k * 9 + 4]), got = [];
    for (let turn = 0; turn < 4; turn++) {
      const cost = free.map(i => slots.map(k => far(x[i], middle[k]) ** 2));
      while (spare > 0 && cost.length < slots.length) cost.push(slots.map(() => 0));
      got = assign(cost).slice(0, free.length).map(j => slots[j]);
      // A centre can carry a logo, so each colour is then judged by all its squares.
      middle = letters.map((_, k) => {
        const mine = [x[k * 9 + 4], x[k * 9 + 4], ...free.filter((i, n) => got[n] === k).map(i => x[i])];
        return mine[0].map((_, c) => mine.reduce((s, m) => s + m[c], 0) / mine.length);
      });
    }
    free.forEach((i, n) => {
      letter[i] = letters[got[n]];
      const mine = far(x[i], middle[got[n]]), next = Math.min(...middle.filter((_, k) => k !== got[n]).map(m => far(x[i], m)));
      sure[i] = Math.max(0, Math.min(1, (next - mine) / (next + 1e-6)));
    });
    return { letters: letter, sure };
  }

  // ---------- is it a real cube? ----------
  const PIECES = (() => {
    const out = new Map();
    for (const k of S) { const p = k.p.join(); out.set(p, [...(out.get(p) || []), k]); }
    return out;
  })();
  const size = p => p.filter(Boolean).length;
  const det = ([a, b, c]) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  function oddSwaps(order) {
    const seen = new Set(); let odd = 0;
    for (const start of order.keys()) {
      let k = start, long = 0;
      while (!seen.has(k)) { seen.add(k); k = order.get(k); long++; }
      if (long) odd ^= (long - 1) & 1;
    }
    return odd;
  }
  // colour: Map from 'p|n' to a colour letter, one per square. Gives a cube.js state, or what is wrong and where.
  function toState(colour) {
    const state = [], bad = [], used = new Map(), order = [new Map(), new Map()];
    let twist = 0, flip = 0;
    for (const [at, squares] of PIECES) {
      const places = squares.map(k => key(k.p, k.n)), seen = places.map(w => colour.get(w)), p = squares[0].p;
      if (size(p) < 2) { state.push({ ...squares[0], c: seen[0] }); continue; }
      const want = [...seen].sort().join();
      const real = [...PIECES].find(([, q]) => q.length === squares.length && q.map(k => k.c).sort().join() === want);
      if (!real || used.has(real[0])) { bad.push(...places, ...(used.get(real?.[0]) || [])); continue; }
      const homes = seen.map(c => real[1].find(k => k.c === c));
      // A corner seen in a mirror image order is no real corner.
      if (size(p) === 3 && det(squares.map(k => k.n)) !== det(homes.map(k => k.n))) { bad.push(...places); continue; }
      used.set(real[0], places);
      squares.forEach((k, i) => state.push({ p: k.p, n: k.n, c: seen[i], home: homes[i].home }));
      order[size(p) - 2].set(at, real[0]);
      // How the piece is turned: where its main colour points, against where a solved one would.
      const main = seen.findIndex(c => c === 'Y' || c === 'W'), other = seen.findIndex(c => c === 'G' || c === 'B');
      const i = main >= 0 ? main : other, n = squares[i].n;
      if (size(p) === 3) {
        // Its three faces in the same turning order everywhere, starting at top or bottom.
        const up = [0, p[1], 0], x = [p[0], 0, 0], z = [0, 0, p[2]], round = det([up, x, z]) > 0 ? [up, x, z] : [up, z, x];
        twist += round.findIndex(m => m.join() === n.join());
      } else {
        const face = p[1] ? 1 : 2;
        if (!n[face]) flip++;
      }
    }
    if (bad.length) return { ok: false, bad, why: 'Some squares make a piece that no cube has.' };
    if (twist % 3) return { ok: false, bad: [], why: 'One corner looks twisted. Check the corner squares, or twist it back on your cube.' };
    if (flip % 2) return { ok: false, bad: [], why: 'One edge looks flipped. Check the edge squares, or flip it back on your cube.' };
    if (oddSwaps(order[0]) !== oddSwaps(order[1])) return { ok: false, bad: [], why: 'Two pieces look swapped. Check the red and orange squares, or whether a piece was put back wrong.' };
    return { ok: true, bad: [], state };
  }
  // letters: 54, six sides row by row as the picture showed them. A mirrored picture has each row backwards;
  // a mirrored corner is not a real corner, so only the right way round gives a real cube.
  function build(letters) {
    const counts = Object.keys(NAMES).filter(c => letters.filter(v => v === c).length !== 9);
    const tries = [false, true].map(mirrored => {
      const at = i => PLACES[i / 9 | 0][mirrored ? (i / 3 | 0) % 3 * 3 + 2 - i % 3 : i % 9];
      const out = toState(new Map(letters.map((c, i) => [at(i), c])));
      const where = new Map(letters.map((_, i) => [at(i), i]));
      return { ...out, mirrored, bad: [...new Set(out.bad.map(w => where.get(w)))] };
    });
    const best = tries.find(t => t.ok) || tries.sort((a, b) => (a.bad.length || 0.5) - (b.bad.length || 0.5))[0];
    if (counts.length) return { ok: false, mirrored: best.mirrored, bad: best.bad, why: `There must be 9 of each colour. Check: ${counts.map(c => `${letters.filter(v => v === c).length} ${NAMES[c]}`).join(', ')}.` };
    return best;
  }

  // ---------- where the Roux solve stands ----------
  const homeAt = k => k.home.split('|')[0].split(',').map(Number);
  const atHome = k => k.p.join() + '|' + k.n.join() === k.home;
  const BLOCK = side => S.filter(k => k.p[0] === side && k.p[1] < 1 && size(k.p) > 1).reduce((m, k) => m.set(k.p.join(), [...(m.get(k.p.join()) || []), k.c]), new Map());
  const PIECE = colours => `${colours.map(c => NAMES[c]).join('-')} ${colours.length === 3 ? 'corner' : 'edge'}`;
  // "top, on the green and orange sides". Sides are named by their centre colour, so left and right can not be mixed up.
  function spot([x, y, z]) {
    const layer = y > 0 ? 'top layer' : y < 0 ? 'bottom layer' : 'middle layer';
    const sides = [z > 0 && 'green', z < 0 && 'blue', x > 0 && 'orange', x < 0 && 'red'].filter(Boolean);
    return `${layer}, ${sides.join(' and ')} side${sides.length > 1 ? 's' : ''}`;
  }
  // The pieces of one block: where each is now.
  function pieces(state, side) {
    return [...BLOCK(side)].map(([home, colours]) => {
      const mine = state.filter(k => k.home.startsWith(home + '|')), done = mine.every(atHome), at = mine[0].p;
      return { name: PIECE(colours), home, at: at.join(), done, where: done ? 'in place' : at.join() === home ? 'in its place, but turned' : spot(at) };
    });
  }
  const topCorners = s => s.filter(k => k.p[1] === 1 && size(k.p) === 3);
  const turns = ['', 'U', 'U2', "U'"];
  // The last six edges, with exact moves only from the tables (and the course's own M2 rule), each one checked.
  function sixEdges(state) {
    const line = turns.find(a => topCorners(C.run(state, a)).every(atHome));
    if (line) return { moves: line, why: 'First turn the top so the corners match the blocks.' };
    const checked = (moves, good, why) => moves !== undefined && good(C.run(state, moves)) ? { moves, why } : { moves: null, why: 'I have no sure moves for this one. Try the lesson for the last six edges.' };
    const bad = L.bad(state);
    if (bad.length || !L.centreOk(state)) return checked(T.flip[bad.join()], s => !L.bad(s).length && L.centreOk(s), `${bad.length} edges are flipped. These moves fix them.`);
    if (!L.sidesHome(state)) {
      if (L.sidesUnder(state)) {
        // The course's rule: red corners face away from the red-yellow edge, M2, then line up.
        const z = L.where(state, 'UL') === 'DF' ? -1 : 1;
        const first = turns.find(a => { const s = C.run(state, a); return [-1, 1].every(x => L.at(s, `${x},1,${z}`, `0,0,${z}`) === L.at(s, '-1,0,0', '-1,0,0')); });
        const last = first === undefined ? undefined : ['U', "U'"].find(a => L.sidesHome(C.run(state, `${first} M2 ${a}`)));
        return checked(last && `${first} M2 ${last}`.trim(), L.sidesHome, 'Send the two side edges up.');
      }
      const k = [L.where(state, 'UL'), L.where(state, 'UR')].sort().join();
      return checked(T.sides[k], L.sidesUnder, 'First hide the red-yellow and orange-yellow edges at the bottom.');
    }
    return checked(T.middle[L.middleKey(state)], L.solved, 'These finish the cube!');
  }
  function stage(state) {
    const left = pieces(state, -1), right = pieces(state, 1), l = left.every(p => p.done), r = right.every(p => p.done);
    if (!l) return { at: 0, name: 'First block', next: left, note: r ? 'Your right block is already built.' : '' };
    if (!r) return { at: 1, name: 'Second block', next: right, note: '' };
    const up = turns.find(a => topCorners(C.run(state, a)).every(atHome));
    if (up === undefined) {
      const yellow = topCorners(state).filter(k => k.c === 'Y' && k.n[1] === 1).length;
      return { at: 2, name: 'Top corners', next: [], note: yellow === 4 ? 'All four show yellow on top. Now get them into the right places.' : `${yellow} of 4 top corners show yellow on top. The lesson shows the moves.` };
    }
    if (turns.some(a => L.solved(C.run(state, a)))) {
      const last = turns.find(a => L.solved(C.run(state, a)));
      return { at: 4, name: 'Solved!', next: [], note: last ? 'Just turn the top to finish.' : 'Your cube is solved.', moves: last };
    }
    const six = sixEdges(state);
    return { at: 3, name: 'Last six edges', next: [], note: six.why, moves: six.moves };
  }

  const api = { HOLDS, PLACES, NAMES, sortColours, toState, build, stage, pieces, spot, feel };
  if (node) module.exports = api; else root.CubeScan = api;
})(this);
