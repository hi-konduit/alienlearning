// Recipe: see the keys you play, their names and chords, then play a tune along. A MIDI keyboard is best; a microphone
// can follow one note at a time on a real piano or guitar. run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const { music: M } = live.lib, W = live.w, H = live.h, BEAT = 600;
    // Ode to Joy, the first line: note, and how many beats until the next one.
    const TUNE = [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, .5], [62, 2]];
    const held = new Set();
    let mic = false, shown = null, lowest = 48, heard = 0, playing = false, at = 0, lastAt = 0, wrong = 0, late = 0, early = 0, good = 0;
    let note = 'Play any key.', micNote = null, micTimes = 0, quiet = true, struck = false;

    function start() {
      playing = true; at = 0; wrong = late = early = good = 0; lastAt = 0;
      live.step(0, 'done'); live.step(1, 'now');
      note = `Start on ${M.noteName(TUNE[0][0])}. The key is marked.`; live.say('Play the green key, then the next one!');
    }
    function judge(midi, t) {
      const [want] = TUNE[at];
      // A microphone often hears a note an octave off, so there only the letter counts.
      if (mic ? (midi - want) % 12 !== 0 : midi !== want) {
        wrong++; note = `That was ${M.noteName(midi)}. Look for ${M.noteName(want)}.`;
        live.stat('Wrong keys', wrong); return;
      }
      let word = at === 0 ? 'Good! That starts the clock.' : 'Good!';
      if (at > 0) {
        const off = t - lastAt - TUNE[at - 1][1] * BEAT, room = Math.max(200, TUNE[at - 1][1] * BEAT * .35);
        if (off > room) { late++; word = 'Right key, a bit late.'; } else if (off < -room) { early++; word = 'Right key, a bit early.'; } else good++;
        // The first note starts the tune, so only the notes after it can be on time.
        live.stat('On time', `${good} of ${at} timed`);
      }
      note = word; lastAt = t; at++;
      if (at < TUNE.length) return;
      playing = false; live.step(1, 'done'); live.step(2, 'now');
      const sum = `Ode to Joy, all ${TUNE.length} notes, ${wrong} wrong key${wrong === 1 ? '' : 's'} on the way. The first note starts the clock. The other ${TUNE.length - 1}: ${good} on time, ${early} early, ${late} late.`;
      note = `Done! ${good} of ${TUNE.length - 1} on time, ${wrong} wrong key${wrong === 1 ? '' : 's'}.`; live.say(wrong ? 'You got to the end! Try for fewer wrong keys.' : 'Every key right! Wonderful!');
      live.button('Stop and see my summary', () => live.finish(sum));
    }
    function played(midi, t) {
      shown = midi; heard = t;
      if (midi < lowest || midi >= lowest + 36) lowest = Math.max(24, Math.min(72, midi - midi % 12 - 12));
      if (playing) judge(midi, t);
    }
    live.on('midi.note', e => {
      const was = playing; mic = false;
      if (e.on) { held.add(e.midi); played(e.midi, e.t); } else held.delete(e.midi);
      const chord = M.chordName([...held]);
      if (!playing && !was && e.on) note = chord || (held.size ? [...held].sort((a, b) => a - b).map(M.noteName).join('  ') : note);
      if (chord) live.stat('Chord', chord);
    });
    // A new note by ear: the same pitch twice in a row, after quiet, a new strike or another note.
    live.on('mic.onset', () => { struck = true; });
    live.on('mic.pitch', e => {
      if (e.hz == null || e.clarity < .85) { quiet = true; micTimes = 0; return; }
      micTimes = e.midi === micNote ? micTimes + 1 : 1;
      const other = e.midi !== micNote;
      micNote = e.midi;
      if (micTimes === 2 || (micTimes > 2 && struck)) {
        if (quiet || struck || other) { mic = true; played(e.midi, e.t); if (!playing) note = M.noteName(e.midi); }
        quiet = false; struck = false;
      }
    });
    live.button('Play the tune', start);

    const BLACK = [1, 3, 6, 8, 10];
    live.draw(g => {
      g.fillStyle = 'rgba(10,33,0,.94)'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.font = 'bold 72px sans-serif'; g.fillText(shown == null ? '♪' : M.noteName(shown), W / 2, 80);
      g.font = `bold ${note.length > 50 ? 24 : 32}px sans-serif`; g.fillText(note, W / 2, 165);
      const white = [];
      for (let m = lowest; m < lowest + 36; m++) if (!BLACK.includes(m % 12)) white.push(m);
      const w = (W - 40) / white.length, top = 230, tall = 270;
      const want = playing ? TUNE[at][0] : null, lit = m => held.has(m) || (mic && shown === m && performance.now() - heard < 500);
      const key = (m, x, wide, high, plain) => {
        g.fillStyle = lit(m) ? '#ffd600' : m === want ? '#6ce600' : plain; g.fillRect(x, top, wide, high);
        g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(x, top, wide, high);
        if (m === want || lit(m) || m % 12 === 0) { g.fillStyle = plain === '#111' && !lit(m) && m !== want ? '#fff' : '#111'; g.font = 'bold 18px sans-serif'; g.fillText(M.noteName(m), x + wide / 2, top + high - 18); }
      };
      white.forEach((m, i) => key(m, 20 + i * w, w, tall, '#fff'));
      white.forEach((m, i) => { if (BLACK.includes((m + 1) % 12) && m + 1 < lowest + 36) key(m + 1, 20 + (i + .65) * w, w * .7, tall * .62, '#111'); });
      if (playing) { g.fillStyle = '#fff'; g.font = '22px sans-serif'; g.fillText(`Note ${at + 1} of ${TUNE.length}. One beat is about half a second.`, W / 2, 205); }
    });
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'midi-keys', title: 'Play the keys', blurb: 'See every note and chord you play, then play a tune with me.', match: /piano|keyboard|chord|midi|melody|song|guitar|music/i,
    plan: {
      title: 'Play the keys', why: 'I see each key from a MIDI keyboard, or listen with the microphone to a real piano or guitar.',
      either: ['midi', 'mic'],
      needs: [
        { kind: 'midi', streams: { 'midi.note': {} }, why: 'best: I know each key you press and every chord', must: false },
        { kind: 'mic', streams: { 'mic.pitch': {}, 'mic.onset': {} }, why: 'for a real piano or guitar: I hear one note at a time, not chords', must: false },
      ],
      backdrop: null, libs: ['music'], safety: '',
      setup: 'Plug the MIDI keyboard in with its USB cable. Or put the computer near your instrument in a quiet room.',
      steps: [
        { title: 'Try some keys', say: 'Play anything! I will name it.', do: 'Press keys one at a time, then a few together.' },
        { title: 'Play the tune', say: 'Press Play the tune when you are ready!', do: 'Press the green key each time. Keep a steady beat.' },
        { title: 'Play it again', say: 'Once more, smoother!', do: 'Press Play the tune again and beat your score.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
