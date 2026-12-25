// The "Draw it" pictures of the Roux course. Code draws every square from a real cube state, so a label can not
// disagree with its colours. tests/art.test.js checks what the words on them say.
(function (root) {
  const C = typeof require !== 'undefined' ? require('./cube.js') : root.Cube;
  const R = typeof require !== 'undefined' ? require('./roux.js') : root.Roux;
  const S = C.solved(), W = 360, GREY = C.GREY, INK = '#0a2100', PINK = '#ff6b9d', GREEN = '#6ce600';
  const after = alg => C.run(S, C.invert(alg));   // the cube that alg solves

  // ---------- reading the cube ----------
  // For each face, looked at straight on: the way out, the way right and the way down.
  const VIEW = {
    F: [[0, 0, 1], [1, 0, 0], [0, -1, 0]], B: [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
    R: [[1, 0, 0], [0, 0, -1], [0, -1, 0]], L: [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    U: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  };
  const sticker = (s, p, n) => s.find(k => k.p.join() === p.join() && k.n.join() === n.join());
  // The sticker in column c, row r of face f. side turns to the sticker round the corner: 'top', 'bottom', 'left', 'right'.
  function at(s, f, c, r, side) {
    const [n, x, y] = VIEW[f], p = n.map((v, i) => v + x[i] * (c - 1) + y[i] * (r - 1));
    const turn = { top: y.map(v => -v), bottom: y, left: x.map(v => -v), right: x }[side];
    return sticker(s, p, turn || n);
  }

  // ---------- pens ----------
  const text = (x, y, words, { size = 16, fill = '#f4ecf1', anchor = 'middle' } = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${words}</text>`;
  const box = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) * .14}" fill="${fill}"${extra}/>`;
  function arrow(x1, y1, x2, y2, color = PINK, wide = 7) {
    const a = Math.atan2(y2 - y1, x2 - x1), h = wide * 2.2, f = v => v.toFixed(1);
    const tip = d => `${f(x2 - h * Math.cos(a) + d * h * .65 * Math.sin(a))},${f(y2 - h * Math.sin(a) - d * h * .65 * Math.cos(a))}`;
    return `<line x1="${x1}" y1="${y1}" x2="${f(x2 - h * .7 * Math.cos(a))}" y2="${f(y2 - h * .7 * Math.sin(a))}" stroke="${color}" stroke-width="${wide}" stroke-linecap="round"/><polygon points="${x2},${y2} ${tip(1)} ${tip(-1)}" fill="${color}"/>`;
  }
  const tiles = (moves, cx, y, w = 40) => C.parse(moves).map((m, i, all) => {
    const x = cx - (all.length * (w + 4) - 4) / 2 + i * (w + 4);
    return box(x, y, w, 32, '#453c46') + text(x + w / 2, y + 22, m, { size: 18 });
  }).join('');
  // One face seen straight on, at x, y with squares of size c. sides adds the stickers round the edge as thin bars.
  function face(x, y, c, f, { state = S, keep = 'all', paint, sides = [], ring } = {}) {
    const color = k => paint ? paint(k) : C.KEEP[keep](k) ? C.HEX[k.c] : GREY, t = c * .34;
    let out = `<g data-face="${f}">` + box(x - 3, y - 3, c * 3 + 6, c * 3 + 6, '#0b0d0c');
    const put = (k, X, Y, w, h) => { const fill = color(k); out += box(X + 1.5, Y + 1.5, w - 3, h - 3, fill, ` data-c="${fill === GREY ? '.' : k.c}"`); };
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) put(at(state, f, q, r), x + q * c, y + r * c, c, c);
    for (const side of sides) for (let i = 0; i < 3; i++) {
      if (side === 'top') put(at(state, f, i, 0, side), x + i * c, y - t - 6, c, t);
      if (side === 'bottom') put(at(state, f, i, 2, side), x + i * c, y + 3 * c + 6, c, t);
      if (side === 'left') put(at(state, f, 0, i, side), x - t - 6, y + i * c, t, c);
      if (side === 'right') put(at(state, f, 2, i, side), x + 3 * c + 6, y + i * c, t, c);
    }
    if (ring) for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) if (ring(at(state, f, q, r))) out += box(x + q * c + 4, y + r * c + 4, c - 8, c - 8, 'none', ` stroke="#fff" stroke-width="4" stroke-dasharray="7 4"`);
    return out + '</g>';
  }
  // From above, front at the bottom, with the side stickers round it.
  const top = (x, y, c, opts) => face(x, y, c, 'U', { sides: ['top', 'bottom', 'left', 'right'], ...opts });
  const mini = (x, y, w, opts, state = S) => C.svg(state, opts).replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${w * 1.1}" `);
  const only = (yes, no) => k => C.KEEP[yes](k) && !C.KEEP[no](k);

  // The middle slice on its own, seen from the left: back on the left, front on the right.
  function slice(x, y, c, state, show) {
    let out = box(x, y, c * 3, c * 3, '#0b0d0c');
    const t = c * .5, put = (p, n, X, Y, w, h) => { const k = sticker(state, p, n), on = show(k); out += box(X + 1.5, Y + 1.5, w - 3, h - 3, on ? C.HEX[k.c] : GREY, ` data-c="${on ? k.c : '.'}"`); };
    for (let i = 0; i < 3; i++) {
      put([0, 1, i - 1], [0, 1, 0], x + i * c, y - t - 2, c, t);
      put([0, -1, i - 1], [0, -1, 0], x + i * c, y + c * 3 + 2, c, t);
      put([0, 1 - i, -1], [0, 0, -1], x - t - 2, y + i * c, t, c);
      put([0, 1 - i, 1], [0, 0, 1], x + c * 3 + 2, y + i * c, t, c);
    }
    // A dashed line round the two stickers that make one edge piece.
    for (const [ny, nz] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) if (show(sticker(state, [0, ny, nz], [0, ny, 0])))
      out += box(nz < 0 ? x - t - 6 : x + c * 2 - 1, ny > 0 ? y - t - 6 : y + c * 2 - 1, c + t + 7, c + t + 7, 'none', ' data-piece="edge" stroke="#fff" stroke-width="2.5" stroke-dasharray="6 4"');
    return out + text(x + c * 1.5, y + c * 1.5 + 6, 'middle slice', { size: 14 });
  }
  // The six edges: the four on top as seen from above, and the two underneath.
  const SPOT = { UB: [0, 1, -1], UL: [-1, 1, 0], UR: [1, 1, 0], UF: [0, 1, 1], DF: [0, -1, 1], DB: [0, -1, -1] };
  function six(y, fill, mark = () => '') {
    const c = 50, x = 40, cell = { UB: [1, 0], UL: [0, 1], UR: [2, 1], UF: [1, 2] };
    let out = text(x + c * 1.5, y, 'On top') + text(280, y, 'Underneath') + box(x - 3, y + 11, c * 3 + 6, c * 3 + 6, '#0b0d0c');
    const put = (name, X, Y) => {
      const n = SPOT[name], k = sticker(S, n, [0, n[1], 0]);
      out += box(X + 2, Y + 2, c - 4, c - 4, fill(name, k), ` data-spot="${name}"`) + mark(name, X + c / 2, Y + c / 2);
    };
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) out += box(x + q * c + 2, y + 14 + r * c + 2, c - 4, c - 4, GREY);
    for (const [name, [q, r]] of Object.entries(cell)) put(name, x + q * c, y + 14 + r * c);
    put('DF', 222, y + 40); put('DB', 286, y + 40);
    return out + text(247, y + 108, 'front') + text(311, y + 108, 'back') + text(x + c * 1.5, y + c * 3 + 38, 'front', { size: 15 });
  }
  const edgeColor = (state, name) => { const n = SPOT[name]; return sticker(state, n, [0, n[1], 0]).c; };
  const flips = state => six(20,
    name => C.HEX[edgeColor(state, name)],
    (name, x, y) => text(x, y + 9, 'YW'.includes(edgeColor(state, name)) ? '✓' : '✗', { size: 27, fill: 'BRG'.includes(edgeColor(state, name)) ? '#fff' : INK }));

  // ---------- the pictures ----------
  const BOTH = R.JPERM + " U'";
  const ART = {
    grip() {
      const c = 26, F = (x, y, k, name, hue, light) => {
        const centre = sticker(S, VIEW_OF[k], VIEW_OF[k]);
        let out = '';
        for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) out += box(x + q * c + 1, y + r * c + 1, c - 2, c - 2, C.HEX[centre.c], ` data-c="${centre.c}"`);
        const word = (dy, words, size) => `<text x="${x + c * 1.5}" y="${y + c * 1.5 + dy}" font-size="${size}" text-anchor="middle" fill="${light ? '#fff' : INK}" stroke="${C.HEX[centre.c]}" stroke-width="6" paint-order="stroke">${words}</text>`;
        return `<g data-face="${k}">${out}${word(-1, name, 17)}${word(18, hue, 16)}</g>`;
      };
      return [316, F(100, 6, 'U', 'TOP', 'yellow') + F(18, 88, 'L', 'LEFT', 'red', true) + F(100, 88, 'F', 'FRONT', 'green') + F(182, 88, 'R', 'RIGHT', 'orange') + F(264, 88, 'B', 'BACK', 'blue', true) + F(100, 170, 'D', 'BOTTOM', 'white')
        + text(W / 2, 278, 'Green looks at you.') + text(W / 2, 300, 'Red is your left hand, orange your right.')];
    },
    brick() {
      return [318, text(145, 22, 'The RED side') + face(40, 36, 70, 'L', { keep: 'left' })
        + text(305, 77, 'top row:') + text(305, 97, 'skip it')
        + arrow(270, 113, 270, 242) + arrow(270, 242, 270, 113) + text(318, 183, '2 tall', { size: 18 })
        + arrow(42, 260, 248, 260) + arrow(248, 260, 42, 260) + text(145, 287, '3 long', { size: 18 }) + text(W / 2, 312, 'and 1 layer wide: your brick')];
    },
    middle() {
      return [280, text(130, 22, 'The RED side') + face(34, 36, 64, 'L', { keep: 'spineL', sides: ['bottom'] })
        + arrow(268, 132, 165, 132, '#fff', 4) + text(272, 137, 'red centre', { anchor: 'start' })
        + arrow(268, 196, 165, 196, '#fff', 4) + text(272, 191, 'red-white', { anchor: 'start' }) + text(272, 210, 'edge', { anchor: 'start' })
        + text(W / 2, 272, 'White faces DOWN (the thin bar).')];
    },
    backpair: () => pairPicture('L', 'backL', 'spineL', 'left', 'back pair', 'back', 'front'),
    frontpair: () => pairPicture('L', 'left', 'backL', 'right', 'front pair', 'back', 'front'),
    backpairR: () => pairPicture('R', 'backR', 'spineR', 'right', 'back pair', 'front', 'back'),
    frontpairR: () => pairPicture('R', 'blocks', 'backR', 'left', 'front pair', 'front', 'back'),
    order() {
      const step = (x, keep, before, name, what) => face(x, 56, 32, 'L', { keep, ring: before && only(keep, before) }) + text(x + 48, 180, name, { size: 17 }) + text(x + 48, 201, what, { size: 17 });
      return [216, text(W / 2, 24, 'Your goal, on the RED side', { size: 18 })
        + step(8, 'spineL', null, '1. middle', 'edge') + step(132, 'backL', 'spineL', '2. back', 'pair') + step(256, 'left', 'backL', '3. front', 'pair')
        + arrow(109, 104, 127, 104, PINK, 5) + arrow(233, 104, 251, 104, PINK, 5)];
    },
    safe() {
      const cube = (m, x, y, safe) => {
        const moved = k => { const now = C.move([k], m)[0]; return now.p.join() + now.n.join() !== k.p.join() + k.n.join() || (k.p.filter(Boolean).length === 1 && inLayer(k, m)); };
        return `<g data-move="${m}">${mini(x, y, 78, { paint: k => moved(k) ? safe ? GREEN : PINK : GREY, label: `${m} turns the coloured part` })}${text(x + 39, y + 106, m, { size: 20 })}</g>`;
      };
      return [306, text(W / 2, 20, 'SAFE: the left brick stays', { size: 18, fill: GREEN }) + ['R', 'r', 'M', 'U'].map((m, i) => cube(m, 9 + i * 88, 30, true)).join('')
        + text(W / 2, 172, 'DANGER: they break it', { size: 18, fill: PINK }) + ['L', 'F', 'B', 'D'].map((m, i) => cube(m, 9 + i * 88, 182, false)).join('')];
    },
    rm() {
      const one = (x, m, words) => {
        const to = C.move(S, m), went = c => to.find(k => k.home === at(S, 'F', c, 1).home);
        const movedCols = [0, 1, 2].filter(c => went(c).n.join() !== '0,0,1');
        let out = text(x + 72, 24, m, { size: 24 }) + face(x, 38, 48, 'F', { paint: k => movedCols.includes(k.p[0] + 1) && k.n[2] === 1 ? GREEN : GREY });
        for (const c of movedCols) { const up = went(c).p[1] > 0, X = x + c * 48 + 24; out += `<g data-arrow="${m} ${c} ${up ? 'up' : 'down'}">${up ? arrow(X, 168, X, 52, INK, 8) : arrow(X, 52, X, 168, INK, 8)}</g>`; }
        return out + text(x + 72, 208, words[0]) + text(x + 72, 229, words[1]);
      };
      return [240, one(20, 'M', ['middle slice', 'goes DOWN']) + one(196, 'r', ['middle + right', 'go UP'])];
    },
    orange() {
      const one = (x, state, side, words) => face(x, 52, 40, 'R', { state, keep: 'spineR', sides: [side] }) + text(x + 60, 208, words[0]) + text(x + 60, 229, words[1]);
      return [240, text(W / 2, 22, 'The ORANGE side') + one(22, after('R2'), 'top', ['edge on top,', 'white UP']) + one(218, S, 'bottom', ['edge underneath,', 'white DOWN'])
        + arrow(154, 112, 206, 112) + text(180, 96, 'R2', { size: 22 })];
    },
    twoblocks() {
      const one = (x, f, name) => face(x, 58, 32, f, { keep: 'blocks' }) + text(x + 48, 180, name, { size: 17 });
      return [240, text(W / 2, 24, 'Your goal: two bricks', { size: 18 }) + one(12, 'L', 'LEFT side') + one(132, 'F', 'FRONT') + one(252, 'R', 'RIGHT side')
        + text(W / 2, 208, 'Each brick: middle, back, front.') + text(W / 2, 230, 'For the right one: only R, r, M, U.')];
    },
    corners() {
      const c = 60, x = 90, y = 50;
      let out = text(W / 2, 22, 'From above') + top(x, y, c, { paint: () => GREY });
      for (const [q, r] of [[0, 0], [2, 0], [0, 2], [2, 2]]) out += box(x + q * c + 4, y + r * c + 4, c - 8, c - 8, '#ffd600') + text(x + q * c + c / 2, y + r * c + c / 2 + 11, '?', { size: 32, fill: INK });
      return [306, out + text(W / 2, 272, 'Only these four: how many') + text(W / 2, 294, 'have yellow facing up?')];
    },
    sune() {
      const picks = R.lessons[2].steps[1].pick.options.slice(0, 3), words = [['yellow', 'on LEFT'], ['yellow', 'on TOP'], ['yellow', 'facing YOU']];
      let out = text(W / 2, 20, 'Turn the top until the CIRCLED corner') + text(W / 2, 40, '(front left) looks like this:');
      picks.forEach((o, i) => {
        const x = 26 + i * 118, y = 92, state = o.cube.start === undefined ? after(o.cube.alg) : C.run(S, o.cube.start);
        out += text(x + 36, 68, `${i} yellow`, { size: 17 }) + top(x, y, 24, { state, keep: 'hats' }) + `<circle cx="${x + 12}" cy="${y + 60}" r="19" fill="none" stroke="#fff" stroke-width="3"/>`
          + text(x + 36, 198, words[i][0]) + text(x + 36, 218, words[i][1]);
      });
      return [290, out + text(W / 2, 248, 'Then do Sune:') + tiles(R.SUNE, W / 2, 256)];
    },
    pair() {
      const state = after(BOTH), corner = (f, c) => at(state, f, c, 0).c, same = f => corner(f, 0) === corner(f, 2);
      const yes = ['L', 'F', 'R', 'B'].find(same), no = ['F', 'R', 'B', 'L'].find(f => !same(f));
      const one = (x, f, words, hue) => face(x, 40, 44, f, { state, keep: 'corners' }) + `<g data-pair="${same(f)}">${box(x, 40, 44, 44, 'none', ` stroke="#fff" stroke-width="4"`)}${box(x + 88, 40, 44, 44, 'none', ` stroke="#fff" stroke-width="4"`)}</g>`
        + text(x + 66, 200, words[0], { size: 18, fill: hue }) + text(x + 66, 222, words[1]);
      return [236, text(W / 2, 22, 'Look at one side at a time') + one(24, yes, ['PAIR!', 'same colour'], GREEN) + one(204, no, ['No pair', 'two colours'], PINK)];
    },
    swap() {
      const state = after(BOTH), m = C.parse(R.JPERM), bite = (a, b) => m.slice(a, b).join(' ');
      return [362, text(W / 2, 20, 'Pair on the LEFT. The right two trade places.') + top(105, 48, 50, { state, keep: 'corners' })
        + box(85, 46, 22, 154, 'none', ` stroke="#fff" stroke-width="3"`) + text(46, 128, 'pair', { size: 18 })
        + arrow(230, 90, 230, 156, INK, 9) + arrow(230, 156, 230, 90, INK, 9)
        + tiles(bite(0, 4), W / 2, 228) + tiles(bite(4, 8), W / 2, 268) + tiles(bite(8), W / 2, 308) + text(W / 2, 358, 'Three bites, one after the other.')];
    },
    lineup() {
      const one = (x, state, words, hue) => face(x, 36, 42, 'F', { state, keep: 'corners' }) + text(x + 63, 190, words[0], { size: 17, fill: hue }) + text(x + 63, 212, words[1], { size: 15 });
      return [226, text(W / 2, 20, 'Turn only the TOP layer') + one(18, after("U'"), ['Not yet', 'colours clash'], PINK) + one(216, S, ['CLICK!', 'each over its own'], GREEN) + arrow(158, 57, 202, 57)];
    },
    castle() {
      const one = (x, y, words, pic) => pic + text(x + 80, y + 134, words, { size: 17 });
      return [334, text(W / 2, 20, 'Your goal, one stage at a time') + `<g transform="translate(0 28)">` + one(10, 0, '1. two bricks', mini(40, 4, 100, { keep: 'blocks' })) + one(190, 0, '2. yellow hats up', mini(220, 4, 100, { keep: 'hats' }))
        + one(10, 156, '3. pair left, swap', top(58, 178, 24, { state: after(BOTH), keep: 'corners' }) + arrow(118, 190, 118, 238, INK, 5) + arrow(118, 238, 118, 190, INK, 5))
        + one(190, 156, '4. line up the top', mini(220, 158, 100, { keep: 'corners' })) + '</g>'];
    },
    six() {
      return [232, six(20, () => PINK, (n, x, y) => text(x, y + 8, '?', { size: 24, fill: INK }))
        + text(W / 2, 228, 'Six edges left: 4 on top, 2 underneath.')];
    },
    goodbad() {
      return [262, flips(after("U M' U M")) + text(W / 2, 232, '✓ yellow or white = GOOD', { size: 17, fill: GREEN }) + text(W / 2, 256, '✗ any other colour = FLIPPED', { size: 17, fill: PINK })];
    },
    arrowcase() {
      return [306, flips(after('M U M')) + text(W / 2, 232, '3 flipped on top make an ARROW.') + text(W / 2, 253, 'Tip at the BACK + 1 underneath at back:') + tiles('M U M', W / 2, 268)];
    },
    hide() {
      const state = after("M2 U'"), show = k => !!C.home(k)[0];
      const name = z => sticker(state, [0, -1, z], [0, 0, z]).c === 'R' ? 'red-yellow' : 'orange-yellow';
      return [278, text(W / 2, 20, 'The goal. Cut open, seen from the left.') + slice(126, 62, 36, state, show)
        + text(56, 110, 'back') + text(304, 110, 'front') + text(52, 176, name(-1), { size: 14 }) + text(308, 176, name(1), { size: 14 })
        + text(W / 2, 224, 'Both twins hide UNDERNEATH:') + text(W / 2, 246, 'red-yellow and orange-yellow.') + text(W / 2, 268, 'Either order is fine.')];
    },
    surprise() {
      const start = after("M2 U'"), mid = C.run(start, 'M2'), show = k => !!C.home(k)[0];
      return [436, text(W / 2, 20, '1. Red edge bottom front?') + text(W / 2, 40, 'Turn the top: red corners to the BACK.') + top(141, 66, 26, { state: start, keep: 'corners' })
        + text(W / 2, 172, 'front', { size: 15 })
        + text(W / 2, 204, '2. M2: both twins fly up') + slice(36, 238, 30, start, show) + slice(234, 238, 30, mid, show) + arrow(154, 283, 210, 283) + text(182, 268, 'M2', { size: 20 })
        + text(W / 2, 380, '3. Turn the top until red is over red.') + text(W / 2, 402, 'The twins land left and right.') + text(W / 2, 424, 'SURPRISE!', { size: 20, fill: GREEN })];
    },
    zip() {
      return [268, text(90, 22, 'M: middle slice') + face(30, 36, 40, 'F', { paint: k => k.p[0] === 0 && k.n[2] === 1 ? GREEN : GREY }) + arrow(90, 44, 90, 148, INK, 8)
        + text(268, 22, 'U2: top, half turn') + top(220, 48, 32, { paint: k => k.n[1] === 1 ? '#8d8490' : GREY }) + `<path d="M243 96 a25 25 0 0 1 50 0" fill="none" stroke="${GREEN}" stroke-width="7"/>` + arrow(293, 93, 293, 116, GREEN)
        + tiles('M2 U2 M2', W / 2, 188) + text(W / 2, 244, 'M or M2, then U2, then M or M2 ...') + text(W / 2, 264, 'until everything is home.')];
    },
    full() {
      const one = (x, y, words, opts) => mini(x + 30, y, 100, opts) + text(x + 80, y + 134, words, { size: 17 });
      return [344, text(W / 2, 20, 'Your goal, one stage at a time') + `<g transform="translate(0 28)">` + one(10, 4, '1. left brick', { keep: 'left', view: 'left' }) + one(190, 4, '2. right brick', { keep: 'blocks' })
        + one(10, 162, '3. top corners', { keep: 'corners' }) + one(190, 162, '4. last six edges', { keep: 'all' }) + '</g>'];
    },
  };
  // A pair goes into its brick: the new squares are ringed, the thin bars show the bottom and the end of the brick.
  function pairPicture(f, keep, before, end, name, leftWord, rightWord) {
    const side = f === 'L' ? 'RED' : 'ORANGE', hue = { back: 'blue', front: 'green' }[end === 'left' ? leftWord : rightWord];
    const x = 90, c = 60;
    return [328, text(W / 2, 22, `The ${side} side: add the ${name}`, { size: 18 }) + face(x, 40, c, f, { keep, sides: ['bottom', end], ring: only(keep, before) })
      + text(x - 16, 270, `← ${leftWord}`, { size: 17 }) + text(x + 3 * c + 16, 270, `${rightWord} →`, { size: 17 })
      + text(W / 2, 297, 'The ringed squares are new.') + text(W / 2, 319, `Thin bars: white down, ${hue} ${hue === 'blue' ? 'behind' : 'in front'}.`)];
  }
  const VIEW_OF = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
  // A centre stays where it is when its own layer turns, but it is part of that layer.
  const inLayer = (k, m) => k.n.join() === { R: '1,0,0', L: '-1,0,0', U: '0,1,0', D: '0,-1,0', F: '0,0,1', B: '0,0,-1' }[m];

  const svg = (name, alt) => { const [h, body] = ART[name](); return `<svg class="art" viewBox="0 0 ${W} ${h}" role="img" aria-label="${String(alt).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}">${body}</svg>`; };
  const api = { svg, names: Object.keys(ART) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Art = api;
})(this);
