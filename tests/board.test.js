// The chess helper and the Alien Gambit recipe: openings, taps, drawing and the whole lesson.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const chess = require('../app/tools/board.js');
const { Chess } = chess;

// A plain pen that records what is drawn: the same Proxy idea as tests/recipes.test.js.
function pen() {
  const got = { words: [], rects: 0, fills: 0, strokes: 0, arcs: 0, paths: 0 };
  const g = new Proxy({}, {
    get: (_, k) => k === 'fillText' ? (x, y) => got.words.push(String(x))
      : k === 'fillRect' || k === 'strokeRect' ? () => { got.rects++; }
      : k === 'fill' ? () => { got.fills++; } : k === 'stroke' ? () => { got.strokes++; }
      : k === 'arc' ? () => { got.arcs++; } : k === 'measureText' ? s => ({ width: String(s).length * 8 })
      : CALLS.includes(k) ? () => {} : undefined,
    set: () => true,
  });
  return { g, got };
}
// Actions a plain pen knows. Anything else (fillStyle, lineWidth...) is a value, so reading it gives undefined, not a function.
const CALLS = ['beginPath', 'moveTo', 'lineTo', 'bezierCurveTo', 'closePath', 'arc', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'save', 'restore'];
const P = (b, sq) => b.at(sq);
const tap = (b, sq) => { const p = P(b, sq); return b.tap(p.x, p.y); };
const moveTo = (b, ...sans) => { for (const s of sans) assert.ok(b.play(s), s); };
// The squares of a move in SAN on this board, found through chess.js.
const sanSquares = (b, san) => { const m = b.game.moves({ verbose: true }).find(x => x.san === san); assert.ok(m, san); return [m.from, m.to]; };

