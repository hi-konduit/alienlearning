// Recipe: The Alien Gambit. The learner plays White's moves by tapping; Black answers by itself.
// run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const C = live.lib?.chess; if (!C) return;
    const W = live.w, H = live.h, SIZE = Math.min(480, H - 30), BX = 24, BY = Math.round((H - SIZE) / 2);
    const PX = BX + SIZE + 26, PW = Math.max(200, W - PX - 20);  // the side panel, to the right of the board
    // The whole line: White's moves are the ones the learner taps. Black answers each one by itself.
    const LINE = ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Ng5', 'h6', 'Nxf7', 'Kxf7', 'Nf3'];
    const STEP_OF = [0, 0, 1, 1, 1, 2, 3];  // by White's 1st, 2nd, ... move: e4,d4 | Nc3,Nxe4,Ng5 | Nxf7 | Nf3
    const TITLES = ['The Caro-Kann start', 'The knight jumps to g5', 'The sacrifice: Nxf7', 'Nf3: everyone attacks', 'From memory'];
    const STEPS = [
      { head: TITLES[0], big: 'Tap the pawn on e2, then e4. A pawn in the middle opens the way for your pieces.', look: 'Tap e2, then e4.' },
      { head: TITLES[1], big: 'Bring the knight to c3, take back on e4, then jump to g5 and look at f7.', look: 'Tap the knight that glows, then its green dot. The arrow shows the next jump.' },
      { head: TITLES[2], big: 'Take the pawn on f7 with your knight. The king has to take it, and that pulls the king into the open.', look: 'Tap the knight on g5, then the pawn on f7.' },
      { head: TITLES[3], big: 'The knight on f3 watches g5 and e5. Next, a bishop on c4 aims at f7, where the king stands.', look: 'Tap the knight on g1, then f3. A bishop on c4 would join the attack next.' },
      { head: TITLES[4], big: 'Your turn. Play the whole line again, with no hints. Take your time.', look: 'Remember the order: e4, d4, Nc3, Nxe4, Ng5, Nxf7, Nf3.' },
    ];
    // What a wrong but legal move misses, and what to look for instead. One short line each.
    const MISS = {
      e4: 'It leaves the middle to Black. Look for the pawn in front of your king.',
      d4: 'It lets Black take the middle. Look for a second pawn that stands next to the first.',
      Nc3: 'The pawn on e4 is attacked. Look for a knight that guards it.',
      Nxe4: 'Black just took your pawn. Look for the knight that can take back.',
      Ng5: 'The plan is an attack on f7. Look for the square where your knight sees it.',
      Nxf7: 'Your knight is attacked by the pawn on h6. Be bold: look at the pawn next to the king.',
      Nf3: 'The king is out, but one piece alone can not catch it. Look for your other knight.',
    };
    // Sounds: a click for each move, and a small chord for getting a move right.
    function sound(notes, opts) { try { live.play && live.play(notes, opts); } catch { /* no sound here */ } }
    const click = () => sound('click', { loud: .4 });
    const good = () => sound(['C5', 'E5', 'G5'], { kind: 'soft', long: .5, loud: .35 });
    const bad = () => sound(['E3'], { kind: 'soft', long: .25, loud: .3 });

    const b = C.board({ side: 'white', x: BX, y: BY, size: SIZE });
    let step = 0, i = 0, busy = false, done = false, finished = false, misses = 0, hint = 0, hintAt = 0, memory = false;
    let flip = null, asked = '', msg = '', mood = 'ok';

    function say(words, voice = true) {
      words = String(words).slice(0, 160);
      if (words === asked) return;
      asked = words; if (voice) { try { live.say(words); } catch { /* no voice */ } }
    }
    // The arrow on the board: pressed with "Show me" (always), or by itself after a while (see live.draw).
    function show(now, pressed) {
      if (!pressed && now - hintAt < 4500) return;  // let the learner look at the arrow first
      if (i < LINE.length) hint = 1;
      hintAt = now; drawArrow();
    }
    function drawArrow() {
      b.clear();
      if (!hint || done || busy) return;
      const m = b.game.moves({ verbose: true }).find(x => x.san === LINE[i]);
      if (m) b.arrow(m.from, m.to, '#ffd600');
    }
    // Where to tap next, always true to the board: named by the next move of the line. Not in the memory pass.
    function lookFor() {
      if (!done && busy && i >= LINE.length) return 'The board sets itself up again in a moment.';
      if (done || finished || i >= LINE.length) return 'Well played. Press Start again to go once more.';
      if (busy) return 'Black is thinking…';
      if (memory) return 'From memory: play the moves in order. Press Show me only if you are stuck.';
      const m = b.game.moves({ verbose: true }).find(x => x.san === LINE[i]);
      if (!m) return STEPS[step].look;
      return `Tap ${m.from}, then ${m.to}.`;
    }
    function setStep(n) {
      step = n; hint = 0; drawArrow();
      const s = STEPS[n];
      if (n) { try { live.step(n - 1, 'done'); } catch { /* no steps */ } }
      msg = s.big; mood = 'ok';
      try { live.step(n, 'now'); live.stat('Step', `${n + 1} of ${STEPS.length}`); } catch { /* no steps */ }
      say(s.big);
    }
    function startLine() {
      b.load(new C.Chess().fen()); b.clear(); i = 0; misses = 0; busy = false; done = false; finished = false; memory = false;
      clearTimeout(flip); flip = null;
      setStep(0);
    }
    // The last step: the whole line again from the start, from memory, with the hints put away.
    function startMemory() {
      b.load(new C.Chess().fen()); b.clear(); i = 0; busy = false; hint = 0; memory = true;
      clearTimeout(flip); flip = null;
      setStep(STEPS.length - 1);
      msg = STEPS[STEPS.length - 1].big;
    }
    // Black's answer, a moment later, so the learner sees what just happened.
    function answer() {
      if (i >= LINE.length) return;
      hint = 0; const m = b.play(LINE[i]);
      if (m) { click(); i++; }
      busy = false; drawArrow();
      const next = STEP_OF[i >> 1];  // i is even again: the step of the White move now to come
      if (!memory && step < STEPS.length - 2 && next > step) setStep(next);
      else { msg = lookFor(); mood = 'ok'; }
      say(`Black plays ${m ? m.san : 'a move'}. Your turn.`, false);
    }
    // A move that is legal but not the one of the line: it goes back, and the panel says what it misses.
    function takeBack(m) {
      b.undo(); misses++; click(); bad();
      const line = MISS[LINE[i]] || STEPS[step].look;
      msg = `That move is not the one. ${line}`; mood = 'bad'; hint = 0; hintAt = performance.now();
      say('Not that one. That move went back. Press Show me for a hint.');
      try { live.stat('Wrong moves', String(misses)); } catch { /* no stats */ }
    }
    // The learner taps the board.
    function tapBoard(e) {
      const x = Number(e && e.x), y = Number(e && e.y);
      if (done || busy || finished || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const before = b.game.history().length;
      const r = b.tap(x, y);
      if (!r) return;
      if (r.type === 'picked') { click(); return; }
      if (r.type === 'moved') {
        if (r.move && r.move.san === LINE[i]) {
          i++; click(); good(); hint = 0;
          if (i >= LINE.length) {
            if (memory) return over();
            busy = true; msg = 'There it is! The king is out and your pieces are coming. Now once more, from memory.'; mood = 'good'; say(msg);
            flip = setTimeout(startMemory, 2600);
            return;
          }
          busy = true;  // the board is Black's until the answer
          msg = 'Yes! Now Black answers.'; mood = 'good';
          flip = setTimeout(answer, 600);  // Black answers by itself
        } else if (b.game.history().length > before) { takeBack(r.move); }
        return;
      }
      // A tap on an empty square is nothing to worry about; a real wrong try gets the board's plain reason.
      if (r.type === 'illegal' && r.why && /^(Your king|It is |The |There is no)/.test(r.why)) { msg = r.why; mood = 'bad'; hintAt = performance.now(); say(r.why); }
    }
    function over() {
      done = true; hint = 0; drawArrow(); busy = false;
      try { live.step(4, 'done'); } catch { /* no steps */ }
      msg = 'The whole line, from memory! The knight is on f3 and the attack is ready.'; mood = 'good'; hintAt = performance.now();
      say('You did it! The Alien Gambit, move by move.');
      const sum = misses ? `You played the whole Alien Gambit. ${misses} move${misses === 1 ? '' : 's'} went back on the way. It is a risky gambit: engines do not fully trust it, but a person can find it hard to defend.` : 'You played the whole Alien Gambit with no wrong moves. It is a risky gambit: engines do not fully trust it, but a person can find it hard to defend.';
      finished = true;
      try { live.finish(sum); } catch { /* no finish screen */ }
    }
    // ---------- drawing (plain canvas calls; no other helper needed) ----------
    function lines(g, text, width, most) {
      const out = [];
      for (const w of String(text).split(' ')) {
        const tried = out.length ? `${out.at(-1)} ${w}` : w;
        if (out.length && g.measureText(tried).width > width) out.push(w);
        else if (out.length) out[out.length - 1] = tried;
        else out.push(w);
      }
      return out.slice(0, most);
    }
    function text(g, words, x, y, width, size, color, bold, most) {
      g.fillStyle = color; g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
      const ls = lines(g, words, width, most || 6);
      ls.forEach((l, k) => g.fillText(l, x, y + k * size * 1.22));
      return y + ls.length * size * 1.22;
    }
    function panel(g) {
      g.fillStyle = 'rgba(30,26,31,.94)'; g.fillRect(PX, BY, PW, SIZE);
      g.strokeStyle = '#6ce600'; g.lineWidth = 3; g.strokeRect(PX + 1.5, BY + 1.5, PW - 3, SIZE - 3);
      let y = BY + 18;
      g.fillStyle = '#6ce600'; g.font = 'bold 17px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(`STEP ${step + 1} OF ${STEPS.length}`, PX + 20, y); y += 28;
      y = text(g, STEPS[step].head, PX + 20, y, PW - 40, 30, '#fff', true, 3) + 12;
      const col = mood === 'bad' ? '#ff9d2d' : mood === 'good' ? '#6ce600' : '#f4ecf1';
      y = text(g, msg, PX + 20, y, PW - 40, 23, col, false, 7) + 14;
      g.fillStyle = '#453c46'; g.fillRect(PX + 20, y, PW - 40, 2); y += 14;
      y = text(g, 'Look for', PX + 20, y, PW - 40, 16, '#6ce600', true, 1) + 6;
      text(g, lookFor(), PX + 20, y, PW - 40, 19, '#cfc4cd', false, 4);
      // Your moves so far, as small chips along the bottom of the panel.
      const mine = LINE.filter((_, k) => k % 2 === 0), got = Math.ceil(i / 2), cw = Math.floor((PW - 40 - 4 * (mine.length - 1)) / mine.length), cy = BY + SIZE - 52;
      mine.forEach((san, k) => {
        const cx = PX + 20 + k * (cw + 4);
        g.fillStyle = k < got ? '#6ce600' : '#2e282f'; g.fillRect(cx, cy, cw, 32);
        g.fillStyle = k < got ? '#0a2100' : '#a698a3'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(step === 4 ? (k < got ? san : '?') : san, cx + cw / 2, cy + 17);
      });
    }
    live.draw((g, now) => {
      const t = Number.isFinite(now) ? now : performance.now();
      if (t - hintAt > 9000 && !done && !busy && !memory) show(t);  // an arrow comes by itself if the learner is stuck
      const glow = !done && !busy && !memory && i < LINE.length && Math.floor(t / 400) % 2 === 0;  // the piece to move pulses
      g.fillStyle = '#0a2100'; g.fillRect(0, 0, W, H);
      try { b.draw(g); } catch { /* keep the panel, even without a picture */ }
      if (glow) {
        const m = b.game.moves({ verbose: true }).find(x => x.san === LINE[i]), p = m && b.at(m.from);
        if (p) { g.beginPath(); g.arc(p.x, p.y, SIZE / 8 * .43, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = 'rgba(108,230,0,.95)'; g.stroke(); }
      }
      panel(g);
    });
    try { live.tap(e => { try { tapBoard(e); } catch { /* a bad tap never stops the lesson */ } }); } catch { /* no taps */ }
    try { live.button('Show me', () => show(performance.now(), true)); live.button('Start again', startLine); } catch { /* no buttons */ }
    startLine();
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'alien-gambit', title: 'The Alien Gambit', blurb: 'Give a knight, drag the black king out, and attack. Tap the moves with me.',
    match: /chess|gambit|opening|checkmate/i,
    plan: {
      title: 'The Alien Gambit', why: 'A chess board you can tap, so you play the whole gambit yourself and I answer for Black.',
      needs: [], backdrop: null, libs: ['chess'], safety: '',
      setup: 'No device needed. Tap the squares on the board.',
      steps: [
        { title: 'The Caro-Kann start', say: 'Let us start the Alien Gambit! Tap e2, then e4.', do: 'Play e4 and d4 as White. Black plays c6 and d5.' },
        { title: 'The knight jumps to g5', say: 'Bring the knight to g5! Look at f7.', do: 'Play Nc3, Nxe4 and Ng5. Black plays d5xe4, Nf6 and h6.' },
        { title: 'The sacrifice: Nxf7', say: 'Give the knight for the king!', do: 'Play Nxf7. The black king has to take it.' },
        { title: 'Nf3: everyone attacks', say: 'Bring the last knight to f3!', do: 'Play Nf3. Now the king on f7 is in the open.' },
        { title: 'From memory', say: 'Now do it all again, no hints. You can do it!', do: 'Play the whole line by yourself. Press Show me only if you are stuck.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
