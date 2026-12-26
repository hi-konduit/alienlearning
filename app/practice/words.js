// The `speak` and `cards` practice tools: hear it and say it, then answer from memory.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, el, button } = kit;

  // ---------- is it the same answer? ----------
  const tidy = s => s.normalize('NFC').toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[’‘]/g, "'").replace(/[−–]/g, '-').replace(/[¿¡!?;:"“”«»()]|[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
  const bare = s => tidy(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  function apart(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const now = [i]; for (let j = 1; j <= b.length; j++) now[j] = Math.min(row[j] + 1, now[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = now; }
    return row[b.length];
  }
  // 'same', 'marks' (only an accent is different), 'close' (one letter off in a longer word without numbers) or 'no'.
  function match(said, wants) {
    const best = { same: 3, marks: 2, close: 1, no: 0 }; let out = 'no';
    for (const w of [wants].flat()) {
      const a = tidy(said), b = tidy(w);
      const now = !a ? 'no' : a === b ? 'same' : bare(said) === bare(w) ? 'marks' : b.length > 4 && !/\d/.test(a + b) && apart(bare(said), bare(w)) === 1 ? 'close' : 'no';
      if (best[now] > best[out]) out = now;
    }
    return out;
  }

  // ---------- questions from memory, one at a time. A missed one comes back at the end ----------
  function quiz(box, cards, o) {
    const say = kit.line(), q = el('p', { class: 'pt-big' }), left = el('p', { class: 'note' }), field = el('input', { class: 'field', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 200, 'aria-label': 'Your answer', lang: o.lang });
    const next = button('Next', () => step(), 'btn go'), go = el('button', { class: 'btn go' }, 'Check'), tell = button('Tell me', () => show(false));
    let line = cards.map((_, i) => i), missed = 0, first = 0, tries = 0, open = false;
    const lock = on => { field.disabled = on; go.hidden = tell.hidden = on; next.hidden = !on; open = !on; if (on) next.focus({ preventScroll: true }); };
    function step() {
      if (!line.length) {
        q.textContent = `Done! ${first} of ${cards.length} right the first time.`; form.hidden = true; next.hidden = true; left.textContent = ''; say.tell(''); o.done(`${first} of ${cards.length} right the first time.`); return;
      }
      tries = 0; q.textContent = cards[line[0]].q; field.value = ''; lock(false); say.tell(''); left.textContent = `${line.length} to go`;
      if (o.focus) field.focus({ preventScroll: true }); o.focus = true;
    }
    function show(ok, words = '') {
      const c = cards[line[0]], again = line.shift();
      if (!ok) { missed++; line.push(again); } else if (!tries && !c.seen) first++;
      c.seen = true; lock(true); say.tell(`${ok ? words || 'Right!' : `It is: ${c.a[0]}.`} ${c.why || ''}${ok ? '' : ' I will ask it again.'}`, ok ? 'good' : ''); o.after?.(c);
    }
    const form = el('form', { class: 'row', onsubmit: e => {
      e.preventDefault(); if (!open) return; const v = field.value; if (!v.trim()) return field.focus();
      const c = cards[line[0]], m = match(v, c.a);
      if (m === 'same') return show(true); if (m === 'marks') return show(true, `Right! Mind the marks: ${c.a[0]}.`);
      if (m === 'close') { tries++; return say.tell('So close! One letter is off.', 'bad'); }
      if (++tries > 1) return show(false); say.tell('Not yet. One more try!', 'bad'); field.select();
    } }, field, go, tell);
    box.append(left, q, form, say, el('div', { class: 'row' }, next)); step();
  }

  const cards = {
    clean: spec => ({ cards: list(spec.cards, 'cards', 1, 8).map(c => ({ q: text(c?.q, 'a question', 400), a: (Array.isArray(c.a) ? c.a : [c.a]).map(a => text(a, 'an answer', 120)).filter(Boolean).slice(0, 8), why: text(c.why, 'why', 300, false) })).map(c => { if (!c.a.length) throw new Error('a card has no answer'); if (Math.min(...c.a.map(a => a.split(' ').length)) > 6) throw new Error(`nobody types “${c.a[0]}” exactly like that: ask so that a number or 1 to 4 words answer it`); return c; }) }),
    mount(box, s, ctx) { const card = el('section', { class: 'pt-card' }); box.append(card); quiz(card, s.cards.map(c => ({ ...c })), { done: ctx.done }); return { stop() {} }; },
    match,
  };

  // ---------- a small scene in another language ----------
  const speak = {
    clean(spec) {
      const lang = text(spec.lang, 'lang', 12);
      if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) throw new Error('that is not a language code');
      return { lang, lines: list(spec.lines, 'lines', 1, 8).map(l => ({ say: text(l?.say, 'the words', 200), means: text(l?.means, 'the meaning', 200) })) };
    },
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), part = el('div', { class: 'pt-card' });
      let rec = null, take = null, url = '';
      const free = () => { if (url) URL.revokeObjectURL(url); url = ''; }; life.add(free); life.add(() => { rec?.stop(); take?.pause(); });
      // The learner's own voice right after the real one. It is kept in memory only, and nobody grades it.
      async function record(line, b) {
        if (rec) return rec.stop();
        let mic; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return say.tell('I can’t open the microphone. Allow it in the browser, or just say it out loud.', 'bad'); }
        if (life.dead) return mic.getTracks().forEach(t => t.stop());
        const bits = []; rec = new MediaRecorder(mic); rec.ondataavailable = e => bits.push(e.data);
        const end = life.later(() => rec?.stop(), 12000);
        rec.onstop = async () => {
          end(); mic.getTracks().forEach(t => t.stop()); rec = null; b.textContent = 'Record me'; if (life.dead) return;
          free(); url = URL.createObjectURL(new Blob(bits)); say.tell('First the real one, then you. Listen for the difference!');
          await ctx.speak(line.say, s.lang); if (life.dead) return; take = new Audio(url); take.play().catch(() => {});
        };
        rec.start(); b.textContent = 'Stop'; say.tell('I am recording. Say it!');
      }
      const tabs = [button('Hear and say', () => open(0)), button('From memory', () => open(1))];
      function open(n) {
        tabs.forEach((t, i) => t.setAttribute('aria-pressed', i === n)); rec?.stop(); say.tell(''); part.replaceChildren();
        if (n) return quiz(part, s.lines.map(l => ({ q: `How do you say: ${l.means}`, a: [l.say], why: '' })), { lang: s.lang, focus: true, after: c => ctx.speak(c.a[0], s.lang), done: w => ctx.done(w) });
        part.append(...s.lines.map(l => { const r = button('Record me', () => record(l, r)); return el('div', { class: 'pt-line' }, el('p', { class: 'pt-big', lang: s.lang }, l.say), el('p', { class: 'note' }, l.means), el('div', { class: 'row' }, button('Hear it', () => ctx.speak(l.say, s.lang)), root.MediaRecorder && r)); }));
      }
      box.append(el('div', { class: 'row' }, ...tabs), part, say); open(0);
      return { stop: life.stop };
    },
  };

  if (isNode) module.exports = { cards, speak }; else Object.assign(root.PracticeTools ??= {}, { cards, speak });
})(this);