test('every opening is legal from the start and has a name, side, moves and idea', () => {
  assert.ok(chess.OPENINGS.length >= 12);
  for (const o of chess.OPENINGS) {
    assert.ok(o.name && ['white', 'black'].includes(o.side) && o.idea && o.moves.length);
    const game = new Chess();
    for (const san of o.moves) game.move(san);  // throws when a move is not legal
  }
  const alien = chess.opening('alien gambit');
  assert.equal(alien, chess.OPENINGS.find(o => o.name === 'Alien Gambit'));
  assert.deepEqual([...alien.moves], ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Ng5', 'h6', 'Nxf7', 'Kxf7', 'Nf3']);
  assert.equal(alien.side, 'white');
  assert.equal(chess.opening('QUEEN’S GAMBIT'), chess.OPENINGS.find(o => o.name === "Queen's Gambit"));
  assert.equal(chess.opening('the ruy lopez opening').name, 'Ruy Lopez');
  assert.equal(chess.opening('no such thing'), null);
  assert.equal(chess.opening(null), null);
});

test('the Alien Gambit leaves the black king on f7 after Kxf7', () => {
  const game = new Chess();
  for (const san of chess.opening('alien gambit').moves) game.move(san);
  const fen = game.fen(), [board, turn] = fen.split(' ');
  assert.equal(board, 'rnbq1b1r/pp2pkp1/2p2n1p/8/3P4/5N2/PPP2PPP/R1BQKB1R');
  assert.equal(game.get('f7').type, 'k'); assert.equal(game.get('f7').color, 'b');
  assert.equal(turn, 'b');  // Black to move next
});

test('tap: pick, move, illegal, outside and the wrong turn', () => {
  const b = chess.board();
  assert.equal(b.side, 'white');
  assert.deepEqual(tap(b, 'e2'), { type: 'picked', square: 'e2', move: null, why: '' });
  const r = tap(b, 'e4');
  assert.equal(r.type, 'moved'); assert.equal(r.move.san, 'e4'); assert.equal(r.move.from, 'e2'); assert.equal(r.move.to, 'e4');
  // Now Black is to move. A white piece gets a plain reason; a black piece can be picked.
  assert.equal(tap(b, 'd1').why, "It is Black's turn.");
  assert.equal(tap(b, 'e7').type, 'picked');
  assert.equal(tap(b, 'e5').type, 'moved');
  // A second own piece picks that one instead of being an illegal target.
  tap(b, 'b1');
  assert.equal(tap(b, 'g1').type, 'picked'); assert.equal(b.picked, 'g1');
  // A square the knight cannot reach is refused, in plain words, and the knight stays picked.
  const bad = tap(b, 'g4');
  assert.equal(bad.type, 'illegal'); assert.match(bad.why, /knight on g1 can't go to g4/); assert.ok(b.picked);
  // A knight may move to an empty square; now it is Black's turn, so White's knight cannot be picked.
  assert.equal(tap(b, 'f3').type, 'moved');
  assert.equal(tap(b, 'g1').type, 'illegal');
  // Outside the board and odd input: no throw, no move.
  for (const [x, y] of [[0, 0], [959, 539], [-5, -5], [NaN, 10], ['a', null], [undefined, undefined], [1e9, 1e9]]) {
    assert.equal(b.tap(x, y).type, 'none');
  }
  assert.equal(b.picked, null);
  assert.equal(b.game.history().length, 3);
});

test('a pinned piece cannot move, and the why says why', () => {
  // White king e1, white knight e2, black rook e8: the knight is pinned on the e-file.
  const b = chess.board({ fen: '4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1' });
  tap(b, 'e2');
  const r = tap(b, 'c3');
  assert.equal(r.type, 'illegal');
  assert.equal(r.why, 'That move would leave your king in check.');
  // A piece that simply does not go that way.
  const c = chess.board({ fen: '7k/8/8/8/8/8/4P3/4K3 w - - 0 1' });
  tap(c, 'e2');
  assert.equal(tap(c, 'e5').why, "The pawn on e2 can't go to e5.");
  // A pinned piece that does not leave the king in check can move along the pin.
  const d = chess.board({ fen: '4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1' });
  tap(d, 'e2'); assert.equal(tap(d, 'e4').type, 'moved');
});

test('a why in plain words: in check, not that way, and not your turn', () => {
  // Black rook on e8, White king on e1 with no piece between: White is in check.
  const b = chess.board({ fen: '4r2k/8/8/8/8/8/8/4K2R w - - 0 1' });
  tap(b, 'h1');
  const r = tap(b, 'h5');
  assert.equal(r.type, 'illegal'); assert.equal(r.why, 'Your king is in check. Deal with that first.');
  // A knight that simply does not go that way, named by its square.
  const c = chess.board({ fen: '7k/8/8/6N1/8/8/8/4K3 w - - 0 1' });
  tap(c, 'g5');
  assert.equal(tap(c, 'g8').why, "The knight on g5 can't go to g8.");
  // And the wrong turn, from the other side's point of view: a white piece right after White moved.
  const d = chess.board(); tap(d, 'e2'); tap(d, 'e4');
  assert.equal(tap(d, 'b1').why, "It is Black's turn.");
  // An empty square is no piece and no reason to do with turns.
  assert.equal(tap(d, 'e5').why, 'Pick one of your pieces first.');
});

test('a king may not walk into check', () => {
  const b = chess.board({ fen: '7k/5r2/8/8/8/8/8/4K3 w - - 0 1' });
  tap(b, 'e1');
  const r = tap(b, 'f2');
  assert.equal(r.type, 'illegal'); assert.equal(r.why, "Your king can't move into check.");
  assert.equal(tap(b, 'e2').type, 'moved');
});

test('x, y and square round trip on both sides', () => {
  for (const side of ['white', 'black']) {
    const b = chess.board({ side, x: 30, y: 30, size: 480 });
    for (let f = 0; f < 8; f++) for (let r = 1; r <= 8; r++) {
      const sq = 'abcdefgh'[f] + r, p = b.at(sq);
      assert.ok(p.x >= 30 && p.x <= 510 && p.y >= 30 && p.y <= 510, sq);
      assert.equal(b.square(p.x, p.y), sq);
      // Anywhere inside the same square, a little off the middle, still the same square.
      assert.equal(b.square(p.x - 20, p.y + 20), sq); assert.equal(b.square(p.x + 20, p.y - 20), sq);
    }
    // e4 is the same square whichever way round the board is, at the flipped spot on a black board.
    assert.equal(b.at('e4').x, side === 'black' ? 240 : 300); assert.equal(b.at('e4').y, side === 'black' ? 240 : 300);
    assert.equal(b.at('a8').x, side === 'black' ? 480 : 60); assert.equal(b.at('a8').y, side === 'black' ? 480 : 60);
    const lo = side === 'black' ? 'h1' : 'a8', hi = side === 'black' ? 'a8' : 'h1';
    assert.equal(b.square(30, 30), lo); assert.equal(b.square(509.9, 509.9), hi);
    assert.equal(b.square(30, 30.5), side === 'black' ? 'h1' : 'a8');
    assert.equal(b.square(30, 510), null);
    assert.equal(b.square(29, 100), null); assert.equal(b.square(510, 100), null);
    assert.equal(b.at('zz'), null);
  }
  // Turning the board round by hand.
  const b = chess.board(); b.side = 'black'; assert.equal(b.square(b.at('e4').x, b.at('e4').y), 'e4');
  assert.equal(b.square(b.x, b.y), 'h1');
});

test('a pawn reaching the last rank becomes a queen', () => {
  const b = chess.board({ fen: '7k/P7/8/8/8/8/8/7K w - - 0 1' });
  tap(b, 'a7');
  const r = tap(b, 'a8');
  assert.equal(r.type, 'moved'); assert.equal(r.move.promotion, 'q');
  assert.equal(b.game.get('a8').type, 'q'); assert.equal(b.game.get('a8').color, 'w');
});

test('play never throws, undo and load work, a bad fen gives false', () => {
  const b = chess.board();
  assert.equal(b.play('Nf6'), null);  // not White's move
  assert.equal(b.play('e9'), null); assert.equal(b.play(''), null); assert.equal(b.play(null), null); assert.equal(b.play(42), null); assert.equal(b.play({}), null);
  assert.equal(b.game.history().length, 0);
  assert.equal(b.play('e4').san, 'e4');
  assert.equal(b.play('e5').san, 'e5');
  assert.equal(b.undo().san, 'e5'); assert.equal(b.game.turn(), 'b');
  assert.equal(b.play('Nf6').san, 'Nf6');
  const before = b.game.fen();
  for (const bad of ['not a fen', '', null, 7, {}, '8/8/8/8/8/8/8/8 w - - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1']) assert.equal(b.load(bad), false);
  assert.equal(b.game.fen(), before);
  assert.equal(b.load('7k/P7/8/8/8/8/8/7K w - - 0 1'), true);
  assert.equal(b.game.get('a7').type, 'p');
  assert.deepEqual(chess.board({ fen: 'garbage' }).game.fen(), new Chess().fen());
});

test('draw runs on a plain pen, for both sides, with a picked piece, marks and arrows', () => {
  for (const side of ['white', 'black']) {
    const b = chess.board({ side }), { g, got } = pen();
    b.draw(g);
    assert.ok(got.rects >= 64, `squares drawn (${got.rects})`);
    assert.ok(got.fills >= 32, 'pieces filled');
    assert.ok(got.words.includes('a') && got.words.includes('8') && got.words.includes('h') && got.words.includes('1'), 'coordinates');
    b.mark(['f7', 'e4'], '#ff6b9d'); b.arrow('g5', 'f7');
    tap(b, 'g1');
    const n = got.fills, s = got.strokes;
    b.draw(g);
    assert.ok(got.fills > n + 16, 'dots for the legal targets');
    assert.ok(got.strokes > s + 16, 'pieces outlined');
    b.clear();
    assert.equal(b.picked, null);
  }
  // The recipe must draw something in the first frame, on the same kind of pen (it keeps its own pen).
  const r = recipe();
  r.load(recipes().find(x => x.id === 'alien-gambit').plan);
  r.draw(0);
  assert.ok(r.got.rects > 70 && r.got.fills > 30 && r.got.words.length > 5, `recipe first frame: ${r.got.rects}/${r.got.fills}/${r.got.words.length}`);
  assert.ok(r.got.said.length >= 1);
});

// The recipe, with a stand-in stage: a frame we call by hand and a clock we move by hand.
function recipe() {
  const got = { stat: {}, said: [], words: [], steps: [], buttons: [], done: [], sounds: [], finish: null }, buttons = {}, timers = [];
  let frame = () => {}, tapFn = null, id = 0;
  const g = new Proxy({}, { get: (_, k) => k === 'fillText' ? x => got.words.push(String(x))
    : k === 'fillRect' || k === 'strokeRect' ? () => { got.rects = (got.rects || 0) + 1; } : k === 'fill' ? () => { got.fills = (got.fills || 0) + 1; } : k === 'stroke' ? () => { got.strokes = (got.strokes || 0) + 1; }
    : k === 'measureText' ? s => ({ width: String(s).length * 8 }) : CALLS.includes(k) ? () => {} : undefined, set: () => true });
  // Like the stage's clock, this one keeps running by itself: every look at the time is a little later.
  const r = { got, buttons, timers, clock: { t: 0 } };
  const now = () => { r.clock.t += 1; return r.clock.t; };
  const live = { w: 960, h: 540, on: () => {}, draw: f => { frame = f; }, say: x => got.said.push(x), step: (i, k) => got.steps.push(i + ' ' + k),
    stat: (n, v) => { got.stat[n] = v; }, button: (n, f) => { got.buttons.push(n); buttons[n] = f; }, finish: x => { got.finish = x; }, tap: f => { tapFn = f; },
    play: (notes, opts) => got.sounds.push(notes), lib: { chess } };
  r.live = live;
  const ctx = vm.createContext({
    live, performance: { now },
    setTimeout: (f, ms) => { timers.push({ id: ++id, f, at: r.clock.t + ms }); return id; },
    clearTimeout: k => { const j = timers.findIndex(x => x.id === k); if (j >= 0) timers.splice(j, 1); },
    Path2D: class { moveTo() {} lineTo() {} bezierCurveTo() {} arc() {} closePath() {} },
  });
  r.load = plan => { vm.runInContext(plan.code, ctx); return r; };
  r.tap = (x, y) => { if (tapFn) tapFn({ x, y }); };
  r.draw = (t = r.clock.t) => { r.clock.t = t; got.words.length = 0; frame(g, t); };
  // Runs the timers that are due by this time. Time only moves when the test says so.
  r.runTimers = (t = r.clock.t) => { r.clock.t = t; const due = timers.filter(x => x.at <= t); for (const d of due) { const j = timers.indexOf(d); if (j >= 0) timers.splice(j, 1); d.f(); } };
  r.panel = () => got.words.join(' ');
  return r;
}
function recipes() {
  const ctx = { window: {} }; ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app/recipes/alien-gambit.js'), 'utf8'), ctx);
  return ctx.Recipes;
}
const SQ = sq => { const f = 'abcdefgh'.indexOf(sq[0]), r = +sq[1] - 1; return { x: 24 + (f + .5) * 60, y: 30 + (7 - r + .5) * 60 }; };  // the recipe's board: 480 px at (24, 30)
const move = (r, san) => {
  // The two squares of a SAN move, read from the board's own game by asking chess.js.
  const game = new Chess(r.gameFen), m = game.moves({ verbose: true }).find(x => x.san === san);
  assert.ok(m, `expected ${san} to be legal`);
  r.gameFen = m.after; assert.ok(game.move(m));
  const a = SQ(m.from), b = SQ(m.to); r.tap(a.x, a.y); r.tap(b.x, b.y);
};
// A recipe tap that only records the squares, so the test can see the board the recipe keeps.
function recipeWithBoard() {
  const r = recipe();
  r.gameFen = new Chess().fen();
  const wrap = boardFn => opts => {
    const b = boardFn(opts), tap = b.tap, play = b.play, undo = b.undo, load = b.load;
    r.board = b; r.game = b.game;
    b.tap = (x, y) => { const res = tap(x, y); r.gameFen = b.game.fen(); return res; };
    b.play = m => { const res = play(m); r.gameFen = b.game.fen(); return res; };
    b.undo = () => { const res = undo(); r.gameFen = b.game.fen(); return res; };
    b.load = f => { const res = load(f); r.gameFen = b.game.fen(); return res; };
    return b;
  };
  r.live.lib.chess = { ...chess, board: wrap(chess.board) };  // built by recipe(): the object the recipe's `live` sees
  return r;
}
const ALIEN = chess.opening('alien gambit').moves, WHITE = ALIEN.filter((_, k) => k % 2 === 0);

test('the alien gambit recipe keeps the plan shape', () => {
  const list = recipes(), r = list.find(x => x.id === 'alien-gambit');
  assert.ok(r);
  assert.equal(r.title, 'The Alien Gambit');
  assert.match('learn chess', r.match); assert.match('the alien gambit', r.match); assert.match('openings', r.match); assert.match('checkmate', r.match);
  assert.doesNotMatch('bake a cake', r.match);
  const p = r.plan;
  assert.deepEqual([p.needs, p.backdrop, p.libs, p.safety], [[], null, ['chess'], '']);
  assert.ok(p.title && p.why && p.setup);
  assert.ok(p.steps.length === 4 || p.steps.length === 5);
  for (const s of p.steps) assert.ok(s.title && s.say && s.do);
  assert.ok(p.code.length < 24000);
  assert.equal(r.plan.wait, undefined);
  assert.equal(r.plan.steps.filter(s => s.wait).length, 0);
});

test('the recipe plays from start to finish with taps', () => {
  const r = recipeWithBoard(), plan = recipes().find(x => x.id === 'alien-gambit').plan;
  r.load(plan);
  assert.deepEqual(r.got.buttons, ['Show me', 'Start again']);
  r.draw(0);
  assert.match(r.panel(), /STEP 1 OF 5/); assert.match(r.panel(), /Caro-Kann start/); assert.match(r.panel(), /e2, then e4/);
  // Two passes: the guided one, then the same line again from memory.
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) { assert.equal(r.game.history().length, 0, 'the board starts again for the memory pass'); assert.equal(r.got.stat['Step'], '5 of 5'); }
    for (let k = 0; k < WHITE.length; k++) {
      assert.equal(r.game.turn(), 'w');
      r.draw(r.clock.t += 700);
      if (pass === 1) assert.match(r.panel(), /From memory/);
      move(r, WHITE[k]);
      if (r.game.history().length === 0) r.gameFen = r.game.fen();  // the board was set up again (memory pass)
      else assert.equal(r.game.history().at(-1), WHITE[k], `White plays ${WHITE[k]}`);
      // Black does not answer at once: it waits about 600 ms. After the last Nf3 there is no answer.
      if (k < WHITE.length - 1) {
        assert.equal(r.game.turn(), 'b');
        r.draw(r.clock.t += 300); r.runTimers();
        assert.equal(r.game.turn(), 'b', 'still waiting');
        r.draw(r.clock.t += 400); r.runTimers();
        if (k < WHITE.length - 1) assert.equal(r.game.history().at(-1), ALIEN[2 * k + 1], `Black plays ${ALIEN[2 * k + 1]}`);
      }
    }
    if (pass === 0) { assert.equal(r.got.finish, null, 'the memory pass is still to come'); r.draw(r.clock.t += 2700); r.runTimers(); r.gameFen = r.game.fen(); continue; }  // the board was set up again
    assert.equal(r.game.history().join(' '), ALIEN.join(' '));
    assert.equal(r.game.get('f7').type, 'k'); assert.equal(r.game.get('f7').color, 'b');
  }
  assert.ok(r.got.finish, 'finish was called');
  assert.match(r.got.finish, /risky gambit/i); assert.match(r.got.finish, /engines do not fully trust it/i);
  assert.equal(r.got.steps.filter(s => s === '4 done').length, 1);
  // The panel walks through the steps in order: start, knight to g5, the sacrifice, Nf3, from memory.
  const now = r.got.steps.filter(s => s.endsWith(' now')).map(s => s.split(' ')[0]).join(' ');
  assert.equal(now, '0 1 2 3 4');
  assert.equal(r.got.stat['Step'], '5 of 5');
  assert.equal(r.got.stat['Wrong moves'], undefined);
  // Sounds: a click for each move and a chord for a right one.
  assert.ok(r.got.sounds.includes('click'));
  assert.ok(r.got.sounds.some(s => Array.isArray(s) && s.length === 3));
  // Taps after the end do nothing.
  r.draw(r.clock.t += 700); r.tap(...Object.values(SQ('e2'))); r.tap(...Object.values(SQ('e4')));
  assert.equal(r.game.history().length, ALIEN.length);
});

