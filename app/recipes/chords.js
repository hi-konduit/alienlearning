// Recipe: your first chords on a piano you can tap, or on a real MIDI keyboard. Both act the same.
// run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const M = live.lib.music, W = live.w, H = live.h;
    const keys = M.piano({ from: 60, to: 84, x: 30, y: 312, w: W - 60, h: 200 });
    const WHITE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], WHITE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, BLACK = [1, 3, 6, 8, 10], GREEN = '#6ce600';
    const GOAL = 0, BUILD = 1, CHANGE = 2, SONG = 3, BEAT = 700, BEATS = 4;  // one beat in ms; 4 beats to a chord
    // The chords of the song on the screen keyboard (from C4 up): C4 E4 G4, G4 B4 D5, A4 C5 E5, F4 A4 C5.
    const SONG_CHORDS = [['C', 4, [60, 64, 67]], ['G', 4, [67, 71, 74]], ['Am', 4, [69, 72, 76]], ['F', 4, [65, 69, 72]]];
    const SONG_NOTES = SONG_CHORDS.map(c => c[2]);
    const STEPS = [
      ['Find middle C', 'Find C4, the middle C! The marked key.', 'Tap the key with the dot: middle C, C4.'],
      ['Build C major', 'C, then E, then G. Bam! C major!', 'Tap C4, E4 and G4. Each key stays down.'],
      ['Change chords: F and G', 'Now F major. Then G major!', 'Tap F4, A4, C5 for F. Then G4, B4, D5 for G.'],
      ['Play C, G, Am, F', 'Four chords, four beats each. I keep the beat!', 'Tap C, G, Am and F, one chord for each bar.'],
    ];
    let step = 0, want = [60], held = new Set(), wrongKey = null, marksOn = false;
    let clearAt = 0, markLit = [], lastNow = -1, songMs = 0, from = 0, bar = -1, tick = -1, rightBars = 0, lastBeat = false, over = false, done = false, wrongs = 0, wrongTap = -1;
    let note = STEPS[0][1];
    live.step(0, 'now');
    live.stat('Chords right', '0 of 4');

    // Where a key is, in plain words. "C4 is the white key just to the left of D4."
    function where(m) {
      const name = M.noteName(m), oct = Math.floor(m / 12) - 1, p = ((m % 12) + 12) % 12;
      if (BLACK.includes(p)) {
        const lo = WHITE[(p - 1 + 12) % 12], hi = WHITE[(p + 1) % 12], hiOct = hi === 'C' ? oct + 1 : oct;
        return `${name} is the black key between ${lo}${oct} and ${hi}${hiOct}.`;
      }
      const i = WHITE.findIndex(w => WHITE_PC[w] === p);
      if (i === 0) return `${name} is the white key just to the left of D${oct}.`;
      return `${name} is the next white key to the right of ${WHITE[i - 1]}${oct}.`;
    }
    const text = list => list.map(M.noteName).join(', ');
    const nextKey = list => { const left = list.filter(m => !held.has(m)); return left.length ? `Next: ${M.noteName(left[0])}.` : ''; };
    const bit0 = bits => { let c = 0; for (let x = bits; x; x &= x - 1) c++; return c; };  // how many chords are right so far
    // A wrong key is counted once for the summary, not once for every tap on it; another key pressed correctly
    // in the same chord starts a new wrong-key count. Stray keys in the count-in and wrong keys in the song
    // are said but not added: the song's bars move on, so they were not keys of the lesson.
    function wrong(m, say) { wrongKey = { m, say }; if (step !== SONG && m !== wrongTap) wrongs++; wrongTap = m; note = say; live.say(say); }
    function keyDown(m) { held.add(m); live.play(m, { kind: 'piano', long: .8, loud: .7 }); }
    // A key the learner pressed: a tap on the picture or a key on a real MIDI keyboard (they act the same).
    function press(m) {
      if (over || !Number.isInteger(m) || m < keys.from || m > keys.to) return;
      if (step === SONG) songPress(m);
      if (step !== SONG) learnPress(m);  // a tap that played the song (or wronged in it) does not also build a chord
    }
    function learnPress(m) {
      const left = want.filter(x => !held.has(x));
      if (!left.length) return;  // the whole chord is still down, lit for a moment: no more keys to add
      const need = want.length > 1 ? left : want;  // one key: always the first key to find; a chord: the next missing one
      if (!need.includes(m)) { wrong(m, `That was ${M.noteName(m)}. ${where(need[0])}`); return; }
      wrongKey = null;
      if (held.has(m)) return;
      keyDown(m);
      // The stat names the chord when it is complete ("C major"), and before that lists the keys down so far ("C, E").
      const now = [...held].sort((a, c) => a - c);
      live.stat('Chord', M.chordName(now) || (left.length > 1 ? text(now) : M.chordName(want) || text(now)));
      if (left.length > 1) { note = `${held.size > 1 ? `Nice, ${text(now)}. ` : ''}${nextKey(left)}`; if (held.size > 1) live.say(note); return; }
      // The whole chord is down: it sounds together for a moment, then moves on.
      clearAt = lastNow + 900; markLit = want;
      live.play(want, { kind: 'soft', long: .85, loud: .65 });
      held = new Set();  // the chord is done and the next step starts at once
      complete();
    }
    function complete() {
      if (step === GOAL) {
        note = 'That is middle C, C4. C major is built on it.'; live.say('Yes! Middle C. Now we build C major!');
        live.step(0, 'done'); step = BUILD; live.step(1, 'now'); want = [60, 64, 67]; held = new Set();
      } else if (step === BUILD) {
        live.step(1, 'done'); step = CHANGE; live.step(2, 'now');
        note = 'C major! C, E, G. It sounds happy.'; live.say('C major! Boom! Now change to F major.');
        want = [65, 69, 72]; held = new Set();
      } else if (step === CHANGE && want[0] === 65) {
        note = 'F major! Now change to G major.'; live.say('F major! You are changing chords! Now G major.');
        want = [67, 71, 74]; held = new Set();
      } else if (step === CHANGE) {
        note = 'G major! You can change chords.'; live.say('G major! You can change chords! Now a real song!');
        live.step(2, 'done'); step = SONG; live.step(3, 'now'); startSong();
      }
    }

    // ---- step 4: C, G, Am, F, 4 beats each. Every chord gets its own bar on one steady beat. ----
    // The song keeps its own time (songMs): draw's t may start at zero while performance.now() does not.
    function startSong() {
      songMs = lastNow >= 0 ? lastNow : 0; from = songMs + BEATS * BEAT; bar = -1; tick = -1; rightBars = 0; lastBeat = false;
      held = new Set(); wrongKey = null; clearAt = 0; markLit = []; done = false;
      live.stat('Chords right', '0 of 4');
      for (let i = 0; i < 4; i++) live.play('click', { at: i * BEAT / 1000, long: .05, kind: 'beep', loud: .6 });  // count in: 1, 2, 3, 4
      note = 'Count with me: 1, 2, 3, 4. Then tap C.';
    }
    // The bar of the song that is playing: -1 during the count-in, 4 once the song is over.
    const barAt = now => Math.max(-1, Math.floor((now - from) / (BEATS * BEAT)));
    function songPress(m) {
      const now = songMs, b = barAt(now);
      if (done || over) return;  // the song is over: Start plays it again
      if (b >= SONG_CHORDS.length) { endSong(); return; }
      if (b >= 0 && (rightBars & (1 << b))) return;  // this bar is already right
      const [name, , list] = SONG_CHORDS[Math.max(0, b)], left = list.filter(x => !held.has(x));
      if (b < 0) { note = `Wait for the count: 1, 2, 3, 4. Then ${name}: ${text(list)}.`; return; }
      if (!list.includes(m)) { wrong(m, `That was ${M.noteName(m)}. ${name} needs ${text(list)}.`); return; }
      wrongKey = null;
      if (!left.length || held.has(m)) return;
      keyDown(m);
      if (left.length > 1) { note = `${held.size > 1 ? `Nice, ${text([...held])}. ` : ''}${nextKey(left)}`; if (held.size > 1) live.say(note); return; }
      rightBars |= 1 << b;
      live.stat('Chords right', `${bit0(rightBars)} of 4`);
      live.stat('Chord', M.chordName(list)); note = `${name} right!`;
      live.say(`${name}! That is ${bit0(rightBars)} of 4!`);
      held = new Set();
      clearAt = lastNow + 900; markLit = list;
    }
    // Called from draw. Each bar starts with its chord sounding by itself; in the last beat of a bar that is still not right,
    // the beat clicks louder and the chord's keys are marked. The song goes on without you.
    const BOUNCE = BEATS * BEAT / 1000 - .15;  // how long each bar's chord sounds
    function songFrame() {
      if (done || over || bar >= SONG_CHORDS.length) return;
      const now = songMs, b = barAt(now);
      if (b > bar) {
        bar = b; lastBeat = false;
        if (b < 0) return;
        if (b >= SONG_CHORDS.length) { endSong(); return; }
        const name = SONG_CHORDS[b][0];
        live.play(SONG_NOTES[b].slice(), { kind: 'soft', long: BOUNCE, loud: .6 });  // the whole chord, all at once
        if (!(rightBars & (1 << b))) { held = new Set(); wrongKey = null; note = `Here comes ${name}. Tap it with me!`; }
      }
      if (b < 0) return;
      // A quiet click on every beat; tick is the last beat that clicked, counted from the first beat of the song.
      const beat = Math.floor((now - from) / BEAT), beatInBar = beat - b * BEATS;
      if (beat > tick) { tick = beat; live.play('click', { loud: beatInBar === BEATS - 1 && !(rightBars & (1 << b)) ? .6 : .35 }); }
      if (beatInBar === BEATS - 1 && !lastBeat) {
        lastBeat = true;
        if (!(rightBars & (1 << b)) && !wrongKey) note = `Last beat for ${SONG_CHORDS[b][0]}. Tap it, or press Show me.`;
      }
    }
    function endSong() {
      done = true; live.step(3, 'done');
      const right = bit0(rightBars), missed = SONG_CHORDS.length - right;
      live.stat('Chords right', `${right} of 4`);
      note = `${right} of 4 chords right in time. ${missed ? `${missed} played for you. ` : ''}Press Start for one more go.`;
      live.say(right === 4 ? 'All four chords, right on the beat! You rock!' : right >= 2 ? 'Nice run! Press Start and go for four!' : 'Good start! Press Start and try again!');
      live.button('Stop and see my summary', () => live.finish(`C, G, Am and F, ${BEATS} beats each. ` +
        `In the song you played ${right} of 4 chords in time` +
        (missed ? `, and I played the other ${missed} for you` : '') +
        `. On the way there were ${wrongs} wrong key${wrongs === 1 ? '' : 's'}. ` +
        'The beat and the chords sound by themselves, so the song still plays even if you do not tap.'));
    }
    // A tap on the picture, or a key on a real MIDI keyboard.
    live.tap(p => { if (p && typeof p === 'object') press(keys.at(p.x, p.y)); });
    live.on('midi.note', e => {
      if (!e || typeof e !== 'object' || typeof e.midi !== 'number' || !Number.isFinite(e.midi)) return;
      const m = Math.round(e.midi);
      if (!e.on) return;
      if (m < keys.from || m > keys.to) { if (!over) { wrongKey = null; note = `${M.noteName(m)} is off the piano on the screen.`; } return; }
      press(m);
    });
    live.button('Start', () => { if (step === SONG && !over) startSong(); });
    // In step 4 the keys are not marked at first: Show me brings the marks back, and takes them away again.
    live.button('Show me', () => { if (step === SONG && !over) marksOn = !marksOn; });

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
      // The song's clock moves with draw's t (the first draw sets it, later draws add the time since the last one).
      if (lastNow >= 0 && now > lastNow) songMs += now - lastNow;
      lastNow = now;
      if (clearAt && now >= clearAt) { clearAt = 0; markLit = []; }
      if (step === SONG) songFrame();
      g.fillStyle = 'rgba(10,33,0,.94)'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = GREEN; g.font = 'bold 26px sans-serif'; g.fillText(STEPS[step][0], W / 2, 30);
      const b = step === SONG ? (done || over ? -1 : Math.max(-1, Math.min(4, barAt(songMs)))) : -1, barNow = Math.max(0, Math.min(3, b));
      const beatInBar = from && b >= 0 && b < 4 ? ((Math.floor((songMs - from) / BEAT) - (b + 1) * BEATS) + BEATS) % BEATS : -1;
      // Big words: the chord you are building, or the chord of this bar.
      const list = [...held].sort((a, c) => a - c);
      const big = step === SONG ? (b >= 0 && b < 4 ? SONG_CHORDS[b][0] : '\u266b') : list.length ? M.chordName(list) || text(list) : markLit.length > 1 ? M.chordName(markLit) : want.length > 1 ? M.chordName(want) : M.noteName(want[0]);
      g.fillStyle = '#fff'; g.font = 'bold 74px sans-serif'; g.fillText(big, W / 2, 96);
      // The four chords of the song as a row, with 4 beat dots in each.
      if (step === SONG) {
        const bw = (W - 80) / 4;
        SONG_CHORDS.forEach(([name], i) => {
          const x = 40 + i * bw + 5, on = i === b, right = !!(rightBars & (1 << i)), past = i < b;
          g.fillStyle = on ? GREEN : right ? '#2c8a08' : past ? '#2c5a10' : '#1c3a0a'; roundRect(g, x, 150, bw - 10, 64, 10); g.fill();
          g.fillStyle = on || right ? '#111' : '#d6efc4'; g.font = 'bold 26px sans-serif'; g.fillText(name, x + (bw - 10) / 2, 170);
          for (let d = 0; d < BEATS; d++) {
            const lit = past || right || (on && beatInBar >= d) || (on && d === 0 && beatInBar < 0);
            g.beginPath(); g.arc(x + (bw - 10) / 2 + (d - 1.5) * 26, 198, 7, 0, 7); g.fillStyle = lit ? '#111' : 'rgba(0,0,0,.25)'; g.fill();
          }
        });
        g.fillStyle = '#b8f58a'; g.font = '22px sans-serif';
        g.fillText(done ? 'Song over. Press Start for one more go.' : b === -1 ? 'Count in' : b >= 0 && b < 4 ? `Beat ${beatInBar + 1} of ${BEATS}` : '', W / 2, 240);
      } else if (markLit.length > 1 && !list.length) {
        g.fillStyle = '#6ce600'; g.font = 'bold 30px sans-serif'; g.fillText(`${M.chordName(markLit) || text(markLit)}! Hear it?`, W / 2, 168);
      } else {
        const sub = list.length > 1 ? `${text(list)}  makes  ${M.chordName(list) || '?'}` : want.length > 1 ? `Tap ${text(want)}` : 'Middle C has a green dot';
        g.fillStyle = '#b8f58a'; g.font = '24px sans-serif'; g.fillText(sub, W / 2, 168);
      }
      // What to do now, or which key was wrong.
      const line = wrongKey ? wrongKey.say : note;
      g.fillStyle = wrongKey ? '#ffd600' : '#fff'; g.font = `bold ${String(line).length > 60 ? 22 : 28}px sans-serif`;
      wrap(g, line, W / 2, 282, W - 80, 30);
      // The piano. Steps 1 to 3 mark the wanted keys; step 4 shows the names only, until Show me is pressed.
      const marks = {}, wanted = step === SONG ? (marksOn && !done && !over && b >= 0 && b < 4 && !(rightBars & (1 << b)) ? SONG_NOTES[barNow] : []) : want;
      for (const m of wanted) marks[m] = GREEN;
      const down = [...held, ...markLit];  // the chord just done stays lit for a moment
      keys.draw(g, { down, marks, names: () => true });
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
        { title: 'Find middle C', say: 'Find C4, the middle C! The marked key.', do: 'Tap the key with the dot: middle C, C4.' },
        { title: 'Build C major', say: 'C, then E, then G. Bam! C major!', do: 'Tap C4, E4 and G4. Each key stays down.' },
        { title: 'Change chords: F and G', say: 'Now F major. Then G major!', do: 'Tap F4, A4, C5 for F. Then G4, B4, D5 for G.' },
        { title: 'Play C, G, Am, F', say: 'Four chords, four beats each. I keep the beat!', do: 'Tap C, G, Am and F, one chord for each bar.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
