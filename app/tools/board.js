// The `chess` helper for widgets and recipes: a tap board with chess.js rules, and well known openings.
// Works in a worker (no DOM, no fonts) and in Node. Sets the global `chess`.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const Chess = isNode ? require('./chess.js').Chess : root.Chess;

  const LIGHT = '#f4ecf1', DARK = '#5aa61e';
  const FILES = 'abcdefgh';
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  // Lines checked with chess.js. SAN from the start; the side is who starts with the idea.
  const OPENINGS = [
    { name: 'Alien Gambit', side: 'white', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Ng5', 'h6', 'Nxf7', 'Kxf7', 'Nf3'],
      idea: 'A knight is given for an exposed king.' },
    { name: 'Italian Game', side: 'white', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], idea: 'The bishop aims at f7, the weakest square by the black king.' },
    { name: 'Ruy Lopez', side: 'white', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], idea: 'The bishop attacks the knight that guards the black e5 pawn.' },
    { name: "King's Gambit", side: 'white', moves: ['e4', 'e5', 'f4'], idea: 'A pawn is offered to pull the black e5 pawn away from the centre.' },
    { name: "Scholar's Mate", side: 'white', moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'], idea: 'The queen and bishop attack f7 together for a fast checkmate.' },
    { name: "Fool's Mate", side: 'black', moves: ['f3', 'e5', 'g4', 'Qh4#'], idea: 'White opens the diagonal to their own king, and the queen mates at once.' },
    { name: "Queen's Gambit", side: 'white', moves: ['d4', 'd5', 'c4'], idea: 'A pawn is offered to pull the black d5 pawn away from the centre.' },
    { name: 'London System', side: 'white', moves: ['d4', 'd5', 'Bf4'], idea: 'The bishop comes out early to f4, a safe and useful square.' },
    { name: "King's Indian Defence", side: 'black', moves: ['d4', 'Nf6', 'c4', 'g6'], idea: 'The bishop goes to the long diagonal and aims at the centre.' },
    { name: 'Nimzo-Indian Defence', side: 'black', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], idea: 'The bishop pins the knight to the king and fights for the centre.' },
    { name: 'English Opening', side: 'white', moves: ['c4'], idea: 'The flank pawn takes the d5 square from the side.' },
    { name: 'Réti Opening', side: 'white', moves: ['Nf3', 'd5', 'c4'], idea: 'The pieces come out first and attack the centre from the sides.' },
    { name: 'Scandinavian Defence', side: 'black', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'], idea: 'A centre pawn is traded at once, and the queen takes it back.' },
    { name: 'Caro-Kann Defence', side: 'black', moves: ['e4', 'c6', 'd4', 'd5'], idea: 'A solid centre: the c-pawn supports d5 and keeps the bishop a way out.' },
  ];

  // By name, not caring about capitals, the opening mark or the small words "the" and "opening".
  const plainName = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  function opening(text) {
    if (text == null) return null;
    const tidy = s => plainName(s).replace(/\b(the|opening|defence|defense|game)\b/g, '').replace(/\s+/g, ' ').trim();
    const want = tidy(text);
    return OPENINGS.find(o => plainName(o.name) === plainName(text) || tidy(o.name) === want) || null;
  }

  const sideName = c => c === 'w' ? 'white' : 'black';
  const hex = v => typeof v === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v) ? v : null;

  // A square is a piece at one place of the board: 'e4'. Checks the letters, so bad input never reaches chess.js.
  function squareName(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim().toLowerCase();
    return /^[a-h][1-8]$/.test(t) ? t : null;
  }
  // Where a square is on the picture: the middle of it, in canvas pixels.
  function place(b, sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1, c = b.side === 'black' ? 7 - f : f, row = b.side === 'black' ? r : 7 - r;
    return { x: b.x + (c + .5) * b.size / 8, y: b.y + (row + .5) * b.size / 8 };
  }
  function squareAt(b, x, y) {
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const dx = x - b.x, dy = y - b.y;
    if (dx < 0 || dy < 0 || dx >= b.size || dy >= b.size) return null;  // outside the board
    const c = Math.floor(dx / (b.size / 8)), row = Math.floor(dy / (b.size / 8));
    const f = b.side === 'black' ? 7 - c : c, r = b.side === 'black' ? row : 7 - row;
    return FILES[f] + (r + 1);
  }

  // ---------- pieces, drawn with paths only (a worker may have no chess font) ----------
  // Each shape sits in a box 0..1 wide and 0..1 tall, x to the right, y down. It gets a pen that
  // already knows the piece's centre and size, so the numbers here are just the drawing.
  function dot(p, x, y, r) { p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); p.closePath(); }
  function circle(p, x, y, r) { p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); p.closePath(); }
  function ring(p, x, y, r1, r2) {  // a band: the knight's eye and ear, the bishop's slit
    p.moveTo(x + r2, y); p.arc(x, y, r2, 0, Math.PI * 2); p.closePath();
    p.moveTo(x + r1, y); p.arc(x, y, r1, 0, Math.PI * 2, true); p.closePath();
  }
  const shapes = {
    p: p => {
      circle(p, .5, .32, .16);
      p.moveTo(.34, .48); p.lineTo(.66, .48); p.lineTo(.6, .52); p.lineTo(.56, .56); p.lineTo(.62, .7);
      p.lineTo(.78, .84); p.lineTo(.78, .9); p.lineTo(.22, .9); p.lineTo(.22, .84); p.lineTo(.38, .7); p.lineTo(.44, .56); p.lineTo(.4, .52); p.closePath();
    },
    r: p => {  // three battlements
      p.moveTo(.18, .86); p.lineTo(.18, .42); p.lineTo(.28, .42); p.lineTo(.28, .3); p.lineTo(.38, .3); p.lineTo(.38, .42);
      p.lineTo(.46, .42); p.lineTo(.46, .3); p.lineTo(.54, .3); p.lineTo(.54, .42); p.lineTo(.62, .42); p.lineTo(.62, .3);
      p.lineTo(.72, .3); p.lineTo(.72, .42); p.lineTo(.82, .42); p.lineTo(.82, .86); p.closePath();
    },
    n: p => {  // a horse head facing right: ear, nose, jaw, neck
      p.moveTo(.24, .86); p.lineTo(.26, .6); p.curveTo(.3, .48, .38, .38, .42, .24); p.lineTo(.5, .12); p.lineTo(.52, .3);
      p.curveTo(.62, .28, .7, .34, .74, .44); p.curveTo(.76, .52, .84, .56, .88, .62); p.curveTo(.9, .7, .84, .74, .76, .72);
      p.curveTo(.68, .7, .62, .66, .58, .68); p.curveTo(.6, .76, .64, .82, .68, .86); p.closePath();
    },
    b: p => {
      dot(p, .5, .12, .06);
      p.moveTo(.5, .18); p.curveTo(.66, .3, .68, .5, .62, .62); p.lineTo(.68, .72); p.lineTo(.6, .76); p.lineTo(.6, .86);
      p.lineTo(.4, .86); p.lineTo(.4, .76); p.lineTo(.32, .72); p.lineTo(.38, .62); p.curveTo(.32, .5, .34, .3, .5, .18); p.closePath();
    },
    q: p => {  // a crown of five points
      p.moveTo(.18, .86); p.lineTo(.14, .38); p.lineTo(.32, .56); p.lineTo(.34, .24); p.lineTo(.46, .54); p.lineTo(.5, .2); p.lineTo(.54, .54);
      p.lineTo(.66, .24); p.lineTo(.68, .56); p.lineTo(.86, .38); p.lineTo(.82, .86); p.closePath();
      for (const [x, y] of [[.14, .38], [.34, .24], [.5, .2], [.66, .24], [.86, .38]]) dot(p, x, y, .045);
    },
    k: p => {  // a cross on top, then a crown
      p.moveTo(.46, .14); p.lineTo(.54, .14); p.lineTo(.54, .24); p.lineTo(.64, .24); p.lineTo(.64, .32); p.lineTo(.54, .32); p.lineTo(.54, .42);
      p.lineTo(.46, .42); p.lineTo(.46, .32); p.lineTo(.36, .32); p.lineTo(.36, .24); p.lineTo(.46, .24); p.closePath();
      p.moveTo(.2, .86); p.lineTo(.2, .44); p.curveTo(.28, .4, .36, .5, .5, .5); p.curveTo(.64, .5, .72, .4, .8, .44); p.lineTo(.8, .86); p.closePath();
    },
  };
  const cut = {  // the holes in the piece: they show the other colour
    n: p => { dot(p, .6, .46, .04); ring(p, .36, .42, .03, .065); },
    b: p => { p.moveTo(.56, .3); p.lineTo(.61, .3); p.lineTo(.5, .52); p.lineTo(.45, .52); p.closePath(); },
  };
  function pen(path, cx, cy, s) {
    const at = (x, y) => [cx + (x - .5) * s, cy + (y - .5) * s];
    return {
      moveTo: (x, y) => path.moveTo(...at(x, y)), lineTo: (x, y) => path.lineTo(...at(x, y)),
      curveTo: (a, b, c, d, x, y) => path.bezierCurveTo(...at(a, b), ...at(c, d), ...at(x, y)),
      arc: (x, y, r, a0, a1, ccw) => path.arc(...at(x, y), r * s, a0, a1, ccw),
      closePath: () => path.closePath(),
      dot: (x, y, r) => dot(path, ...at(x, y), r * s), circle: (x, y, r) => circle(path, ...at(x, y), r * s), ring: (x, y, r1, r2) => ring(path, ...at(x, y), r1 * s, r2 * s),
    };
  }
  // Path2D is made here, only when drawing: Node has none, and the drawing is tested with a plain pen.
  function drawPiece(g, type, white, cx, cy, s) {
    if (!shapes[type]) return;
    const make = () => typeof Path2D === 'function' ? new Path2D() : new FakePath(g);
    const p = make(); shapes[type](pen(p, cx, cy, s));
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = Math.max(1.5, s * .055);
    g.fillStyle = white ? '#fbf7ee' : '#1d1a22'; g.strokeStyle = white ? '#1d1a22' : '#fbf7ee';
    g.fill(p); g.stroke(p);
    if (cut[type]) { const q = make(); cut[type](pen(q, cx, cy, s)); g.fillStyle = white ? '#1d1a22' : '#fbf7ee'; g.fill(q); }
    g.restore();
  }
  // Where there is no Path2D (Node, or a plain test pen), the same calls go straight to the context.
  class FakePath {
    constructor(g) { this.g = g; }
    moveTo(...a) { this.g.moveTo(...a); } lineTo(...a) { this.g.lineTo(...a); } bezierCurveTo(...a) { this.g.bezierCurveTo(...a); }
    arc(...a) { this.g.arc(...a); } closePath() { this.g.closePath(); }
  }

  // ---------- the board ----------
  // chess.js 1.4.0 has a quirk in its attack test: it can say a piece is attacked along a line when
  // something stands in between (a knight beside a rook, a king beside a pawn), and it misses a rook
  // right next to the piece it attacks. That hides legal moves and calls a safe king "in check". So
  // the board uses chess.js for the rules (how each piece moves, castling, en passant, FEN, history)
  // and asks its own small function "is this square attacked by this colour?".
  const FILES_ = 'abcdefgh', RANKS_ = '87654321';  // chess.js numbers squares from a8 = 0
  const opp = c => c === 'w' ? 'b' : 'w';
  const alg = i => FILES_[i & 15] + RANKS_[i >> 4];
  const ox = s => (8 - +s[1]) * 16 + FILES_.indexOf(s[0]);  // 'e2' -> 100
  function attacked(game, sq, by) {
    const f0 = sq & 15, r0 = sq >> 4;
    const pieceAt = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7) ? null : game._board[r * 16 + f] || null;
    const own = (f, r, type) => { const p = pieceAt(f, r); return !!p && p.color === by && p.type === type; };
    for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
        const p = pieceAt(f, r); if (!p) continue;
        if (p.color === by && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
    }
    for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
        const p = pieceAt(f, r); if (!p) continue;
        if (p.color === by && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
    }
    for (const [df, dr] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (own(f0 + df, r0 + dr, 'n')) return true;
    for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (own(f0 + df, r0 + dr, 'k')) return true;
    // Row 0 is rank 8 at the top; a white pawn attacks towards row 0 (up the board), a black one down.
    const dr = by === 'w' ? 1 : -1;
    if (own(f0 - 1, r0 + dr, 'p') || own(f0 + 1, r0 + dr, 'p')) return true;
    return false;
  }
  const kingOf = (game, color) => game.board().flat().find(s => s && s.type === 'k' && s.color === color);
  const kingSquare = (game, color) => { const k = kingOf(game, color); return k ? ox(k.square) : -1; };
  function inCheck(game, color) { const k = kingOf(game, color); return k ? attacked(game, ox(k.square), opp(color)) : false; }
  function board(opts = {}) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const game = new Chess();
    if (o.fen != null) try { game.load(o.fen); } catch { game.reset(); }  // a bad fen starts from the usual place
    let side = String(o.side || 'white').toLowerCase() === 'black' ? 'black' : 'white';
    let x = Number.isFinite(o.x) ? o.x : 30, y = Number.isFinite(o.y) ? o.y : 30, size = Number.isFinite(o.size) && o.size > 0 ? o.size : 480;
    let picked = null, last = null, marks = new Map(), arrows = [];

    // ---------- rules ----------
    // A move in the shape chess.js uses: { san, from, to, piece, captured, promotion, flags, before, after }.
    function view(m, moves) {
      const t = new Chess(game.fen()); t._makeMove(m);
      return { color: m.color, from: alg(m.from), to: alg(m.to), piece: m.piece, captured: m.captured, promotion: m.promotion,
        flags: m.flags, san: game._moveToSan(m, moves), lan: alg(m.from) + alg(m.to) + (m.promotion || ''), before: game.fen(), after: t.fen() };
    }
    // Every allowed move of this side (or of one square, or of this kind of piece).
    function allowed(square, piece) {
      const us = game.turn(), all = game._moves({ legal: false, square, piece });
      return all.filter(m => {
        const t = new Chess(game.fen()); t._makeMove(m);
        return !attacked(t, kingSquare(t, us), opp(us));  // through _makeMove the turn has moved on, so name the side
      }).map(m => view(m, all));
    }
    const from = square => {
      const p = game.get(square);
      return p && p.color === game.turn() ? allowed(square) : [];
    };
    // Makes a move this board has already allowed. chess.js's own .move() filters with the quirk, so a
    // move it would refuse is made with its _makeMove instead; the history is still chess.js's own.
    function makeAllowed(m) {
      const verbose = game.moves({ verbose: true }).find(d => d.san === m.san && d.from === m.from && d.to === m.to && (d.promotion || '') === (m.promotion || ''));
      if (verbose) return game.move({ from: m.from, to: m.to, promotion: m.promotion });
      const internal = game._moves({ legal: false }).find(d => alg(d.from) === m.from && alg(d.to) === m.to && (d.promotion || '') === (m.promotion || ''));
      game._makeMove(internal); game._incPositionCount();
      return m;
    }
    // A short reason, in plain words, why this piece cannot go there.
    function why(piece, sq, to) {
      const us = game.turn();
      if (piece.color !== us) return `It is ${us === 'w' ? 'White' : 'Black'}'s turn.`;
      const mine = piece.type === 'k';
      if (!allowed().length) return inCheck(game, us) ? 'Checkmate! There are no moves left.' : 'It is a draw: there are no moves left.';
      if (inCheck(game, us)) return 'Your king is in check. Deal with that first.';
      const all = game._moves({ legal: false, square: sq });
      const m = all.find(x => alg(x.to) === to && (x.promotion === 'q' || !x.promotion));
      if (m) {
        const t = new Chess(game.fen()); t._makeMove(m);
        if (inCheck(t, us)) return mine ? "Your king can't move into check." : 'That move would leave your king in check.';
      }
      return `The ${NAMES[piece.type]} on ${sq} can't go to ${to}.`;
    }
    function tryMove(sq, to, promotion = 'q') {
      const piece = game.get(sq);
      if (!piece) return { type: 'illegal', square: to, move: null, why: `There is no piece on ${sq}.` };
      const found = from(sq).find(m => m.to === to && (m.promotion ? m.promotion === promotion : true));
      if (found) return makeAllowed(found);
      const m = game.get(to);
      if (m && m.color === game.turn()) return null;  // another of your pieces: tap picks it
      return { type: 'illegal', square: to, move: null, why: why(piece, sq, to) };
    }
    function tap(px, py) {
      try {
        const to = squareAt(api, px, py);
        if (!to) { picked = null; return { type: 'none', square: null, move: null, why: '' }; }
        const piece = game.get(to), us = game.turn();
        if (picked) {
          const r = tryMove(picked, to);
          if (r === null) { picked = to; return { type: 'picked', square: to, move: null, why: '' }; }
          if (r && r.san) { picked = null; last = r; marks.clear(); arrows = []; return { type: 'moved', square: to, move: r, why: '' }; }
          return { type: 'illegal', square: to, move: null, why: r ? r.why : 'That move is not allowed.' };
        }
        if (piece && piece.color === us) { picked = to; return { type: 'picked', square: to, move: null, why: '' }; }
        return { type: 'illegal', square: to, move: null, why: piece ? `It is ${us === 'w' ? 'White' : 'Black'}'s turn.` : 'Pick one of your pieces first.' };
      } catch { return { type: 'none', square: null, move: null, why: '' }; }
    }
    // Makes a move by its letters (SAN, e.g. 'Nxf7') or as { from, to, promotion }. Gives the move, or null. Never throws.
    function play(move) {
      try {
        let obj = null;
        if (typeof move === 'string') {
          const s = move.trim(), bare = s.replace(/[+#]$/, '');
          obj = allowed().find(m => m.san === s || m.san.replace(/[+#]$/, '') === bare) || allowed().find(m => (m.from + m.to) === s.toLowerCase());
        } else if (move && typeof move === 'object') {
          const f = squareName(move.from), t = squareName(move.to);
          if (f && t) obj = allowed(f).find(m => m.to === t && (!m.promotion || m.promotion === String(move.promotion || 'q').toLowerCase()));
        }
        if (!obj) return null;
        const m = makeAllowed(obj);
        picked = null; last = m; marks.clear(); arrows = [];
        return m;
      } catch { return null; }
    }
    function undo() { picked = null; const m = game.undo(); last = game.history({ verbose: true }).at(-1) || null; return m || null; }
    // A bad FEN gives false and keeps the board as it was.
    function load(fen) {
      try { if (typeof fen !== 'string') return false; game.load(fen); picked = null; last = null; marks.clear(); arrows = []; return true; } catch { return false; }
    }

    function draw(g) {
      if (!g) return;
      const sq = size / 8, box = (s) => { const p = place(api, s); return [p.x - sq / 2, p.y - sq / 2]; };
      g.save();
      for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const [sx, sy] = box(FILES[f] + (r + 1)), dark = (f + r) % 2 === 0;  // a1 is dark
        g.fillStyle = dark ? DARK : LIGHT; g.fillRect(sx, sy, sq + .5, sq + .5);
      }
      const tint = (s, color) => { const [sx, sy] = box(s); g.fillStyle = color; g.fillRect(sx, sy, sq + .5, sq + .5); };
      if (last) { tint(last.from, 'rgba(255,214,0,.42)'); tint(last.to, 'rgba(255,214,0,.42)'); }
      for (const [s, color] of marks) tint(s, /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#ff6b9d');
      if (picked) tint(picked, 'rgba(255,107,157,.55)');
      // Coordinates: small, on the edge squares, in the colour that reads on them.
      g.font = `bold ${Math.max(10, Math.round(sq * .2))}px sans-serif`; g.textBaseline = 'middle';
      const ink = (f, r) => (f + r) % 2 === 0 ? DARK : LIGHT;  // a1 is dark: an even file and rank is a dark square
      for (let c = 0; c < 8; c++) {
        const f = side === 'black' ? 7 - c : c, r = side === 'black' ? c : 7 - c;
        g.textAlign = 'left'; g.fillStyle = ink(f, r);
        g.fillText(FILES[f], x + c * sq + sq * .07, y + (side === 'black' ? 0 : 7) * sq + sq * .86);
        g.textAlign = 'right'; g.fillStyle = ink(f, r);
        g.fillText(String(r + 1), x + (side === 'black' ? 7 : 0) * sq + sq * .93, y + c * sq + sq * .15);
      }
      // Where the picked piece may go: a dot, or a ring around a piece it can take.
      if (picked) for (const m of from(picked)) {
        const [tx, ty] = box(m.to), cx = tx + sq / 2, cy = ty + sq / 2;
        g.beginPath();
        if (m.captured) { g.lineWidth = Math.max(3, sq * .09); g.strokeStyle = 'rgba(30,26,31,.6)'; g.arc(cx, cy, sq * .44, 0, Math.PI * 2); g.stroke(); }
        else { g.fillStyle = 'rgba(30,26,31,.38)'; g.arc(cx, cy, sq * .16, 0, Math.PI * 2); g.fill(); }
      }
      for (const s of game.board().flat()) {
        if (!s) continue;
        const p = place(api, s.square);
        drawPiece(g, s.type, s.color === 'w', p.x, p.y + sq * .01, sq * .86);
      }
      // Arrows, on top of the pieces.
      for (const a of arrows) {
        const fromP = place(api, a.from), toP = place(api, a.to), dx = toP.x - fromP.x, dy = toP.y - fromP.y, len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len, head = Math.min(sq * .42, len * .45), end = { x: toP.x - ux * head * .8, y: toP.y - uy * head * .8 };
        g.beginPath(); g.moveTo(fromP.x, fromP.y); g.lineTo(end.x, end.y);
        g.lineWidth = Math.max(4, sq * .17); g.lineCap = 'round'; g.strokeStyle = a.color; g.stroke();
        g.beginPath(); g.moveTo(toP.x, toP.y);
        g.lineTo(toP.x - ux * head - uy * head * .55, toP.y - uy * head + ux * head * .55);
        g.lineTo(toP.x - ux * head + uy * head * .55, toP.y - uy * head - ux * head * .55);
        g.closePath(); g.fillStyle = a.color; g.fill();
      }
      g.restore();
    }

    const api = {
      game, get side() { return side; }, set side(v) { side = String(v).toLowerCase() === 'black' ? 'black' : 'white'; },
      get x() { return x; }, set x(v) { if (Number.isFinite(v)) x = v; },
      get y() { return y; }, set y(v) { if (Number.isFinite(v)) y = v; },
      get size() { return size; }, set size(v) { if (Number.isFinite(v) && v > 0) size = v; },
      get picked() { return picked; }, get last() { return last; },
      tap, play, undo, load, draw,
      square(px, py) { try { return squareAt(api, px, py); } catch { return null; } },
      at(sq) { const s = squareName(sq); return s ? place(api, s) : null; },
      mark(squares, color) {
        for (const s of (Array.isArray(squares) ? squares : [squares]).map(squareName)) if (s) marks.set(s, hex(color) || '#ff6b9d');
        return api;
      },
      arrow(from, to, color) {
        const a = squareName(from), b = squareName(to);
        if (a && b) arrows.push({ from: a, to: b, color: hex(color) || '#ffd600' });
        return api;
      },
      clear() { marks.clear(); arrows = []; picked = null; return api; },
    };
    return api;
  }

  const api = { board, opening, OPENINGS, Chess };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.chess = api;
})(this);
