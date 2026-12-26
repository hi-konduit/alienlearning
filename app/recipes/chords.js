// Recipe: your first chords on a piano you can tap, or on a real MIDI keyboard. Both act the same.
// run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const M = live.lib.music, W = live.w, H = live.h;
    const keys = M.piano({ from: 60, to: 84, x: 30, y: 312, w: W - 60, h: 200 });
    const WHITE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], BLACK = [1, 3, 6, 8, 10], GREEN = '#6ce600';
    const GOAL = 0, CHANGE = 1, SONG = 2, BEAT = 700;  // one beat in ms; 4 beats to a chord
    const SONG_CHORDS = [['C', 4], ['G', 4], ['Am', 4], ['F', 4]];
    const STEPS = [
      ['Find middle C', 'Find C4, the middle C! It has a dot on it.', 'Tap the key with the dot: middle C, C4.'],
      ['Build C major', 'C, then E, then G. That is C major!', 'Tap C4, E4 and G4. Each key stays down.'],
      ['The change: F and G', 'Now change to F major. Then G major!', 'Tap F4, A4, C5 for F. Then G4, B4, D5 for G.'],
      ['Play C, G, Am, F', 'Four chords, four beats each. I keep the beat!', 'Tap C, G, Am and F. Hold each chord 4 beats.'],
    ];
    let step = 0, want = [60], held = new Set(), late = [], wrongKey = null, marksOn = true, lastTap = 0;
    let busy = false, from = 0, bar = -1, tick = -1, score = 0, verdict = '', over = false, done = false, wrongs = 0;
    let note = STEPS[0][1];
    live.step(0, 'now');
    live.stat('Chords right', '0 of 4');

    // Where a key is, in plain words. "E4 is the next white key to the right."
    function where(m) {
      const name = M.noteName(m), oct = Math.floor(m / 12) - 1, p = ((m % 12) + 12) % 12;
      if (BLACK.includes(p)) {
        const lo = WHITE[(p - 1 + 12) % 12], hi = WHITE[(p + 1) % 12], hiOct = hi === 'C' ? oct + 1 : oct;
        return `${name} is the black key between ${lo}${oct} and ${hi}${hiOct}.`;
      }
      const i = WHITE.findIndex(w => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[w] === p);
      if (i === 0) return `${name} is the white key just to the left of D${oct}.`;
      return `${name} is the next white key to the right of ${WHITE[i - 1]}${oct}.`;
    }
    const text = list => list.map(M.noteName).join(', ');
    const nextKey = list => { const left = list.filter(m => !held.has(m)); return left.length ? `Next: ${M.noteName(left[0])}.` : ''; };
    const top = () => Math.max(...held);
    function wrong(m, say) { wrongKey = { m, say }; wrongs++; note = say; live.say(say); }
    function keyDown(m) { held.add(m); late = []; live.play(m, { kind: 'piano', long: .8, loud: .7 }); }
    // A key the learner pressed: by tap or by a real keyboard.
    function press(m) {
      if (over || !Number.isInteger(m) || m < keys.from || m > keys.to) return;
      if (step === SONG) songPress(m); else learnPress(m);
    }
    function learnPress(m) {
      if (busy) return;
      if (!want.includes(m)) { wrong(m, `That was ${M.noteName(m)}. ${where(want.find(x => !held.has(x)))}`); return; }
      wrongKey = null;
      if (held.has(m)) return;
      if (held.size && m < top()) late.push(m);  // pressed out of order, from the top down
      keyDown(m);
      const left = want.filter(x => !held.has(x));
      if (left.length) { note = `${held.size > 1 ? `Good, ${text([...held])}. ` : ''}${nextKey(want)}`; if (held.size > 1) live.say(note); return; }
      complete();
    }
    function complete() {
      const name = M.chordName([...held]) || text([...held]);
      live.stat('Chord', name);
      if (step === GOAL) {
        note = 'That is middle C, C4. C major is built on it.'; live.say('Yes! Middle C. Now we build C major!');
        live.step(0, 'done'); step = CHANGE; live.step(1, 'now'); want = [60, 64, 67]; held = new Set();
      } else if (step === CHANGE && want[0] === 60) {
        note = 'C major! C, E, G. It sounds happy.'; live.say('C major! Now change to F major.');
        want = [65, 69, 72]; held = new Set();
      } else if (step === CHANGE && want[0] === 65) {
        note = 'F major! Now change to G major.'; live.say('F major! Now change to G major.');
        want = [67, 71, 74]; held = new Set();
      } else if (step === CHANGE) {
        note = 'G major! You can change chords.'; live.say('G major! You can change chords!');
        live.step(1, 'done'); step = SONG; live.step(2, 'now'); startSong();
      }
    }

    // ---- step 4: C, G, Am, F, 4 beats each. Every chord gets its own bar on one steady beat. ----
    function startSong() {
      from = performance.now() + 1800; bar = -1; tick = -1; score = 0; held = new Set(); late = []; wrongKey = null; verdict = ''; busy = false; done = false;
      live.stat('Chords right', '0 of 4');
      for (let i = 0; i < 4; i++) live.play('click', { at: i * BEAT / 1000, long: .05, kind: 'beep', loud: .6 });  // count in: 1, 2, 3, 4
      note = 'Count with me: 1, 2, 3, 4. Then C.';
    }
    function songPress(m) {
      const now = performance.now(), b = Math.floor((now - from) / (4 * BEAT)) - 1;
      if (done || now < from || b < 0) return;
      if (b >= SONG_CHORDS.length) { wrong(m, 'That song is done. Press Start to play it again.'); return; }
      const [name] = SONG_CHORDS[b], list = M.chord(name);
      if (!list.includes(m)) { wrong(m, `That was ${M.noteName(m)}. ${name} needs ${text(list)}.`); return; }
      wrongKey = null;
      if (held.has(m)) return;
      if (now - lastTap > 1500) { held = new Set(); late = []; }  // a pause starts the chord again
      lastTap = now;
      if (held.size && m < top()) late.push(m);
      keyDown(m);
      const left = list.filter(x => !held.has(x));
      if (left.length) { note = `${held.size > 1 ? `Good, ${text([...held])}. ` : ''}${nextKey(list)}`; if (held.size > 1) live.say(note); return; }
      busy = true;
      if (now > from + (b + 1) * 4 * BEAT) {  // too late: the next bar has begun
        busy = false; verdict = 'late'; note = `Too late for ${name}. Wait for the next bar.`; held = new Set(); live.say(note); return;
      }
      const good = late.length === 0;
      if (good) score++;
      verdict = good ? 'right' : 'late';
      live.stat('Chords right', `${score} of ${b + 1}`);
      note = good ? `${name} right!` : `${name} right, but tap from the lowest key up.`;
      live.say(good ? `${name}!` : `${name}. Try from the lowest key up.`);
      busy = false; held = new Set(); late = [];
    }
    // Called from draw: at each new bar the beat starts the chord's sound. The sound follows the beat on its own.
    function beatSounds(now) {
      if (!from || done) return;
      const b = Math.floor((now - from) / (4 * BEAT)) - 1;
      if (b > bar) {
        bar = b;
        if (b < SONG_CHORDS.length) {
          live.play('click', { at: 0, long: .05, kind: 'beep', loud: .45 });
          live.play(M.chord(SONG_CHORDS[b][0]), { kind: 'soft', long: SONG_CHORDS[b][1] * BEAT / 1000 * .85, loud: .55 });
          held = new Set(); late = []; wrongKey = null; verdict = '';
          note = `Now ${SONG_CHORDS[b][0]}. Tap it before the bar ends.`;
        } else if (b >= SONG_CHORDS.length + 1) endSong();  // a beat after the last chord ends
      }
      const beat = Math.floor((now - from) / BEAT);
      if (b < SONG_CHORDS.length && beat > tick) { tick = beat; if (beat % 4 !== 0) live.play('click', { at: 0, long: .05, kind: 'beep', loud: .3 }); }
    }
    function endSong() {
      done = true; live.step(2, 'done');
      note = `${score} of 4 chords right. Press Start again for one more try.`;
      live.say(score === 4 ? 'All four chords! You are a star!' : 'Good try! One more time!');
      live.button('Stop and see my summary', () => live.finish(`In C, G, Am and F each for 4 beats, ${score} of 4 chords were tapped in before the bar ended${score < 4 ? ` and ${4 - score} were late or missed` : ''}. ${wrongs} wrong key${wrongs === 1 ? '' : 's'} on the way. In step 4 the chord sound and the beat play by themselves, so they go on without you.`));
    }
    // A tap on the picture or a key on a real MIDI keyboard.
    live.tap(p => { if (p) press(keys.at(p.x, p.y)); });
    live.on('midi.note', e => {
      if (!e || typeof e.midi !== 'number' || !Number.isFinite(e.midi)) return;
      const m = Math.round(e.midi);
      if (e.on && (m < keys.from || m > keys.to)) { if (!busy && !over) note = `${M.noteName(m)} is off the piano on the screen.`; return; }
      if (e.on) press(m);
    });
    live.button('Start', () => { if (step === SONG && !over) startSong(); });
    const showMe = () => { marksOn = !marksOn; live.button('Show me', null); live.button('Show me', showMe); };
    live.button('Show me', showMe);

    // ---- the picture ----
    function wrap(g, words, cx, y, max, line) {
      const out = []; let cur = '';
      for (const w of String(words || '').split(' ')) { const next = cur ? cur + ' ' + w : w; if (cur && g.measureText(next).width > max) { out.push(cur); cur = w; } else cur = next; }
      if (cur) out.push(cur);
      out.slice(0, 2).forEach((l, i) => g.fillText(l, cx, y + i * line));
    }
    function roundRect(g, x, y, w, h, r) {
      g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    }
    live.draw((g, t) => {
      const now = Number.isFinite(t) ? t : performance.now();
      g.fillStyle = 'rgba(10,33,0,.94)'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = GREEN; g.font = 'bold 26px sans-serif'; g.fillText(STEPS[step][0], W / 2, 30);
      const b = step === SONG ? bar : -1, barAt = Math.max(0, Math.min(3, b)), beat = from ? Math.floor((now - from) / BEAT) : -1;
      // Big words: the chord you are building, or the chord of this bar.
      const list = [...held].sort((a, c) => a - c);
      const big = step === SONG ? (b >= 0 && b < 4 ? SONG_CHORDS[b][0] : '♪') : list.length ? M.chordName(list) || text(list) : M.noteName(want[0]);
      g.fillStyle = '#fff'; g.font = 'bold 74px sans-serif'; g.fillText(big, W / 2, 96);
      // The four chords of the song as a bar row, with 4 beat dots in each.
      if (step === SONG) {
        const bw = (W - 80) / 4;
        SONG_CHORDS.forEach(([name], i) => {
          const x = 40 + i * bw + 5, on = i === b, past = i < b;
          g.fillStyle = on ? GREEN : past ? '#2c5a10' : '#1c3a0a'; roundRect(g, x, 150, bw - 10, 64, 10); g.fill();
          g.fillStyle = on || past ? '#111' : '#d6efc4'; g.font = 'bold 26px sans-serif'; g.fillText(name, x + (bw - 10) / 2, 170);
          for (let d = 0; d < 4; d++) { g.beginPath(); g.arc(x + (bw - 10) / 2 + (d - 1.5) * 26, 198, 7, 0, 7); g.fillStyle = on && beat % 4 === d ? '#111' : 'rgba(0,0,0,.25)'; g.fill(); }
        });
        g.fillStyle = '#b8f58a'; g.font = '22px sans-serif';
        g.fillText(b < -1 ? `Get ready` : b === -1 ? 'Count in' : b >= 0 && b < 4 ? `Beat ${((beat % 4) + 4) % 4 + 1}` : '', W / 2, 240);
      } else {
        const sub = list.length > 1 ? `${text(list)}  makes  ${M.chordName(list) || '?'}` : want.length > 1 ? `Tap ${text(want)}` : 'Middle C has a dot on it';
        g.fillStyle = '#b8f58a'; g.font = '24px sans-serif'; g.fillText(sub, W / 2, 168);
      }
      // What to do now, or which key was wrong.
      const line = wrongKey ? wrongKey.say : note;
      g.fillStyle = wrongKey ? '#ffd600' : '#fff'; g.font = `bold ${String(line).length > 60 ? 22 : 28}px sans-serif`;
      wrap(g, line, W / 2, 282, W - 80, 30);
      // The piano. Marks show the wanted keys; in step 4 only when Show me is on.
      const marks = {}, markFor = step === SONG ? (marksOn ? M.chord(SONG_CHORDS[barAt][0]) : []) : want;
      for (const m of markFor) marks[m] = GREEN;
      keys.draw(g, { down: [...held], marks, names: true });
      if (step === SONG) beatSounds(now);
    });
  }
  window.Recipes ??= [];
  window.Recipes.push({
    id: 'chords', title: 'Play your first chords', blurb: 'Find middle C, build C major, then play C, G, Am, F with a beat.', match: /piano|chord|keyboard|music|song|guitar/i,
    plan: {
      title: 'Play your first chords', why: 'You tap a big piano on the screen, or play a real MIDI keyboard, and hear every chord with a beat.',
      needs: [{ kind: 'midi', streams: { 'midi.note': {} }, why: 'or play a real keyboard', must: false }],
      backdrop: null, libs: ['music'], safety: '', steps: 4,
      setup: 'No piano needed: tap the keys on the screen. A MIDI keyboard is nice too: plug it in with its USB cable.',
      steps: [
        { title: 'Find middle C', say: 'Find C4, the middle C! It has a dot on it.', do: 'Tap the key with the dot: middle C, C4.' },
        { title: 'Build C major', say: 'C, then E, then G. That is C major!', do: 'Tap C4, E4 and G4. Each key stays down.' },
        { title: 'The change: F and G', say: 'Now change to F major. Then G major!', do: 'Tap F4, A4, C5 for F. Then G4, B4, D5 for G.' },
        { title: 'Play C, G, Am, F', say: 'Four chords, four beats each. I keep the beat!', do: 'Tap C, G, Am and F. Hold each chord 4 beats.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
