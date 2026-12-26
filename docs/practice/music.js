// The `piano`, `fretboard`, `rhythm` and `pitch` practice tools. The learner makes the sound: on the page, on a MIDI
// keyboard, or on a real instrument with the microphone. Notes are midi numbers in here, 60 is C4.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const kit = (isNode ? require('./core.js') : root.Practice).kit;
  const { text, list, number, el, button } = kit;

  // ---------- notes ----------
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  // 'Bb3' -> { midi: 58, name: 'Bb3' }. The spelling of the lesson stays, so Bb is never shown as A#.
  function note(v, lo = 21, hi = 108) {
    const m = /^([A-Ga-g])([#♯b♭]?)(-?\d)$/.exec(text(v, 'a note', 6));
    if (!m) throw new Error(`${v} is not a note`);
    const sign = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2], midi = (Number(m[3]) + 1) * 12 + STEP[m[1].toUpperCase()] + (sign === '#' ? 1 : sign === 'b' ? -1 : 0);
    if (midi < lo || midi > hi) throw new Error(`${v} is too low or too high`);
    return { midi, name: m[1].toUpperCase() + sign + m[3] };
  }
  const nameOf = midi => SHARP[midi % 12] + (Math.floor(midi / 12) - 1), black = m => SHARP[m % 12].length > 1;
  const and = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

  // ---------- piano: turns, each one note or a chord ----------
  const piano = {
    clean(spec) {
      let turns, fingers = null;
      if (Array.isArray(spec.chords) && spec.chords.length) turns = list(spec.chords, 'chords', 1, 8).map(c => list(c, 'a chord', 1, 8).map(n => note(n)));
      else {
        const notes = list(spec.notes, 'notes', 1, 16).map(n => note(n));
        turns = spec.how === 'together' ? [notes] : notes.map(n => [n]);
        if (Array.isArray(spec.fingers) && spec.fingers.length === notes.length && spec.fingers.every(f => Number.isInteger(f) && f > 0 && f < 6)) fingers = spec.how === 'together' ? [spec.fingers] : spec.fingers.map(f => [f]);
      }
      const all = turns.flat().map(n => n.midi);
      if (Math.max(...all) - Math.min(...all) > 48) throw new Error('the notes are too far apart for one keyboard');
      return { turns, fingers };
    },
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), all = s.turns.flat().map(n => n.midi), chords = s.turns.some(t => t.length > 1);
      let lo = Math.min(...all), hi = Math.max(...all); while (hi - lo < 16) { hi++; if (hi - lo < 16) lo--; } while (black(lo)) lo--; while (black(hi)) hi++;
      const white = []; for (let m = lo; m <= hi; m++) if (!black(m)) white.push(m);
      const keys = new Map(), spelled = new Map(s.turns.flat().map(n => [n.midi, n.name])), name = m => spelled.get(m) || nameOf(m);
      const row = el('div', { class: 'pt-piano', style: `min-width:${white.length * 34}px` });
      for (let m = lo; m <= hi; m++) {
        const w = 100 / white.length, before = white.filter(x => x < m).length, b = black(m);
        const k = el('button', { type: 'button', class: b ? 'black' : 'white', 'aria-label': name(m), style: `left:${b ? before * w - w * .31 : before * w}%;width:${b ? w * .62 : w}%`, onclick: () => { ctx.play([m], { long: .9 }); press(m); } }, el('span'));
        keys.set(m, k); row.append(k);
      }
      const now = el('p', { class: 'pt-big' }), hits = new Set(); let at = 0, lights = true, missed = 0, held = false;
      const paint = () => {
        const turn = s.turns[at] || [];
        for (const [m, k] of keys) {
          const n = turn.findIndex(x => x.midi === m), on = lights && n >= 0;
          k.classList.toggle('want', on); k.classList.toggle('hit', hits.has(m)); k.firstChild.textContent = on ? s.fingers ? `${name(m).replace(/-?\d$/, '')} ${s.fingers[at][n]}` : name(m).replace(/-?\d$/, '') : m % 12 === 0 ? name(m) : '';
        }
        now.textContent = at >= s.turns.length ? 'You played it all!' : !lights ? `From memory: ${chords ? 'chord' : 'note'} ${at + 1} of ${s.turns.length}` : `${turn.length > 1 ? 'Play together' : 'Play'}: ${and(turn.map(n => n.name))}`;
      };
      const begin = words => { at = 0; missed = 0; hits.clear(); paint(); say.tell(words); };
      function press(m) {
        if (at >= s.turns.length || held) return;
        const turn = s.turns[at], good = turn.some(n => n.midi === m);
        if (!good) {
          missed++; hits.clear(); paint();
          const near = turn.some(n => n.midi % 12 === m % 12);
          return say.tell(near ? `Right letter, but another ${name(m).replace(/-?\d$/, '')} on the keyboard.` : `That was ${name(m)}. ${lights ? `I want ${and(turn.map(n => n.name))}.` : 'Listen, then try again.'}`, 'bad');
        }
        hits.add(m); paint(); if (hits.size < new Set(turn.map(n => n.midi)).size) return say.tell(`Yes, ${name(m)}! Now the rest of the chord.`, 'good');
        say.tell(`Yes, ${and(turn.map(n => n.name))}!`, 'good'); if (turn.length > 1) ctx.play(turn.map(n => n.midi), { long: 1.2 });
        held = true; life.later(() => {
          held = false; hits.clear(); at++; paint(); if (at < s.turns.length) return;
          say.tell(missed ? `You got there with ${missed} wrong ${missed === 1 ? 'key' : 'keys'}. Again, a bit slower?` : lights ? 'No wrong keys! Now try it without the lights.' : 'From memory, no wrong keys!', 'good'); ctx.done(missed ? 'You played it all.' : 'No wrong keys!');
        }, turn.length > 1 ? 600 : 180);
      }
      const demo = button('Hear it', () => { s.turns.slice(0, 16).forEach((t, i) => ctx.play(t.map(n => n.midi), { at: i * (chords ? 1 : .45), long: chords ? 1 : .6 })); });
      const dark = button('Without the lights', () => { lights = !lights; dark.setAttribute('aria-pressed', !lights); begin(lights ? '' : 'The lights are off. Play it from memory.'); }); dark.setAttribute('aria-pressed', 'false');
      const midi = kit.device(ctx, life, 'midi', ['Use my MIDI keyboard', 'Stop MIDI'], say.tell, d => { say.tell('Play it on your keyboard.'); return d.listen('midi.note', {}, e => { if (e.on) press(e.midi); }); });
      let last = null, times = 0;
      const mic = chords ? null : kit.device(ctx, life, 'mic', ['Listen to my piano', 'Stop listening'], say.tell, d => {
        say.tell('Play one note at a time, near the microphone.');
        return d.listen('mic.pitch', {}, e => { if (!e.midi || e.clarity < .9) { last = null; times = 0; return; } if (e.midi !== last) { last = e.midi; times = 1; } else if (++times === 2) press(e.midi); });
      });
      box.append(now, el('div', { class: 'pt-scroll' }, row), say, el('div', { class: 'row' }, demo, button('Start again', () => begin('')), dark, midi, mic)); begin('');
      if (row.scrollWidth) life.later(() => { const k = keys.get(s.turns[0][0].midi), sc = row.parentNode; sc.scrollLeft = k.offsetLeft - sc.clientWidth / 3; }, 0);
      return { stop: life.stop };
    },
  };

  // ---------- fretboard: our own table. frets then fingers, lowest string first; x is not played ----------
  const TUNING = { guitar: [40, 45, 50, 55, 59, 64], ukulele: [67, 60, 64, 69] };
  const SHAPES = {
    guitar: {
      C: 'x32010 032010', D: 'xx0232 000132', E: '022100 023100', G: '320003 210003', A: 'x02220 001230', F: '133211 134211', B: 'x24442 012341', Bb: 'x13331 012341',
      Am: 'x02210 002310', Dm: 'xx0231 000231', Em: '022000 023000', Bm: 'x24432 013421', 'F#m': '244222 134111', Gm: '355333 134111', Cm: 'x35543 013421',
      A7: 'x02020 002030', B7: 'x21202 021304', C7: 'x32310 032410', D7: 'xx0212 000213', E7: '020100 020100', G7: '320001 320001',
      Am7: 'x02010 002010', Em7: '020000 020000', Dm7: 'xx0211 000211', Cmaj7: 'x32000 032000', Fmaj7: 'xx3210 003210', Dsus2: 'xx0230 000130', Dsus4: 'xx0233 000134', Asus2: 'x02200 001200', Asus4: 'x02230 001240', Esus4: '022200 023400', Cadd9: 'x32033 021034',
      E5: '022xxx 012000', A5: 'x022xx 001200', D5: 'xx023x 000130', G5: '355xxx 134000', F5: '133xxx 134000', C5: 'x355xx 013400',
    },
    ukulele: {
      C: '0003 0003', F: '2010 2010', G: '0232 0132', D: '2220 1230', A: '2100 2100', E: '1402 1402', Bb: '3211 3211', Am: '2000 2000', Dm: '2210 2310', Em: '0432 0321', Gm: '0231 0231', Fm: '1013 1024', Bm: '4222 3111',
      C7: '0001 0001', G7: '0212 0213', D7: '2223 1112', A7: '0100 0100', E7: '1202 1203', Am7: '0000 0000', Cmaj7: '0002 0002',
    },
  };
  const shapeName = v => text(v, 'a chord name', 20).replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\s*(major|maj)$/i, '').replace(/\s*(minor|min)$/i, 'm').replace(/^A#$/, 'Bb').replace(/^Gbm$/, 'F#m').replace(/^([a-g])/, c => c.toUpperCase());
  const fretboard = {
    SHAPES, TUNING,
    clean(spec) {
      const instrument = spec.instrument === 'ukulele' ? 'ukulele' : 'guitar', table = SHAPES[instrument];
      return { instrument, chords: list(spec.chords, 'chords', 1, 6).map(c => {
        const name = shapeName(c); if (!Object.hasOwn(table, name)) throw new Error(`I have no checked finger places for ${name} on the ${instrument}`);
        const [frets, fingers] = table[name].split(' ');
        return { name, frets: [...frets].map(f => f === 'x' ? null : Number(f)), fingers: [...fingers].map(Number) };
      }) };
    },
    notes: (instrument, chord) => chord.frets.map((f, i) => f === null ? null : TUNING[instrument][i] + f),
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), shapes = s.chords.map(c => diagram(c, s.instrument));
      const heard = c => fretboard.notes(s.instrument, c).filter(n => n !== null);
      const strum = c => heard(c).forEach((n, i) => ctx.play([n], { at: i * .04, long: 1.8, kind: 'pluck' }));
      const each = c => heard(c).forEach((n, i) => ctx.play([n], { at: i * .5, long: 1.1, kind: 'pluck' }));
      shapes.forEach((d, i) => d.append(el('div', { class: 'row' }, button('Strum', () => strum(s.chords[i])), button('One by one', () => each(s.chords[i])))));
      // Change on the beat: four clicks a chord. The learner says if the changes were clean, the page can't hear that.
      let bpm = 60, run = null, beat = 0;
      const speed = el('span', { class: 'pt-num' }, `${bpm} a minute`), set = n => { bpm = Math.max(40, Math.min(160, n)); speed.textContent = `${bpm} a minute`; };
      const stop = () => { run?.(); run = null; go.textContent = 'Change on the beat'; shapes.forEach(d => d.classList.remove('on')); };
      const tick = () => {
        const c = Math.floor(beat / 4) - 1, round = s.chords.length * 2, k = c % s.chords.length;
        if (c >= round) { stop(); say.tell('Were all the changes clean? Then go 5 faster. If not, 10 slower.'); return ctx.done(`${round} changes at ${bpm} a minute.`); }
        ctx.play([beat % 4 ? 'click' : 'snare'], { loud: .5 });
        if (c < 0) say.tell(`${beat + 1}...`); else if (beat % 4 === 0) { shapes.forEach((d, i) => d.classList.toggle('on', i === k)); say.tell(`${s.chords[k].name}! Next: ${s.chords[(k + 1) % s.chords.length].name}`, 'good'); }
        beat++; run = life.later(tick, 60000 / bpm);
      };
      const go = button('Change on the beat', () => { if (run) return stop(); beat = 0; go.textContent = 'Stop'; tick(); }, 'btn go');
      // The microphone hears one string at a time: every note of the shape, from the lowest string up.
      const mic = kit.device(ctx, life, 'mic', ['Check my strings', 'Stop checking'], say.tell, d => {
        const todo = s.chords.flatMap(c => heard(c).map((n, i) => ({ n, c, i, of: heard(c).length }))); let at = 0, same = 0;
        const ask = () => say.tell(`${todo[at].c.name}: pluck string ${todo[at].i + 1} of ${todo[at].of}, starting at the ${s.instrument === 'guitar' ? 'thickest one you play' : 'one nearest to your face'}.`); ask();
        return d.listen('mic.pitch', {}, e => {
          if (at >= todo.length || !e.midi || e.clarity < .9) { same = 0; return; } const t = todo[at];
          if (e.midi === t.n) { if (++same < 2) return; same = 0; at++; if (at >= todo.length) { say.tell('Every string rings the right note!', 'good'); ctx.done('Every string rings the right note!'); } else ask(); }
          else if (at && e.midi === todo[at - 1].n) same = 0;  // the last string still rings
          else say.tell(`I hear ${nameOf(e.midi)}, I want ${nameOf(t.n)}. Press close to the fret, or check your tuning.`, 'bad');
        });
      });
      box.append(el('div', { class: 'pt-chords' }, ...shapes), say, el('div', { class: 'row' }, s.chords.length > 1 && go, s.chords.length > 1 && button('Slower', () => set(bpm - 5)), s.chords.length > 1 && speed, s.chords.length > 1 && button('Faster', () => set(bpm + 5)), mic, s.chords.length < 2 && button('It rings clean', () => ctx.done(`${s.chords[0].name} rings clean!`))));
      return { stop: life.stop };
    },
  };
  // The usual chord picture: strings go up and down, the lowest string on the left, the number is the finger.
  function diagram(c, instrument) {
    const NS = 'http://www.w3.org/2000/svg', n = c.frets.length, top = Math.max(...c.frets.map(f => f || 0)), low = Math.min(...c.frets.filter(f => f)), base = top > 4 ? low : 1, gap = 24, X = i => 34 + i * gap, Y = f => 34 + f * 30;
    const svg = document.createElementNS(NS, 'svg'), add = (tag, at, words) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (words !== undefined) e.textContent = words; svg.append(e); return e; };
    svg.setAttribute('viewBox', `0 0 ${X(n - 1) + 24} 168`); svg.setAttribute('role', 'img');
    const strings = instrument === 'guitar' ? ['low E', 'A', 'D', 'G', 'B', 'high E'] : ['G', 'C', 'E', 'A'];
    svg.setAttribute('aria-label', `${c.name}: ${c.frets.map((f, i) => `${strings[i]} string ${f === null ? 'not played' : f === 0 ? 'open' : `fret ${f}, finger ${c.fingers[i]}`}`).join('; ')}`);
    for (let i = 0; i < n; i++) add('line', { x1: X(i), x2: X(i), y1: Y(0), y2: Y(4), class: 'wire' });
    for (let f = 0; f <= 4; f++) add('line', { x1: X(0), x2: X(n - 1), y1: Y(f), y2: Y(f), class: f === 0 && base === 1 ? 'nut' : 'wire' });
    if (base > 1) add('text', { x: 12, y: Y(.5) + 5, class: 'mark' }, base);
    for (let g = 1; g <= 4; g++) {  // one finger over several strings is a bar
      const at = c.fingers.flatMap((x, i) => x === g ? [i] : []); if (!at.length) continue;
      const y = Y(c.frets[at[0]] - base + .5); if (at.length > 1) add('line', { x1: X(at[0]), x2: X(at.at(-1)), y1: y, y2: y, class: 'barre' });
      for (const i of at) { add('circle', { cx: X(i), cy: y, r: 10.5, class: 'dot' }); add('text', { x: X(i), y: y + 4.5, class: 'finger' }, g); }
    }
    c.frets.forEach((f, i) => { if (!f) add('text', { x: X(i), y: 24, class: 'mark' }, f === null ? 'x' : 'o'); });
    return el('div', { class: 'pt-chord' }, el('h3', null, c.name), svg);
  }

  // ---------- rhythm ----------
  // How far each tap is from the hit it belongs to, in milliseconds. A tap belongs to the nearest free hit within half of the smallest gap.
  function judge(hits, taps, near) {
    const free = [...taps], out = hits.map(h => {
      let best = -1; free.forEach((t, i) => { if (Math.abs(t - h) <= near && (best < 0 || Math.abs(t - h) < Math.abs(free[best] - h))) best = i; });
      return best < 0 ? null : Math.round(free.splice(best, 1)[0] - h);
    });
    return { off: out, extra: free.length };
  }
  const rhythm = {
    judge,
    clean(spec) {
      const bpm = Math.round(number(spec.bpm, 'bpm', 30, 240)), beats = Math.round(number(spec.beats, 'beats', 2, 12, 4)), bars = Math.round(number(spec.bars, 'bars', 1, 8, 2));
      const hits = [...new Set(list(spec.hits, 'hits', 1, 24).map(h => Math.round(number(h, 'a hit', 1, beats + .99) * 12) / 12))].sort((a, b) => a - b);
      return { bpm, beats, hits, bars: Math.max(1, Math.min(bars, Math.floor(20000 / (beats * 60000 / bpm)) || 1)) };
    },
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(); let bpm = s.bpm, run = null, taps = null, quietClick = false;
      const cells = el('div', { class: 'pt-beats', style: `--n:${s.beats}` }), marks = [];
      for (let b = 1; b <= s.beats; b++) cells.append(el('span', { style: `left:${(b - 1) / s.beats * 100}%` }, b));
      for (const h of s.hits) { const m = el('i', { style: `left:${(h - 1) / s.beats * 100}%` }); marks.push(m); cells.append(m); }
      const head = el('b'); cells.append(head);
      const speed = el('span', { class: 'pt-num' }, `${bpm} a minute`), set = n => { if (run) return; bpm = Math.max(30, Math.min(240, n)); speed.textContent = `${bpm} a minute`; };
      const pad = el('button', { type: 'button', class: 'pt-pad', disabled: true }, 'Tap here or press space');
      const hit = () => { if (!taps) return; taps.push(performance.now()); pad.classList.add('hit'); life.later(() => pad.classList.remove('hit'), 90); };
      pad.addEventListener('pointerdown', e => { e.preventDefault(); hit(); }); pad.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hit(); } });
      function sound(mine) {
        const ms = 60000 / bpm; for (let b = 0; b < s.beats; b++) ctx.play(['click'], { at: b * ms / 1000, loud: b ? .4 : .8 });
        if (mine) for (const h of s.hits) ctx.play(['snare'], { at: (h - 1) * ms / 1000, loud: .7 });
      }
      const stop = () => { run?.(); run = null; taps = null; pad.disabled = true; head.hidden = true; start.textContent = 'Start'; };
      // One bar to count in, then the learner's bars. The page draws and clicks from the same clock.
      function play(mine) {
        stop(); const ms = 60000 / bpm, bar = s.beats * ms, bars = mine ? 1 : s.bars, t0 = performance.now() + 120, begin = t0 + (mine ? 0 : bar); let k = -1, frame = 0;
        marks.forEach(m => { m.className = ''; }); head.hidden = false; start.textContent = 'Stop'; if (!mine) { taps = []; pad.disabled = false; pad.focus({ preventScroll: true }); }
        const total = bars + (mine ? 0 : 1);
        const draw = () => {
          const now = performance.now(), at = now - t0, b = Math.floor(at / bar);
          if (b > k && b < total) { k = b; if (mine || !quietClick) sound(mine); }
          if (at >= 0) { head.style.left = `${Math.max(0, at % bar) / bar * 100}%`; if (!mine && b < 1) say.tell(`Count with me: ${Math.min(s.beats, Math.floor(at / ms) + 1)}`); else if (!mine) say.tell('Go!', 'good'); }
          if (at < total * bar + (mine ? 0 : 200)) { frame = requestAnimationFrame(draw); return; }
          const got = taps; stop(); if (!mine) result(got, begin, ms, bar);
        };
        frame = requestAnimationFrame(draw); run = life.add(() => cancelAnimationFrame(frame));
      }
      function result(got, begin, ms, bar) {
        const all = Array.from({ length: s.bars }, (_, b) => s.hits.map(h => begin + b * bar + (h - 1) * ms)).flat();
        const gap = Math.min(...all.slice(1).map((t, i) => t - all[i]), ms), near = Math.min(gap / 2, 260), fine = Math.min(110, gap * .3), r = judge(all, got, near);
        marks.forEach((m, i) => { const mine = r.off.filter((_, k) => k % s.hits.length === i); m.className = mine.every(o => o !== null && Math.abs(o) <= fine) ? 'good' : 'bad'; });
        const good = r.off.filter(o => o !== null && Math.abs(o) <= fine).length, seen = r.off.filter(o => o !== null), mean = seen.length ? Math.round(seen.reduce((a, b) => a + b, 0) / seen.length) : 0;
        if (!got.length) return say.tell('I got no taps. Tap the big pad, press space, or clap with the microphone on.', 'bad');
        const lean = Math.abs(mean) < 35 ? '' : mean < 0 ? ` You are about ${-mean} thousandths of a second early: wait for the click.` : ` You are about ${mean} thousandths of a second late. Bluetooth sound can cause that too.`;
        const extra = r.extra ? ` ${r.extra} ${r.extra === 1 ? 'tap was' : 'taps were'} extra.` : '';
        if (good === all.length && !r.extra) { say.tell(`All ${good} right on time! Go 5 faster?`, 'good'); return ctx.done(`All ${good} on time at ${bpm} a minute!`); }
        say.tell(`${good} of ${all.length} on time.${extra}${lean}${good * 2 < all.length ? ' Try it 10 slower.' : ''}`, good * 5 >= all.length * 4 ? 'good' : 'bad');
      }
      const start = button('Start', () => run ? stop() : play(false), 'btn go');
      const mic = kit.device(ctx, life, 'mic', ['Hear my claps', 'Stop listening'], say.tell, d => { quietClick = true; say.tell('The click is silent now, so I only hear you. Follow the moving line.'); const off = d.listen('mic.onset', {}, hit); return () => { off(); quietClick = false; }; });
      box.append(cells, say, pad, el('div', { class: 'row' }, start, button('Hear it first', () => play(true)), button('Slower', () => set(bpm - 5)), speed, button('Faster', () => set(bpm + 5)), mic)); head.hidden = true;
      return { stop: life.stop };
    },
  };

  // ---------- pitch: hold each note. Any octave counts, because voices differ ----------
  const pitch = {
    clean: spec => ({ notes: list(spec.notes, 'notes', 1, 8).map(n => note(n, 28, 96)), long: number(spec.long, 'long', .3, 10, 1.5) }),
    // How far off, in hundredths of a half step, from the wanted note in the nearest octave.
    off: (hz, midi) => { const d = (69 + 12 * Math.log2(hz / 440) - midi) * 100; return Math.round(d - 1200 * Math.round(d / 1200)); },
    mount(box, s, ctx) {
      const life = kit.life(), say = kit.line(), big = el('p', { class: 'pt-big' }), needle = el('i'), fill = el('b'), meter = el('div', { class: 'pt-meter', role: 'img', 'aria-label': 'How high or low you are' }, el('span', null, 'too low'), el('span', null, 'just right'), el('span', null, 'too high'), needle), hold = el('div', { class: 'pt-hold' }, fill);
      let at = 0, kept = 0, last = 0, heard = 0;
      const show = () => { big.textContent = at >= s.notes.length ? 'You held them all!' : `${s.notes[at].name}, ${s.long} seconds${s.notes.length > 1 ? ` (${at + 1} of ${s.notes.length})` : ''}`; fill.style.width = `${Math.min(100, kept / s.long * 100)}%`; };
      const pass = () => { kept = 0; at++; show(); if (at >= s.notes.length) { say.tell('Steady and in tune!', 'good'); ctx.done('You held every note!'); } else say.tell(`Yes! Now ${s.notes[at].name}.`, 'good'); };
      const mic = kit.device(ctx, life, 'mic', ['Listen to me', 'Stop listening'], say.tell, d => {
        say.tell('Sing or play the note and hold it.'); heard = performance.now();
        const watch = life.every(() => { if (at < s.notes.length && performance.now() - heard > 6000) { heard = performance.now(); say.tell('I heard no clear note. Come closer, or play a bit louder.', 'bad'); } }, 1000);
        const off = d.listen('mic.pitch', {}, e => {
          const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now; if (at >= s.notes.length) return;
          if (!e.hz || e.clarity < .85) { needle.hidden = true; return; } heard = now;
          const o = pitch.off(e.hz, s.notes[at].midi); needle.hidden = false; needle.style.left = `${50 + Math.max(-300, Math.min(300, o)) / 6}%`; needle.className = Math.abs(o) <= 40 ? 'good' : '';
          if (Math.abs(o) <= 40) { kept += dt; show(); if (kept >= s.long) pass(); } else { kept = Math.max(0, kept - dt); show(); say.tell(`I hear ${nameOf(e.midi)}. ${o < 0 ? 'Go higher.' : 'Go lower.'}`); }
        });
        return () => { off(); watch(); needle.hidden = true; };
      });
      needle.hidden = true;
      box.append(big, meter, hold, say, el('div', { class: 'row' }, button('Hear the note', () => { if (at < s.notes.length) ctx.play([s.notes[at].midi], { long: Math.min(4, s.long), kind: 'soft' }); }), mic, button('I held it', () => { if (at < s.notes.length) pass(); }), button('Start again', () => { at = kept = 0; say.tell(''); show(); }))); show();
      return { stop: life.stop };
    },
  };

  const tools = { piano, fretboard, rhythm, pitch };
  if (isNode) module.exports = { ...tools, note }; else Object.assign(root.PracticeTools ??= {}, tools);
})(this);
