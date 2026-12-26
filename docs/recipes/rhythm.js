// Recipe: clap or tap along with a beat you can see. run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const BPM = 80, BEAT = 60000 / BPM, COUNT = 4, BEATS = 16, ROOM = 110, W = live.w, H = live.h;
    let from = 0, hits = new Map(), note = 'Press Start, then clap when the circle flashes.', done = false;
    function start() {
      from = performance.now() + 800; hits = new Map(); done = false;
      live.step(0, 'done'); live.step(1, 'now');
      note = 'Watch four beats, then clap along.'; live.say('Watch four, then clap with me!');
    }
    function hit(t) {
      if (!from || done) return;
      const n = Math.round((t - from) / BEAT) - COUNT;
      if (n < 0 || n >= BEATS || hits.has(n)) return;
      const off = Math.round(t - from - (n + COUNT) * BEAT);
      hits.set(n, off);
      note = Math.abs(off) <= ROOM ? 'On the beat!' : off > 0 ? 'A bit late.' : 'A bit early.';
      live.stat('On the beat', `${[...hits.values()].filter(v => Math.abs(v) <= ROOM).length} of ${BEATS}`);
    }
    live.on('mic.onset', e => hit(e.t));
    live.on('keys.press', e => { if (e.down) hit(e.t); });
    live.button('Start', start);
    function finish() {
      done = true; live.step(1, 'done'); live.step(2, 'now');
      const all = [...hits.values()], good = all.filter(v => Math.abs(v) <= ROOM).length;
      const mid = all.length ? Math.round(all.reduce((s, v) => s + v, 0) / all.length) : 0;
      const sum = `${good} of ${BEATS} beats on time, ${BEATS - all.length} missed.${all.length ? ` On average you were ${Math.abs(mid)} thousandths of a second ${mid > 0 ? 'late' : 'early'}.` : ''} A microphone adds a little delay of its own.`;
      note = `${good} of ${BEATS} on time. Press Start to try again.`; live.say(good >= 12 ? 'Great timing!' : 'Good try! Go again.');
      live.button('Stop and see my summary', () => live.finish(sum));
    }
    live.draw((g, now) => {
      g.fillStyle = 'rgba(10,33,0,.94)'; g.fillRect(0, 0, W, H);
      const t = performance.now(), n = from ? Math.floor((t - from) / BEAT) : -1;
      if (from && !done && n >= COUNT + BEATS) finish();
      const flash = from && !done && t >= from && (t - from) % BEAT < 140;
      g.beginPath(); g.arc(W / 2, 220, flash ? 130 : 100, 0, 7); g.fillStyle = flash ? '#6ce600' : '#2c5a10'; g.fill();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = flash ? '#111' : '#fff'; g.font = 'bold 64px sans-serif';
      g.fillText(from && !done && n >= 0 ? (n < COUNT ? String(COUNT - n) : String(n - COUNT + 1)) : '♪', W / 2, 222);
      for (let i = 0; i < BEATS; i++) {
        const off = hits.get(i);
        g.beginPath(); g.arc(90 + i * 52, 420, 16, 0, 7);
        g.fillStyle = off === undefined ? '#44524a' : Math.abs(off) <= ROOM ? '#6ce600' : '#ff9d2d'; g.fill();
        if (off !== undefined && Math.abs(off) > ROOM) { g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(off > 0 ? 'late' : 'early', 90 + i * 52, 450); }
      }
      g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.fillText(note, W / 2, 50);
      g.font = '22px sans-serif'; g.fillText(`${BPM} beats a minute`, W / 2, 500);
    });
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'rhythm', title: 'Keep the beat', blurb: 'Clap or tap along and see if you rush or drag.', match: /rhythm|beat|drum|tempo|clap|timing|dance/i,
    plan: {
      title: 'Keep the beat', why: 'I hear each clap or tap and compare it with the beat.',
      either: ['mic', 'keys'],
      needs: [
        { kind: 'mic', streams: { 'mic.onset': {} }, why: 'to hear your claps or drum hits', must: false },
        { kind: 'keys', streams: { 'keys.press': {} }, why: 'or tap any key on the computer keyboard', must: false },
      ],
      backdrop: null, libs: [], safety: '',
      setup: 'Sit near the computer in a quiet room. Use the microphone or the keyboard, not both.',
      steps: [
        { title: 'Get ready', say: 'Press Start when you are ready!', do: 'Press Start and watch four beats.' },
        { title: 'Clap 16 beats', say: 'Clap with the flash!', do: 'Clap or tap once on every beat.' },
        { title: 'Try again', say: 'Even steadier this time!', do: 'Press Start again and beat your score.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