test('a wrong but legal move is taken back and the panel says what it misses', () => {
  const r = recipeWithBoard(), plan = recipes().find(x => x.id === 'alien-gambit').plan;
  r.load(plan); r.draw(0);
  move(r, 'd4');  // legal, but not the first move of the line
  assert.equal(r.game.history().length, 0, 'taken back');
  r.draw(r.clock.t += 700);
  assert.match(r.panel(), /not the one/); assert.match(r.panel(), /e4/);
  assert.equal(r.got.stat['Wrong moves'], '1');
  assert.equal(r.timers.length, 0, 'no answer from Black');
  // The right move now works, also after a standing pick is replaced.
  r.tap(...Object.values(SQ('g1'))); r.tap(...Object.values(SQ('f3')));  // another legal wrong move
  assert.equal(r.game.history().length, 0);
  move(r, 'e4');
  assert.equal(r.game.history().join(' '), 'e4');
  r.runTimers(r.clock.t + 700);
  assert.equal(r.game.history().join(' '), 'e4 c6');
  // Moving a piece that is not allowed gives the board's plain reason in the panel.
  r.draw(r.clock.t += 700);
  r.tap(...Object.values(SQ('e1'))); r.tap(...Object.values(SQ('e5')));
  r.draw(r.clock.t += 100);
  assert.match(r.panel(), /king on e1 can't go to e5/);
});

test('Show me and Start again work when pressed any time', () => {
  const r = recipeWithBoard(), plan = recipes().find(x => x.id === 'alien-gambit').plan;
  r.load(plan);
  r.buttons['Show me'](); r.draw(0);
  r.clock.t = 5000; r.buttons['Show me']();  // pressed a second time, long after: no crash
  move(r, 'e4'); r.runTimers(r.clock.t + 600); move(r, 'd4'); r.runTimers(r.clock.t + 700);
  r.buttons['Start again'](); r.gameFen = r.game.fen();  // the test's own note of the position follows the restart
  assert.equal(r.game.history().length, 0);
  r.draw(r.clock.t + 10); assert.match(r.panel(), /STEP 1 OF 5/);
  r.runTimers(r.clock.t + 5000);  // a timer from before the restart never fires a stray answer
  assert.equal(r.game.history().length, 0);
});

test('random taps and buttons never throw', () => {
  const plan = recipes().find(x => x.id === 'alien-gambit').plan;
  for (const seed of [1, 2, 3]) {
    let s = seed; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    const r = recipe(); r.load(plan);
    for (let n = 0; n < 600; n++) {
      r.clock.t += Math.floor(rnd() * 400);
      const roll = rnd();
      if (roll < .8) r.tap(Math.floor(rnd() * 1000) - 20, Math.floor(rnd() * 600) - 30);
      else if (roll < .88) r.tap(rnd() < .5 ? 'x' : undefined, rnd() < .5 ? NaN : null);
      else if (roll < .93) r.got.buttons.forEach(b => { if (rnd() < .3) r.buttons[b](); });
      else r.runTimers();
      if (n % 7 === 0) r.draw();
    }
    r.runTimers(r.clock.t + 1000); r.draw();
  }
});

test('the recipe needs its board helper to do anything, and stays quiet without it', () => {
  const plan = recipes().find(x => x.id === 'alien-gambit').plan, r = recipe();
  const ctx = vm.createContext({ live: { ...r.live, lib: {} }, performance: { now: () => 0 } });
  assert.doesNotThrow(() => vm.runInContext(plan.code, ctx));
});
