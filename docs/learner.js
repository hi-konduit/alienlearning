// What Alien learns about the learner. It counts results only: no guessing about "learning types".
(() => {
  const WAYS = ['say', 'tiny', 'nickname', 'story', 'draw'];
  const NAMES = { say: 'Play first', tiny: 'Tiny steps', nickname: 'Nickname', story: 'Story', draw: 'Draw it' };
  const DAY = 864e5, GAPS = [1, 3, 7];   // days until a missed question comes back
  const fresh = () => ({ ways: {}, misses: [], likes: '' });
  // Share of first-try right answers. New ways start at one half, so they get a turn when a way keeps failing.
  const score = (l, w) => { const r = l.ways[w] || { shown: 0, won: 0 }; return (r.won + 1) / (r.shown + 2); };
  const order = l => WAYS.map((w, i) => [w, i]).sort((a, b) => score(l, b[0]) - score(l, a[0]) || a[1] - b[1]).map(x => x[0]);
  function record(l, way, won) { const r = (l.ways[way] ??= { shown: 0, won: 0 }); r.shown++; if (won) r.won++; }
  function miss(l, m) { l.misses = [m, ...l.misses.filter(x => x.q !== m.q)].slice(0, 12); }
  // A question counts once in a lesson run: asking it again (after "Teach me again") says nothing new.
  function first(p, q) { p.seen ??= []; if (p.seen.includes(q)) return false; p.seen.push(q); return true; }
  const best = l => { const w = order(l)[0], r = l.ways[w]; return r && r.shown >= 3 && r.won / r.shown >= 0.5 ? w : null; };

  // Questions that come back. p is the saved progress of one lesson.
  const due = (p, now) => p.missed.filter(i => (p.back?.[i]?.at || 0) <= now);
  function rematch(p, i, right, now) {
    p.back ??= {};
    const n = p.back[i]?.n || 0;
    if (!right) { p.back[i] = { n: 0, at: now }; return; }
    if (n >= GAPS.length) { p.missed = p.missed.filter(x => x !== i); delete p.back[i]; return; }
    p.back[i] = { n: n + 1, at: now + GAPS[n] * DAY };
  }

  function summary(l, done) {
    const out = [], b = best(l);
    if (l.likes.trim()) out.push(`They like: ${l.likes.trim().slice(0, 200)}`);
    if (done.length) out.push(`Lessons finished: ${done.slice(0, 12).join('; ')}`);
    if (b) out.push(`Way of teaching that works best so far: ${NAMES[b]} (${l.ways[b].won} of ${l.ways[b].shown} right on the first try)`);
    l.misses.slice(0, 5).forEach(m => out.push(`Got wrong in "${m.lesson}": ${m.q} They picked "${m.picked}". Right: "${m.right}"`));
    return out.join('\n').slice(0, 2400);
  }
  const api = { WAYS, NAMES, fresh, order, record, miss, first, best, due, rematch, summary, DAY };
  if (typeof module !== 'undefined') module.exports = api; else window.Learner = api;
})();
