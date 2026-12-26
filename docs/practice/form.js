// The `form` practice tool: tricks, sports and crafts. The cues to think of, a drill that counts clean tries in a row,
// the fix for what just went wrong, and the learner's own video in slow motion.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, number, el, button } = kit;

  function clean(spec) {
    const d = spec.drill && typeof spec.drill === 'object' ? spec.drill : {};
    const reps = Math.round(number(d.reps, 'reps', 1, 200, 5)), goal = text(d.goal, 'goal', 160, false);
    return {
      cues: list(spec.cues, 'cues', 2, 5).map(c => ({ part: text(c?.part, 'the part of a cue', 40), do: text(c?.do, 'a cue', 160) })),
      mistakes: list(spec.mistakes, 'mistakes', 1, 4).map(m => ({ see: text(m?.see, 'a mistake', 160), fix: text(m?.fix, 'a fix', 200) })),
      drill: { do: text(d.do, 'the drill', 300), reps, goal, row: inRow(goal, reps) }, film: text(spec.film, 'film', 240, false),
    };
  }
  // How many clean ones in a row end the drill: the number in the goal when it says "in a row", else 3, and never more than the reps.
  function inRow(goal, reps) {
    const words = { two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 }, m = /\b(\d+|two|three|four|five|six|ten)\b[^.]*\b(in a row|straight|back[- ]to[- ]back)\b/i.exec(goal);
    const n = m ? words[m[1].toLowerCase()] || Number(m[1]) : 3;
    return Math.max(1, Math.min(n, reps, 20));
  }
  function count(s, ok) { const row = ok ? s.row + 1 : 0; return { tries: s.tries + 1, clean: s.clean + (ok ? 1 : 0), row, best: Math.max(s.best, row) }; }

  function mount(box, s, ctx) {
    const life = kit.life(), say = kit.line();
    let at = { tries: 0, clean: 0, row: 0, best: 0 }, won = false;
    // ---------- the drill ----------
    const dots = el('p', { class: 'pt-dots', 'aria-hidden': 'true' }), tally = el('p', { class: 'note' }), why = el('div', { class: 'pt-why', hidden: true });
    const show = () => {
      dots.replaceChildren(...Array.from({ length: s.drill.row }, (_, i) => el('i', { class: i < at.row ? 'on' : '' })));
      tally.textContent = at.tries ? `${at.clean} clean of ${at.tries}. Best: ${at.best} in a row.` : `${s.drill.goal ? `Goal: ${s.drill.goal.replace(/[.!]$/, '')}. ` : ''}Get ${s.drill.row} clean ones in a row.`;
    };
    const rep = ok => {
      at = count(at, ok); show(); why.hidden = ok;
      if (!ok) { say.tell('What did you see or feel?'); return; }
      if (at.row >= s.drill.row && !won) { won = true; say.tell(`${at.row} clean in a row!`, 'good'); ctx.done(`${at.row} clean in a row!`); }
      else say.tell(won ? 'Clean again!' : `Clean! ${s.drill.row - at.row} more in a row.`, 'good');
    };
    why.append(...s.mistakes.map(m => button(m.see, () => { why.hidden = true; say.tell(`Fix: ${m.fix}`); ctx.say(m.fix); })), button('Something else', () => { why.hidden = true; say.tell('Go slower and feel for the first moment it goes wrong. You can film it below.'); }));
    box.append(
      el('ul', { class: 'pt-cues' }, ...s.cues.map(c => el('li', null, el('b', null, c.part), ' ', c.do))),
      el('section', { class: 'pt-card' }, el('h3', null, 'Drill'), el('p', { class: 'pt-big' }, s.drill.do), dots,
        el('div', { class: 'row' }, button('Clean one', () => rep(true), 'btn go'), button('Not clean', () => rep(false), 'btn')), why, say, tally),
      film(s, ctx, life));
    show();
    return { stop: life.stop };
  }

  // ---------- slow motion ----------
  // The video stays in the page's memory. Only the four pictures of "Ask Alien" leave it, and only after that click.
  function film(s, ctx, life) {
    const say = kit.line(), pics = [], view = el('canvas', { class: 'pt-film', role: 'img', 'aria-label': 'Your video, one picture at a time', hidden: true });
    const live = el('div', { class: 'pt-film', hidden: true }), slide = el('input', { type: 'range', min: 0, step: 1, 'aria-label': 'Move through your video' });
    let at = 0, run = null, busy = false, camera = null;
    const draw = i => { at = Math.max(0, Math.min(pics.length - 1, i)); const p = pics[at]; view.width = p.width; view.height = p.height; view.getContext('2d').drawImage(p, 0, 0); slide.value = at; };
    const pause = () => { run?.(); run = null; play.textContent = 'Play slowly'; };
    const play = button('Play slowly', () => {
      if (run) return pause();
      if (at >= pics.length - 1) draw(0);
      play.textContent = 'Pause'; run = life.every(() => { if (at >= pics.length - 1) pause(); else draw(at + 1); }, 220);
    });
    slide.oninput = () => { pause(); draw(Number(slide.value)); };
    const ask = button('Ask Alien about my form', async () => {
      if (busy) return; busy = ask.disabled = true; say.tell('Looking at four pictures of your video...');
      try {
        const four = [0, 1, 2, 3].map(i => pics[Math.round(i * (pics.length - 1) / 3)].toDataURL('image/jpeg', .8));
        const r = await ctx.look(four, `Four moments of my try, in order. Compare with these cues: ${s.cues.map(c => `${c.part}: ${c.do}`).join('; ')}. Say one thing that is good and the one thing to change first. If the pictures can't show it, say so.`);
        if (!life.dead) say.tell(r.say, r.verdict === 'yes' ? 'good' : '');
      } catch (e) { if (!life.dead) say.tell(e.message, 'bad'); }
      busy = ask.disabled = false;
    }, 'btn');
    const player = el('div', { hidden: true, class: 'pt-player' }, slide, el('div', { class: 'row' }, button('Back one', () => { pause(); draw(at - 1); }), play, button('Forward one', () => { pause(); draw(at + 1); })),
      el('p', { class: 'note' }, 'Stop at the key moment and compare it with the cues above.'), el('div', { class: 'row' }, ask));
    const snap = v => {
      const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k)); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c;
    };
    const got = () => {
      live.hidden = true; live.replaceChildren(); lock(false);
      if (pics.length < 4) { player.hidden = view.hidden = true; return say.tell('I got no pictures out of that. Try once more, or pick another video.', 'bad'); }
      slide.max = pics.length - 1; player.hidden = view.hidden = false; draw(0); say.tell('');
    };
    const lock = on => { start.disabled = pick.disabled = on; };
    const wait = ms => new Promise(ok => { life.later(ok, ms); });
    const start = button('Film my try', async () => {
      lock(true); pause(); pics.length = 0; player.hidden = view.hidden = true;
      try {
        if (!ctx.devices) throw new Error('There is no camera here. Pick a video instead.');
        camera = await ctx.devices.connect('camera');
        if (!camera || life.dead) { camera?.stop(); lock(false); return; }
        const v = camera.video; live.replaceChildren(v); live.hidden = false; await v.play().catch(() => {});
        for (let n = 5; n; n--) { say.tell(`Get in place. I film in ${n}...`); await wait(1000); if (camera.dead) throw new Error('The camera stopped.'); }
        say.tell('Go! I am filming for 4 seconds.', 'good');
        for (let i = 0; i < 48; i++) { if (v.videoWidth) pics.push(snap(v)); await wait(83); }
      } catch (e) { live.hidden = true; lock(false); say.tell(e.message, 'bad'); camera?.stop(); return; }
      camera.stop(); got();
    }, 'btn');
    const file = el('input', { type: 'file', accept: 'video/*', hidden: true, 'aria-label': 'A video of your try' });
    const pick = button('Pick a video', () => file.click());
    file.onchange = async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      lock(true); pause(); pics.length = 0; player.hidden = view.hidden = true; say.tell('Reading your video...');
      const v = el('video', { playsinline: true, preload: 'auto' }), url = URL.createObjectURL(f), over = life.add(() => URL.revokeObjectURL(url)); v.muted = true;
      const come = (ev, ms) => new Promise((ok, no) => { v.addEventListener(ev, ok, { once: true }); v.addEventListener('error', () => no(new Error('I can’t open that video. Try another one.')), { once: true }); life.later(ok, ms); });
      try {
        v.src = url; await come('loadeddata', 15000);
        const long = Number.isFinite(v.duration) ? Math.min(v.duration, 8) : 4, n = Math.min(60, Math.max(8, Math.round(long * 12)));
        for (let i = 0; i < n && !life.dead; i++) { const here = come('seeked', 2500); v.currentTime = (i + .5) * long / n; await here; if (v.videoWidth) pics.push(snap(v)); }
      } catch (e) { over(); lock(false); return say.tell(e.message, 'bad'); }
      over(); if (!life.dead) got();
    };
    life.add(() => { camera?.stop(); pics.length = 0; });
    return el('details', { class: 'pt-card' }, el('summary', null, 'See yourself in slow motion'), s.film && el('p', null, s.film),
      el('div', { class: 'row' }, start, pick, file), say, live, view, player, el('p', { class: 'note' }, 'Your video stays on this device. “Ask Alien” sends four pictures to the AI.'));
  }

  const tool = { clean, mount, inRow, count };
  if (isNode) module.exports = tool; else (root.PracticeTools ??= {}).form = tool;
})(this);
