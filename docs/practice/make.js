// The `sketch` and `timeline` practice tools: the learner makes something, then judges it with the eyes of a teacher.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, number, el, button } = kit;

  // ---------- sketch ----------
  const GUIDES = ['none', 'thirds', 'grid', 'circle', 'box', 'horizon'], W = 960, H = 720;
  let last = null;  // the last drawing, so the next step can go on with it. It lives until the page is closed.
  function guide(g, kind) {
    g.save(); g.strokeStyle = '#2f9bff'; g.globalAlpha = .5; g.lineWidth = 2; g.setLineDash([10, 8]); g.beginPath();
    const line = (a, b, c, d) => { g.moveTo(a, b); g.lineTo(c, d); };
    if (kind === 'thirds') for (const k of [1, 2]) { line(W * k / 3, 0, W * k / 3, H); line(0, H * k / 3, W, H * k / 3); }
    if (kind === 'grid') { for (let x = 120; x < W; x += 120) line(x, 0, x, H); for (let y = 120; y < H; y += 120) line(0, y, W, y); }
    if (kind === 'horizon') line(0, H / 2, W, H / 2);
    if (kind === 'circle') g.arc(W / 2, H / 2, 260, 0, Math.PI * 2);
    if (kind === 'box') { g.rect(270, 230, 320, 320); g.moveTo(270, 230); g.lineTo(390, 130); g.lineTo(710, 130); g.lineTo(590, 230); line(710, 130, 710, 450); g.lineTo(590, 550); }
    g.stroke(); g.restore();
  }
  const sketch = {
    clean: spec => ({ task: text(spec.task, 'the task', 400), guide: GUIDES.includes(spec.guide) ? spec.guide : 'none', look: list(spec.look_for, 'look_for', 1, 5).map(l => text(l, 'what to look for', 140)) }),
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), paper = document.createElement('canvas'), view = el('canvas', { class: 'pt-paper', width: W, height: H, role: 'img', 'aria-label': 'Your drawing. Use a pen, a finger or the mouse, or draw on paper and add a photo.' });
      paper.width = W; paper.height = H; const g = paper.getContext('2d'), old = [], inks = { Light: ['#8a8790', 3], Dark: ['#1e1a1f', 6], Thick: ['#1e1a1f', 22], Eraser: ['#fffdf7', 40] };
      let ink = 'Dark', pen = null, lines = s.guide !== 'none', drawn = false, photo = null, busy = false;
      const blank = () => { g.fillStyle = '#fffdf7'; g.fillRect(0, 0, W, H); drawn = false; };
      const show = () => { const v = view.getContext('2d'); v.drawImage(photo || paper, 0, 0, W, H); if (lines && !photo) guide(v, s.guide); };
      const keep = () => { old.push(g.getImageData(0, 0, W, H)); if (old.length > 12) old.shift(); };
      const at = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
      view.addEventListener('pointerdown', e => { if (pen || photo || e.button) return; e.preventDefault(); keep(); view.setPointerCapture(e.pointerId); pen = { id: e.pointerId, at: at(e) }; stroke(e); });
      const stroke = e => {
        const [color, size] = inks[ink]; g.strokeStyle = color; g.lineCap = g.lineJoin = 'round';
        for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const to = at(p); g.lineWidth = size * (e.pointerType === 'pen' && p.pressure ? .4 + p.pressure * 1.2 : 1); g.beginPath(); g.moveTo(...pen.at); g.lineTo(to[0] + .01, to[1]); g.stroke(); pen.at = to; }
        drawn = true; show();
      };
      view.addEventListener('pointermove', e => { if (pen?.id === e.pointerId) stroke(e); });
      for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, e => { if (pen?.id === e.pointerId) pen = null; });
      const pens = Object.keys(inks).map(k => button(k, () => { ink = k; pens.forEach(p => p.setAttribute('aria-pressed', p.textContent === k)); })); pens.forEach(p => p.setAttribute('aria-pressed', p.textContent === ink));
      const lined = button('Guide lines', () => { lines = !lines; lined.setAttribute('aria-pressed', lines); show(); }); lined.setAttribute('aria-pressed', lines);
      const file = el('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'A photo of your drawing' });
      file.onchange = async () => {
        const f = file.files[0]; file.value = ''; if (!f) return;
        try {
          const b = await createImageBitmap(f), c = document.createElement('canvas'), k = Math.min(W / b.width, H / b.height); c.width = W; c.height = H; const p = c.getContext('2d'); p.fillStyle = '#fffdf7'; p.fillRect(0, 0, W, H);
          p.drawImage(b, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k); photo = c; drawn = true; show(); say.tell('That is your drawing. Check it below, or ask Alien.');
        } catch { say.tell('I can’t open that picture. Try a JPG or PNG photo.', 'bad'); }
      };
      const boxes = s.look.map(l => el('label', null, el('input', { type: 'checkbox', onchange: () => { if (boxes.every(b => b.firstChild.checked)) { if (!drawn) { boxes.forEach(b => { b.firstChild.checked = false; }); return say.tell('Draw it first, then check it.', 'bad'); } say.tell('You checked every point like a teacher!', 'good'); ctx.done('Your drawing has it all.'); } } }), ' ', l));
      const ask = button('Ask Alien to look', async () => {
        if (busy) return; if (!drawn) return say.tell('Draw something first!', 'bad'); busy = ask.disabled = true; say.tell('Looking at your drawing...');
        try {
          const r = await ctx.look([(photo || paper).toDataURL('image/jpeg', .85)], `This is the learner's drawing for this task: ${s.task} Check only these points: ${s.look.join('; ')}. Say which one is best, and the one change that helps most, and where in the picture.`);
          if (!life.dead) { say.tell(r.say, r.verdict === 'yes' ? 'good' : ''); if (r.verdict === 'yes') ctx.done('Alien likes your drawing!'); }
        } catch (e) { if (!life.dead) say.tell(e.message, 'bad'); }
        busy = ask.disabled = false;
      }, 'btn');
      const more = last && button('Go on with my last drawing', () => { keep(); g.drawImage(last, 0, 0); drawn = true; photo = null; show(); more.remove(); });
      blank(); show(); life.add(() => { if (drawn) last = photo || paper; });
      box.append(el('p', { class: 'pt-big' }, s.task), el('div', { class: 'row' }, ...pens, button('Undo', () => { if (photo) { photo = null; return show(); } if (old.length) { g.putImageData(old.pop(), 0, 0); show(); } }), s.guide !== 'none' && lined, button('New page', () => { keep(); photo = null; blank(); show(); })), view, ...(more ? [more] : []), say,
        el('div', { class: 'row' }, ask, button('I drew on paper', () => file.click()), file), el('fieldset', { class: 'pt-look' }, el('legend', null, 'Check it like a teacher'), ...boxes));
      return { stop: life.stop };
    },
  };

  // ---------- timeline: put the shots in order and cut them to length, then watch the rhythm ----------
  const round = n => Math.round(n * 10) / 10;
  function cuts(shots) { let t = 0; return shots.map(x => (t = round(t + x.secs))); }
  // What is still off: the length, and every beat without a cut on it.
  function judge(shots, total, beats) {
    const at = cuts(shots), end = at.at(-1), inside = at.slice(0, -1);
    return { end, over: total ? round(end - total) : 0, missed: beats.filter(b => !inside.some(c => Math.abs(c - b) <= .15)) };
  }
  const timeline = {
    judge,
    clean(spec) {
      const shots = list(spec.shots, 'shots', 2, 10).map(x => ({ name: text(x?.name, 'the name of a shot', 60), secs: round(number(x?.secs, 'the length of a shot', .2, 60)) }));
      const total = spec.total === undefined || spec.total === null ? 0 : round(number(spec.total, 'total', 1, 180));
      const beats = (Array.isArray(spec.beats) ? spec.beats : []).filter(b => typeof b === 'number' && b > 0 && b < (total || 180)).slice(0, shots.length - 1).map(round);
      if (total && total < shots.length * .3) throw new Error('the shots can not get that short');
      const now = judge(shots, total, beats);
      if ((total || beats.length) && Math.abs(now.over) <= .15 && !now.missed.length) throw new Error('the timeline is right already, so there is nothing to fix: change the lengths of the shots');
      return { task: text(spec.task, 'the task', 400), shots, total, beats };
    },
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), COLORS = ['#6ce600', '#ff6b9d', '#ffc21a', '#2f9bff', '#c9a7ff', '#ff9d5c', '#7fe3d2', '#f4ecf1'];
      let shots = s.shots.map((x, i) => ({ ...x, color: COLORS[i % 8] })), sel = 0, run = null, won = false;
      const strip = el('div', { class: 'pt-strip' }), beats = el('div', { class: 'pt-marks', 'aria-hidden': 'true' }), screen = el('div', { class: 'pt-screen', 'aria-hidden': 'true' }, 'Press Watch'), sum = el('p', { class: 'note' }), slide = el('input', { type: 'range', min: .3, step: .1 }), picked = el('p', { class: 'pt-big' }), head = el('b');
      const stop = () => { run?.(); run = null; head.hidden = true; watch.textContent = 'Watch'; screen.textContent = 'Press Watch'; screen.style.background = ''; };
      function draw() {
        const j = judge(shots, s.total, s.beats), span = Math.max(j.end, s.total || 0, ...s.beats);
        strip.replaceChildren(...shots.map((x, i) => el('button', { type: 'button', style: `width:${x.secs / span * 100}%;background:${x.color}`, 'aria-pressed': i === sel, 'aria-label': `Shot ${i + 1}: ${x.name}, ${x.secs} seconds`, onclick: () => { sel = i; draw(); } }, String(i + 1))), head);
        beats.replaceChildren(...s.beats.map(b => el('i', { class: j.missed.includes(b) ? '' : 'on', style: `left:${b / span * 100}%` })), ...(s.total ? [el('u', { style: `left:${Math.min(99.4, s.total / span * 100)}%` })] : []));
        const x = shots[sel]; picked.textContent = `${sel + 1}. ${x.name}: ${x.secs.toFixed(1)} s`; slide.max = Math.max(6, x.secs, ...s.shots.map(y => y.secs)); slide.value = x.secs; slide.setAttribute('aria-label', `Length of ${x.name} in seconds`);
        sum.textContent = `${j.end.toFixed(1)} s${s.total ? ` of ${s.total.toFixed(1)} s` : ''}.${s.beats.length ? ` Cuts on a beat: ${s.beats.length - j.missed.length} of ${s.beats.length}.` : ''}`; return j;
      }
      const move = d => { const to = sel + d; if (to < 0 || to >= shots.length) return; stop(); [shots[sel], shots[to]] = [shots[to], shots[sel]]; sel = to; draw(); };
      slide.oninput = () => { stop(); shots[sel].secs = round(Number(slide.value)); draw(); };
      const watch = button('Watch', () => {
        if (run) return stop(); const j = draw(), at = cuts(shots), t0 = performance.now(), span = Math.max(j.end, s.total || 0, ...s.beats); let k = -1, frame = 0; head.hidden = false; watch.textContent = 'Stop';
        s.beats.filter(b => b < 8).forEach(b => ctx.play(['kick'], { at: b, loud: .7 }));
        const step = () => {
          const t = (performance.now() - t0) / 1000, i = at.findIndex(c => t < c); if (i < 0) { stop(); return check(); }
          if (i !== k) { k = i; screen.textContent = shots[i].name; screen.style.background = shots[i].color; } head.style.left = `${t / span * 100}%`; frame = requestAnimationFrame(step);
        }; run = life.add(() => cancelAnimationFrame(frame)); frame = requestAnimationFrame(step);
      }, 'btn go');
      function check() {
        const j = draw(); if (Math.abs(j.over) > .15) return say.tell(j.over > 0 ? `${j.over.toFixed(1)} s too long. Which shot can lose time?` : `${(-j.over).toFixed(1)} s too short. Which shot needs more air?`, 'bad');
        if (j.missed.length) return say.tell(`No cut at ${j.missed.map(b => b.toFixed(1)).join(' s, ')} s yet. Make the shots before it longer or shorter.`, 'bad');
        say.tell(s.beats.length || s.total ? 'The length and the cuts fit! Watch it once more: does the story still make sense?' : 'Does the order tell the story? Try it another way and compare.', 'good'); if (!won) { won = true; ctx.done('Your cut works!'); }
      }
      head.hidden = true;
      box.append(el('p', { class: 'pt-big' }, s.task), screen, el('div', { class: 'pt-track' }, strip, beats), sum, el('div', { class: 'row' }, watch, button('Start again', () => { stop(); shots = s.shots.map((x, i) => ({ ...x, color: COLORS[i % 8] })); sel = 0; say.tell(''); draw(); })), say, el('section', { class: 'pt-card' }, picked, slide, el('div', { class: 'row' }, button('Earlier', () => move(-1)), button('Later', () => move(1)))),
        el('p', { class: 'note' }, 'Colours stand in for your shots. This trains order and timing; use your own clips in your editor after.')); draw();
      return { stop: life.stop };
    },
  };

  if (isNode) module.exports = { sketch, timeline }; else Object.assign(root.PracticeTools ??= {}, { sketch, timeline });
})(this);
