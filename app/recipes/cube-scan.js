// Recipe: show the camera all six sides of a real cube, then see where the Roux solve stands.
// run() is sent into the stage as text, so it uses nothing but `live`. The maths is in cubescan.js.
(() => {
  function run(live) {
    const { Cube: C, CubeScan: S } = live.lib, { HOLDS, NAMES } = S;
    const HOLD_MS = 900, CHANGED = 30, W = live.w, H = live.h;
    const SEEN = { Y: [250, 205, 20], W: [215, 218, 215], G: [15, 150, 70], B: [15, 75, 170], O: [240, 110, 20], R: [180, 30, 40] };
    const ORDER = ['Y', 'W', 'G', 'B', 'O', 'R'];
    const hex = c => C.HEX[c];
    let samples = [], fixed = {}, face = 0, mode = 'scan', cells = null, box = { x: .33, y: .2, w: .34, h: .6 }, steady = 0, last = null;
    let odd = '', back = false, touched = false, showAt = 0, result = null, state = null, taps = [];

    const cap = s => s[0].toUpperCase() + s.slice(1);
    const dist = (a, b) => { const x = S.feel(a), y = S.feel(b); return Math.hypot(...x.map((v, i) => v - y[i])); };
    // A first guess for one square, against the centres seen so far.
    const guess = (rgb, seen) => ORDER.reduce((best, c) => {
      const i = HOLDS.findIndex(h => h.front === c), ref = i < seen.length ? seen[i][4] : SEEN[c];
      const d = dist(rgb, ref);
      return d < best[1] ? [c, d] : best;
    }, ['W', Infinity])[0];
    const near = (a, b) => a.length && b && a.every((c, i) => Math.hypot(...c.map((v, k) => v - b[i][k])) < CHANGED);
    const letterAt = i => fixed[i] || guess(samples[i / 9 | 0][i % 9], samples);

    function buttons(list) {
      for (const n of ['Take this side', 'Next side', 'Scan this side again', 'Start over', 'I did these moves', 'Scan my cube again']) live.button(n, null);
      for (const [n, fn] of list) live.button(n, fn);
    }
    function ask() {
      mode = 'scan'; odd = ''; live.step(0, 'now');
      live.stat('Side', `${face + 1} of 6`);
      live.say(HOLDS[face].how);
      buttons([['Take this side', () => take(true)], ...(face ? [['Start over', over]] : [])]);
    }
    function over() { samples = []; fixed = {}; back = false; face = 0; last = null; state = null; result = null; ask(); }
    function take(anyway) {
      if (mode !== 'scan' || !cells) return;
      const want = HOLDS[face].front, middle = guess(cells[4], []);
      const close = middle === want || ('OR'.includes(middle) && 'OR'.includes(want));
      if (!close && !anyway) { odd = `I see ${NAMES[middle]} in the middle, but I want ${NAMES[want]}.`; return; }
      samples[face] = cells.map(c => [...c]); last = samples[face];
      for (let i = 0; i < 9; i++) delete fixed[face * 9 + i];
      mode = 'show'; odd = close ? '' : `The middle does not look ${NAMES[want]} to me. Check before you go on.`;
      touched = !close; showAt = performance.now();
      live.say('Got it! Tap a square if I read it wrong.');
      buttons([['Next side', next], ['Scan this side again', ask]]);
    }
    function next() {
      if (mode !== 'show') return;
      if (back) { back = false; face = 5; return check(); }  // one side scanned again: straight back to the check
      face++;
      if (face < 6) return ask();
      face = 5; check();
    }
    function check() {
      live.step(0, 'done'); live.step(1, 'now'); live.stat('Side', '6 of 6');
      const read = S.sortColours(samples, fixed);
      result = { ...S.build(read.letters), letters: read.letters, sure: read.sure };
      if (result.ok) { state = result.state; return view(); }
      mode = 'fix';
      live.say(result.why);
      buttons([['Start over', over]]);
    }
    function view() {
      mode = 'cube'; live.step(1, 'done'); live.step(2, 'now');
      const now = S.stage(state);
      live.stat('Stage', now.name);
      live.say(now.at === 4 && !now.moves ? 'Solved! Every piece is home!' : `${now.name}. ${now.note}`);
      buttons([...(now.moves ? [['I did these moves', () => { state = C.run(state, now.moves); view(); }]] : []), ['Scan my cube again', over]]);
      if (now.at === 4 && !now.moves) { live.step(2, 'done'); }
    }

    live.on('camera.grid', e => {
      cells = e.cells; steady = e.steady; if (e.box) box = e.box;
      if (mode !== 'scan') return;
      if (odd && !near(cells, last)) odd = '';
      if (steady >= HOLD_MS && !near(cells, last)) take(false);
    });
    live.tap(({ x, y }) => {
      const hit = taps.find(t => x >= t.x && x < t.x + t.s && y >= t.y && y < t.y + t.s);
      if (!hit) return;
      if (hit.side !== undefined) { // a centre in the net: scan that side again
        face = hit.side; last = null; back = true; return ask();
      }
      const i = hit.i, now = result && mode === 'fix' ? result.letters[i] : letterAt(i);
      fixed[i] = ORDER[(ORDER.indexOf(now) + 1) % 6]; touched = true;
      if (mode === 'fix') check();
    });
    // ---------- drawing ----------
    function words(g, text, x, y, size = 30, wide = W - 40, align = 'center') {
      g.font = `bold ${size}px sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
      const lines = [''];
      for (const w of String(text).split(' ')) {
        const tried = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
        if (g.measureText(tried).width > wide && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = tried;
      }
      g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.fillStyle = '#fff'; g.lineJoin = 'round';
      lines.forEach((l, n) => { g.strokeText(l, x, y + n * size * 1.2); g.fillText(l, x, y + n * size * 1.2); });
    }
    function square(g, x, y, s, fill, edge = '#111', thick = 4) {
      g.fillStyle = fill; g.fillRect(x, y, s, s); g.strokeStyle = edge; g.lineWidth = thick; g.strokeRect(x, y, s, s);
    }
    // How to hold it, as the camera should see it: the side facing the camera, and the side on top.
    function holding(g, x, y) {
      const h = HOLDS[face], s = 36;
      g.fillStyle = 'rgba(10,33,0,.85)'; g.fillRect(x - 16, y - 44, s * 3 + 32, s * 3 + 130);
      words(g, `${cap(NAMES[h.top])} on top`, x + s * 1.5, y - 22, 20, 160);
      g.fillStyle = hex(h.top); g.fillRect(x + 8, y - 4, s * 3 - 16, 14);
      for (let i = 0; i < 9; i++) square(g, x + i % 3 * s, y + 16 + (i / 3 | 0) * s, s, i === 4 ? hex(h.front) : '#5b635e');
      words(g, `${cap(NAMES[h.front])} faces the camera`, x + s * 1.5, y + 16 + s * 3 + 26, 20, 150);
    }
    function grid(g) {
      const x = box.x * W, y = box.y * H, w = box.w * W / 3, h = box.h * H / 3;
      g.strokeStyle = '#6ce600'; g.lineWidth = 4;
      for (let i = 0; i < 9; i++) g.strokeRect(x + i % 3 * w, y + (i / 3 | 0) * h, w, h);
      if (steady && !near(cells || [], last)) { g.fillStyle = '#6ce600'; g.fillRect(x, y + h * 3 + 8, w * 3 * Math.min(1, steady / HOLD_MS), 12); }
    }
    function swatches(g) {
      const s = 110, x0 = (W - s * 3) / 2, y0 = 90;
      g.fillStyle = 'rgba(10,33,0,.9)'; g.fillRect(x0 - 24, 16, s * 3 + 48, s * 3 + 100);
      words(g, 'What I read. Tap to fix.', W / 2, 50, 26, s * 3 + 30);
      for (let n = 0; n < 9; n++) {
        const i = face * 9 + n, x = x0 + n % 3 * s, y = y0 + (n / 3 | 0) * s, c = letterAt(i);
        square(g, x, y, s - 4, hex(c), fixed[i] ? '#fff' : '#111', fixed[i] ? 8 : 4);
        g.fillStyle = 'YW'.includes(c) ? '#111' : '#fff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(NAMES[c], x + s / 2 - 2, y + s / 2 - 2);
        if (n !== 4) taps.push({ x, y, s, i });
      }
    }
    // All six sides laid flat, in the order they were scanned: four around, then the yellow and the white side.
    function net(g) {
      g.fillStyle = 'rgba(10,33,0,.95)'; g.fillRect(0, 0, W, H);
      words(g, result.why, W / 2, 36, 26, W - 60);
      const s = 44, bad = new Set(result.bad);
      for (let f = 0; f < 6; f++) {
        const x0 = 72 + (f % 3) * 300, y0 = 116 + (f / 3 | 0) * 200;
        words(g, `${cap(NAMES[HOLDS[f].front])} side`, x0 + s * 1.5, y0 - 14, 20);
        for (let n = 0; n < 9; n++) {
          const i = f * 9 + n, x = x0 + n % 3 * s, y = y0 + 4 + (n / 3 | 0) * s;
          square(g, x, y, s - 4, hex(result.letters[i]));
          if (bad.has(i)) { g.strokeStyle = '#ff2d2d'; g.lineWidth = 7; g.strokeRect(x + 3, y + 3, s - 10, s - 10); }
          else if (result.sure[i] < .2 && n !== 4) words(g, '?', x + s / 2 - 2, y + s / 2 - 2, 24);
          taps.push(n === 4 ? { x, y, s, side: f } : { x, y, s, i });
        }
      }
      words(g, 'Tap a square to change its colour. Tap a middle square to scan that side again.', W / 2, H - 18, 20);
    }
    // The cube from a corner, drawn from the real places of the scan. side 1: top, front and right. -1: top, front and left.
    function solid(g, cx, cy, size, side, wanted) {
      const a = side * Math.PI / 4, b = .6;
      const turn = ([x, y, z]) => { const u = x * Math.cos(a) - z * Math.sin(a), d = x * Math.sin(a) + z * Math.cos(a); return [u, y * Math.cos(b) - d * Math.sin(b), y * Math.sin(b) + d * Math.cos(b)]; };
      for (const k of state) {
        if (turn(k.n)[2] <= .05) continue;
        const [i, j] = [0, 1, 2].filter(v => !k.n[v]), mine = wanted.has(k.home.split('|')[0]);
        g.beginPath();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], n) => {
          const p = k.p.map((c, at) => c + k.n[at] * .5); p[i] += u * .46; p[j] += v * .46;
          const [X, Y] = turn(p); g[n ? 'lineTo' : 'moveTo'](cx + X * size, cy - Y * size);
        });
        g.closePath();
        g.fillStyle = hex(k.c); g.globalAlpha = !wanted.size || mine || !k.n.some(Boolean) ? 1 : .35; g.fill(); g.globalAlpha = 1;
        g.strokeStyle = mine ? '#fff' : '#111'; g.lineWidth = mine ? 6 : 3; g.stroke();
      }
    }
    function cube(g) {
      const now = S.stage(state), wanted = new Set(now.next.filter(p => !p.done).map(p => p.home));
      g.fillStyle = 'rgba(10,33,0,.95)'; g.fillRect(0, 0, W, H);
      words(g, now.at === 4 && !now.moves ? 'Solved!' : `Now: ${now.name}`, W / 2, 30, 34);
      const list = now.next.length > 0, x = list ? [110, 370] : [260, 700];
      solid(g, x[0], list ? 210 : 230, list ? 58 : 80, -1, wanted);
      solid(g, x[1], list ? 210 : 230, list ? 58 : 80, 1, wanted);
      words(g, 'from the front left', x[0], list ? 370 : 420, 18);
      words(g, 'from the front right', x[1], list ? 370 : 420, 18);
      if (list) {
        words(g, 'Pieces for this block', 520, 90, 24, 420, 'left');
        now.next.forEach((p, n) => {
          words(g, `${p.done ? '✓ ' : ''}${cap(p.name)}`, 520, 132 + n * 66, 22, 420, 'left');
          words(g, p.where, 520, 158 + n * 66, 18, 420, 'left');
        });
        if (now.note) words(g, now.note, W / 2, H - 40, 24);
      } else {
        if (now.moves) words(g, now.moves, W / 2, 450, 52);
        if (now.note) words(g, now.note, W / 2, now.moves ? 500 : 480, 24);
      }
      if (list) words(g, 'Hold yellow up and green to the camera.', W / 2, H - 14, 18);
    }
    live.draw(g => {
      taps = [];
      if (mode === 'scan') {
        grid(g); holding(g, 30, 70);
        words(g, cells ? HOLDS[face].how : 'Waiting for the camera…', W / 2, H - 66, 26, W - 80);
        if (odd) words(g, odd, W / 2, 34, 26);
        else words(g, 'Fill the grid with one side and hold still.', W / 2, 34, 24);
      } else if (mode === 'show') {
        swatches(g);
        if (odd) words(g, odd, W / 2, H - 70, 24);
        const left = Math.ceil((6000 - (performance.now() - showAt)) / 1000);
        if (!touched) words(g, `Next side in ${Math.max(1, left)}…`, W / 2, H - 28, 24);
        if (!touched && left <= 0) next();
      } else if (mode === 'fix') net(g);
      else cube(g);
    });
    ask();
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'cube-scan', title: 'Scan my cube', blurb: 'Show all six sides. I find where you are in your Roux solve.', match: /cube|rubik|roux|3x3/i,
    plan: {
      title: 'Scan my cube', why: 'The camera reads the colours of your real cube, one side at a time.',
      needs: [{ kind: 'camera', streams: { 'camera.grid': { rows: 3, cols: 3 } }, why: 'to read the colours on your cube', must: true }],
      backdrop: 'camera', libs: ['cube', 'tables', 'cubescan'], safety: '',
      setup: 'Sit facing the camera with light on the cube, not behind it. Hold the cube in front of you so one side fills the grid. Start with yellow on top and green facing the camera.',
      steps: [
        { title: 'Show all six sides', say: 'Show me your cube! Yellow on top, green facing me.', do: 'Turn the whole cube as the picture shows. Do not turn a single layer.' },
        { title: 'Check what I read', say: 'Let me check the colours.', do: 'Fix any square I got wrong.' },
        { title: 'See where you are', say: 'Here is your cube!', do: 'Look for the outlined pieces, or do the moves I show.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
