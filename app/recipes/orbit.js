// Recipe: launch a moon around a planet with a drag. Real inverse-square gravity.
// run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const P = live.lib.paint, W = live.w, H = live.h;
    // Places are pixels from the planet's middle. A sideways push of ROUND pixels a second gives a perfect circle at the start height.
    const X = W / 2, Y = 278, R = 42, MOON = 12, UP = 130, ROUND = 130, GM = ROUND * ROUND * UP, STEP = 1 / 240;
    const GOALS = ['Drop the moon: tap it.', 'Push it sideways, so it goes round once.', 'Make the orbit round, like a coin.', 'Push so hard that it never comes back.'];
    const SHOW = [0, 112, 130, 200];  // the push "Show me" uses for each step
    let at = 0, tries = 0, note = 'Tap the moon and see what gravity does.', mood = '#ffffff';
    let moon, trail = [], old = [], flying = false, demo = false, grab = null, aim = null, last = null, zoom = 1;

    const place = () => { moon = { x: 0, y: -UP, vx: 0, vy: 0, near: UP, far: UP, turn: 0, time: 0, push: 0, flat: true }; };
    const tell = (words, color = '#ffffff') => { note = words; mood = color; };
    place();

    function launch(vx, vy, showing) {
      place();
      const hard = Math.hypot(vx, vy), most = Math.min(1, 320 / Math.max(1, hard));
      Object.assign(moon, { vx: vx * most, vy: vy * most, push: hard * most, flat: Math.abs(vy) <= Math.abs(vx) * 0.27 });
      old = trail; trail = [[0, -UP]]; flying = true; demo = showing;
      if (!showing) tries++;
      live.stat('Your push', Math.round(moon.push)); live.stat('Closest', '-'); live.stat('Farthest', '-');
      live.play('click', { loud: .5 });
      tell(showing ? `Watch: a push of ${Math.round(moon.push)}.` : 'Gravity pulls it all the time. Watch the path.');
    }
    // The flight is over. won: this step's goal was met by the learner.
    function land(words, say, won) {
      flying = false; aim = null;
      live.stat('Closest', Math.round(moon.near)); live.stat('Farthest', Math.round(moon.far));
      if (demo) { tell('That is how it looks. Now you do it!', '#ffd600'); return place(); }
      tell(words, won ? '#8dff3a' : '#ffb1c5'); live.say(say);
      if (won) {
        live.play(['C5', 'E5', 'G5'], { kind: 'soft', long: .5, loud: .4 });
        live.step(at, 'done'); at++;
        if (at < GOALS.length) live.step(at, 'now');
        else live.finish(`Your moon fell, went round, made a neat circle and got away, in ${tries} launches. An orbit is falling sideways so fast that you keep missing the planet.`);
      }
      place();
    }
    function crash() {
      if (!demo) live.play('kick', { loud: .6 });
      if (at === 0) land('Crash! Gravity pulls it straight down. Next: push it sideways.', 'Crash! Now give it a push to the side!', true);
      else if (!moon.flat) land('It hit the planet. Aim flatter: straight to the left or right.', 'Crash! Aim flat to the side!');
      else land(`It hit the planet. A push of ${Math.round(moon.push)} is too soft. Pull a longer arrow.`, 'Crash! Push a bit harder!');
    }
    function lap() {
      const shape = moon.far / moon.near, long = shape.toFixed(1);
      if (at === 0) land('Wow, it went round! First see it fall: tap the moon, do not pull.', 'It went round already! Now just drop it once.');
      else if (at === 1) land('One full lap! It falls all the time, but it keeps missing the planet.', 'One whole lap! It keeps falling and missing!', true);
      else if (at === 2 && shape < 1.3) land('That is a round orbit! Now set the moon free.', 'So round! Now send it away for good!', true);
      else if (at === 2) land(`Too long: the far side is ${long} times the close side. ${!moon.flat ? 'Aim flatter.' : moon.push > ROUND ? 'Push a bit softer.' : 'Push a bit harder.'}`, !moon.flat ? 'Round it went! Aim flatter now.' : moon.push > ROUND ? 'Round it went! A bit softer now.' : 'Round it went! A bit harder now.');
      else land(`It came back after a lap. ${Math.round(moon.push)} is not enough to get away. Push harder.`, 'It came back! Push harder!');
    }
    // One small step: half a pull, move, half a pull. The orbit stays the same size, lap after lap.
    function fly(h) {
      const pull = () => { const d = Math.hypot(moon.x, moon.y), k = GM / (d * d * d) * h / 2; moon.vx -= moon.x * k; moon.vy -= moon.y * k; };
      const from = Math.atan2(moon.y, moon.x);
      pull(); moon.x += moon.vx * h; moon.y += moon.vy * h; pull();
      let turn = Math.atan2(moon.y, moon.x) - from;
      if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
      moon.turn += turn;
      const d = Math.hypot(moon.x, moon.y); moon.near = Math.min(moon.near, d); moon.far = Math.max(moon.far, d);
      return d;
    }
    function move(s) {
      moon.time += s;
      // Far out a moon is slow, so time runs up to 6 times faster there.
      const fast = Math.min(6, Math.max(1, Math.hypot(moon.x, moon.y) / UP));
      for (let left = s * fast; left > 1e-9 && flying; left -= STEP) {
        const d = fly(Math.min(left, STEP));
        if (d <= R + MOON) return crash();
        if (Math.abs(moon.turn) >= Math.PI * 2) return lap();
        const free = (moon.vx ** 2 + moon.vy ** 2) / 2 - GM / d >= 0;
        if (free && d > UP * 5) return at === 3 ? land('It got away! Gravity gets weaker far out and can not stop it.', 'It is free! Bye, little moon!', true)
          : land(`It flew away for good. ${Math.round(moon.push)} is too hard here. Push softer.`, 'Whoa, gone! Push softer!');
      }
      trail.push([moon.x, moon.y]);
      if (moon.time > 25) land('So close! It would come back after a very long trip. Push a tiny bit harder.', 'Almost free! A tiny bit harder!');
    }

    live.button('Show me', () => { grab = aim = null; launch(SHOW[Math.min(at, 3)], 0, true); });
    live.button('New try', () => { flying = false; grab = aim = null; place(); tell('Pull from the moon, then let go.'); });
    live.drag(e => {
      if (!Number.isFinite(e?.x) || !Number.isFinite(e?.y)) return;
      if (e.state === 'down') {
        if (flying) return;
        if (Math.hypot(e.x - X, e.y - (Y - UP)) < 60) grab = { x: e.x, y: e.y }; else tell('Start on the pink moon.', '#ffd600');
      } else if (grab) {
        const dx = e.x - grab.x, dy = e.y - grab.y, tapped = Math.hypot(dx, dy) < 12;
        if (e.state === 'move') { aim = tapped ? null : [dx, dy]; return; }
        grab = aim = null;
        if (tapped && at > 0) tell('Pull further from the moon: a longer arrow is a harder push.', '#ffd600');
        else launch(tapped ? 0 : dx, tapped ? 0 : dy);
      }
    });

    live.draw((g, t) => {
      if (flying && last !== null) move(Math.min(0.1, Math.max(0, (t - last) / 1000)));
      last = t;
      // Step back when the moon goes far, so it stays in the picture.
      const reach = flying ? Math.max(Math.abs(moon.y) / 175, Math.abs(moon.x) / 440, 1) : 1;
      zoom += (1 / reach - zoom) * 0.12;
      const sx = x => X + x * zoom, sy = y => Y + y * zoom;
      g.fillStyle = '#0d1a08'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 70; i++) { g.fillStyle = i % 3 ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.55)'; g.fillRect((i * 197) % W, (i * 331) % H, 2, 2); }
      const path = (points, color, wide) => { if (points.length < 2) return; g.strokeStyle = color; g.lineWidth = wide; g.lineJoin = 'round'; g.beginPath(); points.forEach((p, i) => i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1]))); g.stroke(); };
      path(old, 'rgba(255,255,255,.18)', 3); path(trail, 'rgba(255,177,197,.85)', 4);
      const shade = g.createRadialGradient(X - 14 * zoom, Y - 16 * zoom, 2, X, Y, R * zoom);
      shade.addColorStop(0, '#9dff55'); shade.addColorStop(1, '#2c7a10');
      g.fillStyle = shade; g.beginPath(); g.arc(X, Y, R * zoom, 0, Math.PI * 2); g.fill();
      const mx = sx(moon.x), my = sy(moon.y);
      g.fillStyle = '#ff6b9d'; g.beginPath(); g.arc(mx, my, Math.max(6, MOON * zoom), 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
      if (!flying) {
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.arc(mx, my, 24, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        if (aim) P.arrow(g, mx, my, mx + aim[0], my + aim[1], { color: '#ffd600', wide: 7, label: String(Math.min(320, Math.round(Math.hypot(...aim)))) });
        else P.words(g, at === 0 ? 'Tap me' : 'Pull me', mx + 36, my - 14, { size: 24, bold: true, width: 200 });
      }
      P.panel(g, 12, 10, W - 24, 58, 'rgba(10,33,0,.85)');
      P.words(g, GOALS[at] || 'You did it all. Play on: what does your moon do next?', 32, 23, { size: 28, bold: true, width: W - 64 });
      P.panel(g, 12, H - 66, W - 24, 56, 'rgba(10,33,0,.85)');
      P.words(g, note, X, H - 52, { size: 24, bold: true, width: W - 60, align: 'center', color: mood });
    });
    live.step(0, 'now');
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'orbit', title: 'Launch a moon', blurb: 'Push a moon and find out why it does not fall down.', match: /space|planet|orbit|gravity|physics|moon|rocket|astronom/i,
    plan: {
      title: 'Launch a moon', why: 'The picture has real gravity in it, so you can try a push and see at once what the moon does.',
      needs: [], backdrop: null, libs: ['paint'], safety: '',
      setup: 'Nothing to plug in. Use a finger or the mouse on the picture.',
      steps: [
        { title: 'Drop it', say: 'Tap the moon and let go. What will gravity do?', do: 'Tap the pink moon and watch it fall.' },
        { title: 'Go round once', say: 'Now pull it to the side and let go!', do: 'Pull sideways from the moon. A longer arrow is a harder push.' },
        { title: 'Make it round', say: 'Can you make the orbit round like a coin?', do: 'Change your push until the far side is less than 1.3 times the close side.' },
        { title: 'Set it free', say: 'Now push so hard that it never comes back!', do: 'Find a push that is stronger than the planet\'s gravity.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
