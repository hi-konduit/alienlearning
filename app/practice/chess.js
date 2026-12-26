// The `chess` practice tool: the learner plays one side of a line, the other side answers. The rules are tools/chess.js.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, number, el, button } = kit;
  const rules = () => isNode ? require('../tools/board.js') : root.chess;

  // Every move is played with the real rules here, so an illegal line never reaches the learner.
  // The AI writes "before" (on the board already) and "line" (a move with its reason). Older lessons have moves, from and why.
  function clean(spec) {
    if (Array.isArray(spec.line)) {
      const before = Array.isArray(spec.before) ? spec.before : [], line = list(spec.line, 'line', 1, 24);
      spec = { ...spec, moves: [...before, ...line.map(x => x?.move ?? x)], from: before.length, why: line.map(x => x?.why) };
    }
    const { Chess } = rules(), game = new Chess(), fen = text(spec.fen, 'fen', 100, false);
    if (fen) { try { game.load(fen); } catch { throw new Error('that is not a chess position'); } }
    const start = game.fen(), first = game.turn();
    const moves = list(spec.moves, 'moves', 1, 40).map((m, i) => {
      const san = text(m, 'a move', 12).replace(/^\d+\.+\s*/, '').replace(/[!?]+$/, '');
      try { return game.move(san).san; } catch { throw new Error(`move ${i + 1}, ${san}, is not allowed`); }
    });
    const side = spec.side === 'black' ? 'black' : 'white', from = Math.floor(number(spec.from, 'from', 0, moves.length - 1, 0));
    const mine = i => (i % 2 === 0 ? first : first === 'w' ? 'b' : 'w') === side[0];
    if (!moves.some((_, i) => i >= from && mine(i))) throw new Error('there is no move for the learner to play');
    const why = Array.isArray(spec.why) ? spec.why : [];
    return { fen: start, moves, from, side, first, why: moves.slice(from).map((_, i) => text(why[i], 'why', 240, false)) };
  }

  function mount(box, s, ctx) {
    const life = kit.life(), say = kit.line(), S = 960;
    const board = rules().board({ x: 0, y: 0, size: S, side: s.side, fen: s.fen });
    const mine = i => (i % 2 === 0 ? s.first : s.first === 'w' ? 'b' : 'w') === s.side[0];
    const canvas = el('canvas', { class: 'pt-board', width: S, height: S, role: 'img' }), log = el('p', { class: 'pt-moves' }), typed = el('input', { class: 'field', 'aria-label': 'Your move in letters, such as Nf3', placeholder: 'or type it: Nf3', autocomplete: 'off', maxlength: 10 });
    let i = 0, slips = 0, helped = false, rounds = 0, quiet = null;
    const draw = () => {
      board.draw(canvas.getContext('2d'));
      const white = s.first === 'w', done = s.moves.slice(0, i);
      log.textContent = done.map((m, k) => { const n = k + (white ? 0 : 1); return (n % 2 === 0 ? `${n / 2 + 1}. ` : k === 0 ? '1... ' : '') + m; }).join(' ');
      canvas.setAttribute('aria-label', `Chess board. You play ${s.side}. ${done.length ? `Last move: ${done.at(-1)}.` : ''} ${i < s.moves.length && mine(i) ? 'Your turn.' : ''}`);
    };
    const reason = k => s.why[k - s.from] || '';
    function start() {
      quiet?.(); i = 0; slips = 0; helped = false; board.load(s.fen);
      for (; i < s.from; i++) board.play(s.moves[i]);
      draw(); say.tell(rounds ? 'Again, from memory!' : `You play ${s.side}. Find the move!`); turn();
    }
    // The other side answers after a moment, so the learner sees it move.
    function turn() {
      if (i >= s.moves.length) return over();
      if (mine(i)) return;
      quiet = life.later(() => { board.play(s.moves[i]); const r = reason(i), m = s.moves[i]; i++; draw(); if (i > s.from) say.tell(`They play ${m}. ${r}`); turn(); }, 900);
    }
    function over() {
      rounds++; const last = reason(s.moves.length - 1);
      say.tell(`${last ? last + ' ' : ''}${helped ? 'That was the line, with some help. Now play it again without.' : 'You found every move!'}`, helped ? '' : 'good');
      if (!helped) ctx.done('You found every move!');
    }
    function moved(m) {
      if (m.san === s.moves[i] || (m.san.endsWith('#') && i >= s.moves.length - 2)) {
        const r = reason(i); i++; slips = 0; draw(); say.tell(`${m.san}! ${r}`, 'good');
        if (m.san.endsWith('#')) i = s.moves.length;
        return i >= s.moves.length ? over() : turn();
      }
      board.undo(); slips++; draw();
      if (slips > 1) return hint(`${m.san} is allowed, but it is not this plan. Look at the arrow.`);
      say.tell(`${m.san} is allowed, but it is not this plan. Look for a better one.`, 'bad');
    }
    function hint(words) {
      if (i >= s.moves.length || !mine(i)) return;
      helped = true; const probe = new (rules().Chess)(board.game.fen()), m = probe.move(s.moves[i]);
      board.clear(); board.arrow(m.from, m.to); draw(); say.tell(words || `The move is ${m.san}. Play it.`);
    }
    canvas.addEventListener('click', e => {
      if (i >= s.moves.length || !mine(i)) return;
      const r = canvas.getBoundingClientRect(), t = board.tap((e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height);
      if (t.type === 'moved') return moved(t.move);
      if (t.type === 'illegal') say.tell(t.why, 'bad');
      draw();
    });
    const form = el('form', { class: 'row', onsubmit: e => {
      e.preventDefault(); const v = typed.value.trim(); if (!v || i >= s.moves.length || !mine(i)) return;
      typed.value = ''; const m = board.play(v); if (m) moved(m); else say.tell(`${v} is not a move you can make here.`, 'bad');
    } }, typed, el('button', { class: 'chip' }, 'Play'));
    box.append(canvas, say, log, el('div', { class: 'row' }, button('Show me', () => hint()), button('Start again', start)), form);
    start();
    return { stop: life.stop };
  }

  const tool = { clean, mount };
  if (isNode) module.exports = tool; else (root.PracticeTools ??= {}).chess = tool;
})(this);
