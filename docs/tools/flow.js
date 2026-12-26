// The `flow` helper: steps that follow each other, a quiz, and a timer.
(function (root) {
  const WHITE = '#ffffff', CREAM = '#f4ecf1', GREEN = '#6ce600', PINK = '#ff6b9d', GUM = '#2e282f', GUM_HI = '#453c46';
  const num = (v, fallback) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const str = v => v == null ? '' : String(v);
  const call = (fn, ...a) => typeof fn === 'function' ? fn(...a) : undefined;  // a fault in it is not hidden: the stage reports it
  const roundRect = (g, x, y, w, h, r) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  // Break words to fit a width; never throws. Needs g.measureText, or falls back to a guess.
  function wrap(g, text, wide, size) {
    const measure = t => { try { const w = g.measureText(t)?.width; if (Number.isFinite(w)) return w; } catch { /* guess below */ } return t.length * size * 0.58; };
    const lines = []; let line = '';
    for (let word of str(text).split(/\s+/).filter(Boolean)) {
      while (measure(word) > wide && word.length > 1) {
        if (line) { lines.push(line); line = ''; }
        let n = word.length;
        while (n > 1 && measure(word.slice(0, n)) > wide) n--;
        lines.push(word.slice(0, n)); word = word.slice(n);
      }
      const tried = line ? `${line} ${word}` : word;
      if (measure(tried) <= wide) line = tried; else { if (line) lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  // Steps. Each is { enter(), done: () => bool }. f.check() ticks the current step once done() says so.
  function steps(live, list, summary) {
    list = (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object');
    const say = (i, k) => call(live?.step, i, k);
    const f = { at: -1, over: false, summary: str(summary) };
    function begin(i) {
      f.at = i; say(i, 'now');
      call(list[i].enter, f);
    }
    function end() {
      if (f.over) return;
      f.over = true; f.at = list.length;
      call(live?.finish, f.summary);
    }
    f.next = () => {
      if (f.over) return;
      if (f.at >= 0 && f.at < list.length) say(f.at, 'done');
      if (f.at + 1 < list.length) begin(f.at + 1); else end();
    };
    f.check = () => {
      if (f.over || f.at < 0 || f.at >= list.length) return false;
      if (!call(list[f.at].done)) return false;
      f.next(); return true;
    };
    if (!list.length) end(); else begin(0);
    return f;
  }

  // A small seeded shuffle, so a test can repeat the same order.
  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  // Quiz. Options are shuffled, the right one stays right. q.tap(x, y) from live.tap shows right, wrong and why; a tap goes on.
  function quiz(live, questions, opt) {
    if (!opt || typeof opt !== 'object') opt = {};
    questions = (Array.isArray(questions) ? questions : []).filter(q => q && typeof q === 'object');
    const rnd = typeof opt.seed === 'number' ? seeded(opt.seed) : Math.random;
    // Lay the options out for this question: order is a shuffled list of the original indexes.
    function shuffle(q) {
      const options = Array.isArray(q.options) ? q.options : [], n = options.length, order = options.map((_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const answer = typeof q.answer === 'string' ? options.indexOf(q.answer) : q.answer;
      if (!Number.isInteger(answer) || answer < 0 || answer >= n) throw new Error(`flow.quiz: the answer of "${str(q.q).slice(0, 60)}" is not the number of one of its options`);
      return { order, answer };
    }
    const q = { at: 0, right: 0, total: questions.length, over: !questions.length, picked: -1, was: -1, boxes: [] };
    if (q.over) call(opt.onEnd, 0, 0);
    else q.current = { ...questions[0], ...shuffle(questions[0]) };
    function go() {
      if (q.at + 1 >= questions.length) { q.over = true; q.picked = -1; call(opt.onEnd, q.right, q.total); return; }
      q.at++; q.picked = -1; q.was = -1; q.current = { ...questions[q.at], ...shuffle(questions[q.at]) };
    }
    q.tap = (x, y) => {
      x = num(x, NaN); y = num(y, NaN);
      if (q.over || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (q.picked >= 0) { go(); return 'next'; }
      // Options are laid out in draw; a tap before the first draw still counts on the right box.
      const boxes = q.boxes.length ? q.boxes : [];
      const hit = boxes.findIndex(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
      if (hit < 0) return null;
      const orig = q.current.order[hit], ok = orig === q.current.answer;
      q.picked = hit; q.was = orig; if (ok) q.right++;
      return ok;
    };
    q.draw = g => {
      if (!g) return;
      q.boxes = [];
      if (q.over || !q.current) {
        g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = GREEN; g.font = 'bold 56px Rubik, sans-serif';
        g.fillText(`${q.right} of ${q.total} right`, num(live?.w, 960) / 2, num(live?.h, 540) / 2); g.restore(); return;
      }
      const W = num(live?.w, 960), H = num(live?.h, 540), c = q.current, n = c.order.length;
      const pad = 24, wide = W - pad * 2;
      g.save(); g.textBaseline = 'top'; g.textAlign = 'left';
      // Question, wrapped; smaller when it is long.
      let size = 32; g.font = `bold ${size}px Rubik, sans-serif`;
      let lines = wrap(g, c.q, wide, size);
      if (lines.length > 3) { size = 24; g.font = `bold ${size}px Rubik, sans-serif`; lines = wrap(g, c.q, wide, size); }
      let y = 20; g.fillStyle = WHITE; lines.forEach(l => { g.fillText(l, pad, y); y += size * 1.25; });
      y += 10;
      // Big options: at least 60 px high, stacked, filling what is left above the why line.
      const room = Math.max(60 * n + 10 * (n - 1), H - y - 90);
      const h = Math.max(60, Math.min(110, (room - 12 * Math.max(0, n - 1)) / Math.max(1, n)));
      const done = q.picked >= 0;
      for (let i = 0; i < n; i++) {
        const b = { x: pad, y, w: wide, h: h - 2 };
        q.boxes.push(b);
        const orig = c.order[i], isAnswer = orig === c.answer, isPick = i === q.picked;
        let fill = GUM_HI, ink = WHITE;
        if (done && isAnswer) { fill = GREEN; ink = '#0d1a08'; }
        else if (done && isPick) { fill = PINK; ink = '#0d1a08'; }
        roundRect(g, b.x, b.y, b.w, b.h, 18); g.fillStyle = fill; g.fill();
        const fs = Math.max(20, Math.min(32, h * 0.42)); g.font = `bold ${fs}px Rubik, sans-serif`;
        const text = wrap(g, c.options[orig], b.w - 36, fs).slice(0, 2), top = b.y + (b.h - text.length * fs * 1.2) / 2;
        g.fillStyle = ink; text.forEach((l, k) => g.fillText(l, b.x + 20, top + k * fs * 1.2));
        y += h + 12;
      }
      // Why, in words, under the options once an answer is picked.
      if (done) {
        const why = `${q.was === c.answer ? 'Right!' : 'Not this one. The green one is right.'} ${str(c.why)} Tap to go on.`.replace(/ +/g, ' ');
        g.font = 'bold 24px Rubik, sans-serif'; g.textAlign = 'center'; g.fillStyle = CREAM;
        const wl = wrap(g, why, wide - 20, 24).slice(0, 3), top = Math.min(H - wl.length * 30 - 8, y + 6);
        g.fillStyle = q.was === c.answer ? GREEN : '#ffb1c5';
        wl.forEach((l, k) => g.fillText(l, W / 2, top + k * 30));
      }
      g.restore();
    };
    return q;
  }

  // Timer: c.start(t), c.left(t), c.part(t), c.over(t), c.stop(). t is ms, like live.draw's t.
  function timer(seconds) {
    const ms = Math.max(0, num(seconds, 0)) * 1000;
    let from = null, stopped = null;
    const at = t => stopped !== null ? stopped : num(t, from ?? 0);
    const c = { seconds: ms / 1000 };
    c.start = t => { from = num(t, 0); stopped = null; };
    c.stop = t => { if (from !== null) stopped = stopped ?? num(t, null) ?? from; };
    c.left = t => from === null ? ms : Math.max(0, ms - (at(t) - from));
    c.part = t => ms > 0 ? c.left(t) / ms : 0;
    c.over = t => from !== null && c.left(t) <= 0;
    return c;
  }

  const api = { steps, quiz, timer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.flow = api;
})(this);
