// Recipe: count push-ups from the side with the body tracker. run() is sent into the stage as text, so it uses only `live`.
(() => {
  function run(live) {
    const UP = 148, BENT = 130, DEEP = 100, STRAIGHT = 155, GOAL = 10, W = live.w, H = live.h;
    const recent = [];
    let pose = null, side = 'left', elbow = null, reps = 0, half = 0, ready = 0, started = false, armed = false, over = false;
    let feet = 1, rep = null, lost = 0, cue = 'Get into a push-up, side on to the camera.', cueAt = 0, saidLost = 0, sag = 0;

    function tell(text, again = 3000) {
      const t = performance.now();
      if (text === cue && t - cueAt < again) return;
      cue = text; cueAt = t; live.say(text);
    }
    function finish() {
      if (over) return;
      over = true;
      live.finish(`${reps} push-up${reps === 1 ? '' : 's'} counted${half ? `, and ${half} I did not count` : ''}. I judge only what a side camera can see: elbows, and the line from shoulder to ankle.`);
    }
    // The side of the body the camera sees best.
    const see = (p, s) => ['Shoulder', 'Elbow', 'Wrist', 'Hip', 'Ankle'].reduce((n, part) => n + (p[s + part]?.v || 0), 0);
    live.on('camera.pose', e => {
      if (over) return;
      const p = e.points, t = e.t;
      if (p) side = see(p, 'left') > see(p, 'right') + (side === 'right' ? .3 : -.3) ? 'left' : 'right';
      const raw = e.angles?.[side + 'Elbow'], body = e.angles?.[side + 'Body'];
      if (!p || raw == null || body == null) {
        lost ||= t;
        if (t - lost > 1200) {
          rep = null; recent.length = 0; ready = 0; pose = null; elbow = null;
          if (t - saidLost > 8000) { saidLost = t; tell('I can’t see your whole body. I need head to feet, from the side.'); }
        }
        return;
      }
      lost = 0; pose = p;
      // The middle of the last fifth of a second: steadies a fast tracker, and a slow one keeps every top and bottom.
      recent.push([t, raw]); while (t - recent[0][0] > 200) recent.shift();
      elbow = recent.map(r => r[1]).sort((a, b) => a - b)[recent.length >> 1];
      const s = p[side + 'Shoulder'], h = p[side + 'Hip'], a = p[side + 'Ankle'];
      // Lying along the floor, not standing: the body is more across than up.
      const flat = Math.abs(a.y - s.y) * H < Math.abs(a.x - s.x) * W * .8;
      if (!flat) { rep = null; ready = 0; if (t - cueAt > 6000) tell('Get down into a push-up, side on to the camera.'); return; }
      const line = s.y + (a.y - s.y) * (h.x - s.x) / ((a.x - s.x) || 1e-6);
      feet = a.x < s.x ? 1 : -1;
      sag = body >= STRAIGHT ? 0 : h.y > line ? 1 : -1;
      if (!started) {
        ready ||= t;
        if (t - ready > 700) { started = true; live.step(0, 'done'); live.step(1, 'now'); tell('Good start! Lower your chest toward the floor.'); }
        return;
      }
      if (!rep) {
        if (elbow >= UP) armed = true;  // a rep starts from straight arms
        else if (armed && elbow < BENT) { armed = false; rep = { low: elbow, from: t, bad: 0, n: 0, hips: 0, rose: false }; }
        return;
      }
      rep.n++;
      if (sag) { rep.bad++; rep.hips += sag; }
      if (elbow < rep.low) {
        // went down again without finishing the last push
        if (rep.rose) tell('Push all the way up. Straighten your arms at the top.');
        rep.low = elbow; rep.rose = false;
      } else if (elbow > rep.low + 30 && elbow < UP) rep.rose = true;
      if (elbow < UP) {
        if (sag && rep.bad === 4) tell(sag > 0 ? 'Squeeze your tummy. Your hips are sagging.' : 'Lower your hips. Make one straight line.');
        return;
      }
      const done = rep; rep = null; armed = true;
      if (t - done.from < 500) return;  // too quick to be a push-up: the tracker jumped
      if (done.low > DEEP) { half++; tell('That one did not count. Go lower: bend your elbows more.', 0); }
      else if (done.bad > done.n / 2) { half++; tell(`That one did not count. ${done.hips > 0 ? 'Your hips sagged.' : 'Your hips were up high.'} Keep a straight line.`, 0); }
      else {
        reps++; live.stat('Counted', reps); tell(reps === GOAL ? 'Ten! You did it!' : `${reps}! Nice and strong.`, 0);
        if (reps >= GOAL) { live.step(1, 'done'); live.step(2, 'now'); finish(); }
      }
      live.stat('Counted', reps); live.stat('Not counted', half);
    });
    live.button('Finish', finish);

    function words(g, text, x, y, size, align = 'center') {
      g.font = `bold ${size}px sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.8)'; g.fillStyle = '#fff'; g.strokeText(text, x, y); g.fillText(text, x, y);
    }
    live.draw(g => {
      if (pose) {
        const at = n => [pose[side + n].x * W, pose[side + n].y * H];
        const bone = (names, colour) => { g.beginPath(); names.forEach((n, i) => g[i ? 'lineTo' : 'moveTo'](...at(n))); g.strokeStyle = colour; g.lineWidth = 10; g.lineCap = g.lineJoin = 'round'; g.stroke(); };
        bone(['Shoulder', 'Hip', 'Ankle'], sag ? '#ff9d2d' : '#6ce600');
        bone(['Shoulder', 'Elbow', 'Wrist'], '#fff');
      }
      // Above the feet, so nothing covers the face.
      const across = d => feet > 0 ? d : W - d;
      words(g, String(reps), across(80), 80, 110);
      words(g, `of ${GOAL}`, across(80), 150, 28);
      if (elbow != null && started) {  // how deep: full at a bent elbow
        const deep = Math.max(0, Math.min(1, (170 - elbow) / (170 - DEEP)));
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(across(180) - 13, 30, 26, 200);
        g.fillStyle = deep >= 1 ? '#6ce600' : '#fff'; g.fillRect(across(180) - 13, 30 + 200 * (1 - deep), 26, 200 * deep);
        words(g, 'depth', across(180), 252, 22);
      }
      words(g, cue, W / 2, H - 34, cue.length > 58 ? 24 : 30);
    });
  }

  window.Recipes ??= [];
  window.Recipes.push({
    id: 'push-ups', title: 'Push-ups', blurb: 'I count them from the side and tell you how to fix your form.', match: /push.?ups?|press.?ups?/i,
    plan: {
      title: 'Push-ups', why: 'The camera sees your elbows and the line of your back, so I can count and help.',
      needs: [{ kind: 'camera', streams: { 'camera.pose': {} }, why: 'to see your body from the side', must: true }],
      backdrop: 'camera', libs: [],
      setup: 'Put the camera on the floor or a low chair, about two big steps away. Turn side on, so it sees you from head to feet.',
      safety: 'Stop if anything hurts, like your wrists, shoulders or back. Rest when you need to.',
      steps: [
        { title: 'Get set', say: 'Get down, side on to me! Arms straight.', do: 'Hold a push-up with straight arms, side on to the camera.' },
        { title: 'Do 10 push-ups', say: 'Chest down, then all the way up!', do: 'Keep a straight line from shoulders to ankles.' },
        { title: 'Rest', say: 'Shake out those arms!', do: 'Rest and drink some water.' },
      ],
      code: `(${run})(live)`,
    },
  });
})();
