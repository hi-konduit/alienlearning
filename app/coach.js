// The Live Lab: the stage that widget code runs on, and the coach's screens.
// Uses the page's own helpers from app.js (show, talk, esc, api, speak, store...). Words from the AI or a widget
// only ever go on the page with textContent or esc().
window.Recipes ??= [];

window.Stage = (() => {
  const W = 960, H = 540, DEAD_MS = 2000, BOOT_MS = 8000, TICK = 400;
  // Streams where only the newest value matters. A slow widget gets fewer of them, not a queue.
  const NEWEST = s => /^(camera|mic\.level|mic\.pitch|motion|gamepad)/.test(s);
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : null;

  // Opens a stage in box. on: what the widget says, all of it checked here.
  function open(box, plan, on = {}, { dry = false } = {}) {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = 'What Alien draws'; frame.tabIndex = -1; frame.className = 'stage-frame';
    const streams = (plan.needs || []).flatMap(n => Object.keys(n.streams || {}));
    let dead = false, ready = false, loads = 0, nonce = null, waited = 0, booted = false, from = 0, count = 0, said = '', saidAt = 0, next = null, errors = 0;
    const inflight = {}, buttons = new Set(), stats = new Set();
    const post = m => { if (!dead && ready) frame.contentWindow?.postMessage(m, '*'); };  // the frame has no origin to name
    const call = (name, ...a) => { if (!dead) on[name]?.(...a); };
    function stop() {
      if (dead) return; dead = true;
      clearInterval(beat); clearTimeout(next); removeEventListener('message', hear); frame.remove();  // taking the frame away ends its worker
    }
    const die = why => { if (dead) return; on.dead?.(why); stop(); };

    function hear(e) {
      if (dead || e.source !== frame.contentWindow) return;
      const m = e.data; if (!m || typeof m !== 'object') return;
      const t = performance.now();
      if (t - from > 1000) { from = t; count = 0; }
      if (++count > 200) return die('flood');
      switch (m.type) {
        case 'ready':
          if (ready) return;
          ready = true; post({ type: 'run', code: plan.code || '', libs: plan.libs || [], streams, steps: (plan.steps || []).length, dry, origin: performance.timeOrigin }); return;
        case 'pong': if (nonce !== null && m.n === nonce) { nonce = null; waited = 0; booted = true; } return;
        case 'ack': if (inflight[m.stream] > 0) inflight[m.stream]--; return;
        case 'flood': return die('flood');
        case 'say': {
          const words = str(m.text, 160)?.trim(), now = Date.now();
          // Not the same line twice in a row, and not more than one every 3 seconds: the newest line waits its turn.
          if (!words) return;
          clearTimeout(next);  // a newer line takes the place of one that still waits
          if (words === said && now - saidAt < 20000) return;
          const tell = () => { said = words; saidAt = Date.now(); call('say', words); };
          if (now - saidAt < 3000) next = setTimeout(tell, 3000 - (now - saidAt)); else tell();
          return;
        }
        case 'step':
          if (Number.isInteger(m.i) && m.i >= 0 && m.i < (plan.steps || []).length && (m.state === 'now' || m.state === 'done')) call('step', m.i, m.state);
          return;
        case 'stat': {
          const name = str(m.name, 24), value = str(m.value, 24);
          if (name === null || value === null || (!stats.has(name) && stats.size >= 4)) return;
          stats.add(name); return call('stat', name, value);
        }
        case 'button': {
          const name = str(m.name, 30);
          if (name === null || !name.trim()) return;
          if (m.gone === true) { if (buttons.delete(name)) call('button', name, false); return; }
          if (buttons.has(name) || buttons.size >= 4) return;
          buttons.add(name); return call('button', name, true);
        }
        case 'look':
          if (Number.isInteger(m.id) && typeof m.question === 'string') call('look', m.id, m.question.slice(0, 300));
          return;
        case 'finish': if (typeof m.summary === 'string') call('finish', m.summary.slice(0, 500)); return;
        case 'drew': return call('drew');
        case 'blank': return call('blank');
        case 'drag': return call('drag', m.on === true);
        case 'type': return call('type', str(m.label, 60));
        case 'play': return call('play', window.Sound?.check(m) || null);
        case 'error': if (typeof m.text === 'string' && errors++ < 8) call('error', m.text.slice(0, 300), m.fatal === true);
      }
    }
    // The heartbeat. A widget stuck in a loop can not answer, and is ended. Counted in ticks, so a busy page is not blamed on it.
    const beat = setInterval(() => {
      if (document.hidden) { waited = 0; return; }
      if (!ready || nonce !== null) { waited += TICK; if (waited > (booted ? DEAD_MS : BOOT_MS)) die('frozen'); return; }
      nonce = Math.random(); post({ type: 'ping', ping: nonce });
    }, TICK);
    addEventListener('message', hear);
    frame.addEventListener('load', () => { if (++loads > 1) die('left'); });  // it only ever loads our stage page once
    frame.src = 'stage.html';
    box.append(frame);

    return {
      frame,
      send(stream, data) {
        if (!ready || !streams.includes(stream)) return;
        if (NEWEST(stream)) { if (inflight[stream] >= 2) return; inflight[stream] = (inflight[stream] || 0) + 1; }
        post({ ev: stream, data, ack: NEWEST(stream) });
      },
      press: name => post({ button: name }),
      tap: (x, y) => post({ tap: { x, y } }),
      drag: (x, y, state) => post({ drag: { x, y, state } }),
      type: text => post({ typed: text }),
      busy: () => nonce !== null,  // asked for a sign of life, and still waiting for it
      looked: (id, data, error) => post({ look: id, data, error }),
      stop,
    };
  }

  // ---------- made-up events, for a try before the learner sees a widget ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  const POSE = ('nose leftEyeInner leftEye leftEyeOuter rightEyeInner rightEye rightEyeOuter leftEar rightEar mouthLeft mouthRight leftShoulder rightShoulder ' +
    'leftElbow rightElbow leftWrist rightWrist leftPinky rightPinky leftIndex rightIndex leftThumb rightThumb leftHip rightHip leftKnee rightKnee ' +
    'leftAnkle rightAnkle leftHeel rightHeel leftFootIndex rightFootIndex').split(' ');
  const ANGLES = ['leftElbow', 'rightElbow', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftBody', 'rightBody'];
  function fake(stream, opt, n) {
    const t = n * 100, wave = Math.sin(n / 3);
    const point = () => ({ x: rnd(.3, .7), y: rnd(.2, .8), z: 0, v: 1 });
    const make = {
      'camera.pose': () => ({ points: Object.fromEntries(POSE.map(k => [k, point()])), angles: Object.fromEntries(ANGLES.map(k => [k, 120 + wave * 50])) }),
      'camera.hands': () => ({ hands: ['left', 'right'].map(side => ({ side, points: Array.from({ length: 21 }, point), fingers: { thumb: true, index: wave > 0, middle: false, ring: false, pinky: false } })) }),
      'camera.grid': () => { const rows = opt?.rows || 3, cols = opt?.cols || 3; return { rows, cols, cells: Array.from({ length: rows * cols }, () => [rnd(0, 255), rnd(0, 255), rnd(0, 255)].map(Math.round)), steady: (n % 10) * 150, box: opt?.box || { x: .33, y: .2, w: .34, h: .6 } }; },
      'camera.motion': () => ({ level: Math.abs(wave), x: .5 + wave / 4, y: .5 }),
      'camera.pixels': () => ({ w: 160, h: 120, data: new Uint8ClampedArray(160 * 120 * 4).map((_, i) => (i + n) % 251) }),
      'mic.level': () => ({ rms: Math.abs(wave) / 3, peak: Math.abs(wave) / 2 }),
      'mic.pitch': () => ({ hz: 440, note: 'A4', midi: 69, cents: Math.round(wave * 30), clarity: .95 }),
      'mic.onset': () => ({ strength: .8 }),
      'midi.note': () => ({ on: n % 2 === 0, midi: 60 + (n % 12), note: 'C4', velocity: 90, channel: 0, held: n % 2 ? [] : [60 + (n % 12)] }),
      'midi.control': () => ({ control: 64, value: n % 2 * 127, channel: 0, pedal: !!(n % 2) }),
      'gamepad.state': () => ({ index: 0, buttons: [n % 2, 0, 0, 0], axes: [wave, 0, 0, 0], pressed: n % 2 ? [0] : [], released: n % 2 ? [] : [0] }),
      'serial.line': () => ({ text: `${n},${Math.round(50 + wave * 40)}`, numbers: [n, Math.round(50 + wave * 40)] }),
      'hid.report': () => ({ reportId: 1, bytes: [n % 256, 0, 0] }),
      'ble.value': () => ({ service: 'heart_rate', characteristic: 'heart_rate_measurement', bytes: [0, 70 + n], heartRate: 70 + n, battery: 80 }),
      'motion.tilt': () => ({ alpha: wave * 90, beta: wave * 45, gamma: 0, ax: wave, ay: 0, az: 9.8 }),
      'keys.press': () => ({ key: 'a', code: 'KeyA', down: n % 2 === 0 }),
    }[stream];
    return make && { stream, t, ...make() };
  }
  // The same events when there is nothing to see or hear: nobody in the picture, no clear note, an empty line.
  function empty(stream, opt, n) {
    const none = {
      'camera.pose': { points: Object.fromEntries(POSE.map(k => [k, { x: 0, y: 0, z: 0, v: 0 }])), angles: Object.fromEntries(ANGLES.map(k => [k, null])) },
      'camera.hands': { hands: [] }, 'camera.motion': { level: 0, x: .5, y: .5 }, 'mic.level': { rms: 0, peak: 0 },
      'mic.pitch': { hz: null, note: null, midi: null, cents: null, clarity: 0 }, 'serial.line': { text: '', numbers: [] },
    }[stream];
    return none ? { stream, t: n * 100, ...none } : fake(stream, opt, n);
  }
  // Runs the plan's code out of sight for about 2.5 seconds, with made-up events and somebody who presses, taps, drags and types.
  // { ok: true } or { ok: false, error }: words that tell the AI what broke, and what was being done at that moment.
  function tryOut(plan, ms = 2500) {
    return new Promise(done => {
      const box = document.createElement('div'); box.className = 'stage-try'; document.body.append(box);
      const streams = (plan.needs || []).flatMap(x => Object.entries(x.streams || {})), pressed = new Set(), waiting = [];
      let n = 0, over = false, did = false, drew = false, drags = false, types = null, doing = '', started = false, feed;
      const end = error => { if (over) return; over = true; clearInterval(feed); clearTimeout(limit); stage.stop(); box.remove(); done(error ? { ok: false, error: doing ? `${doing}: ${error}` : error } : { ok: true }); };
      const yes = () => { did = true; };
      const stage = open(box, plan, {
        say: yes, step: yes, stat: yes, finish: yes, drew: () => { drew = true; },
        button(name, on) { did = true; if (on && !pressed.has(name) && pressed.size < 8) { pressed.add(name); waiting.push(name); } },
        drag: on => { drags = on; }, type: label => { types = label; },
        play: sound => { if (!sound) end("live.play got notes it can't play. Use midi numbers 21 to 108, names like 'C4', or 'kick', 'snare', 'hat', 'click'"); },
        look: id => { did = true; stage.looked(id, { see: '', verdict: 'cant_tell', say: '' }); },
        error: text => end(text), dead: why => end(why === 'flood' ? 'The code sends far too many messages.' : 'The code froze: no answer for 2 seconds.'),
      }, { dry: true });
      // One thing at a time, 60 ms apart, so an error is told with what caused it.
      function act() {
        if (!started) return;
        n++;
        const x = (n * 7 % 16 + .5) * W / 16, y = (n * 5 % 9 + .5) * H / 9;
        if (n % 3 === 0) { doing = n % 24 === 0 ? 'When a device sends an empty event' : 'When a device sends an event'; for (const [s, opt] of streams) { const e = (n % 24 ? fake : empty)(s, opt, n); if (e) stage.send(s, e); } if (!streams.length) doing = ''; }
        else if (n < 8) doing = '';
        else if (waiting.length && n % 2) { const name = waiting.shift(); doing = `After a press on the button "${name}"`; stage.press(name); }
        else if (drags && n % 9 < 6) { const state = n % 9 < 2 ? 'down' : n % 9 > 4 ? 'up' : 'move'; doing = `After a drag (${state})`; stage.drag(x, y, state); }
        else if (types !== null && n % 9 === 7) { doing = 'After typing in the text box'; stage.type(n % 2 ? 'hello' : '42'); }
        else { doing = 'After a tap on the picture'; stage.tap(x, y); }
      }
      const verdict = () => {
        doing = '';
        if (stage.busy()) { limit = setTimeout(verdict, 200); return; }  // slow or stuck: the heartbeat tells which
        // Over the camera picture there is always something to see. Without it, nothing drawn is an empty box.
        if (drew || (plan.backdrop === 'camera' && did)) return end('');
        end(`The picture stayed blank: ${did ? 'the code runs, but' : 'the code did nothing, and'} live.draw put nothing on the canvas that can be seen on the dark stage (#0d1a08).`);
      };
      // The clock starts when the frame has loaded, so a slow computer is not called broken.
      let limit = setTimeout(() => end('The code did not start.'), 10000);
      stage.frame.addEventListener('load', () => { started = true; feed = setInterval(act, 60); clearTimeout(limit); limit = setTimeout(verdict, ms); }, { once: true });
    });
  }
  return { open, tryOut, fake, W, H };
})();

window.Coach = (() => {
  const GOAL = 300, LOOK_GAP = 6000, LOOKS = 12;
  const KIND = { camera: 'camera', mic: 'microphone', midi: 'MIDI keyboard', gamepad: 'game controller', serial: 'serial device', hid: 'USB gadget', ble: 'Bluetooth device', motion: 'motion sensor', keys: 'computer keyboard' };
  const kindName = k => KIND[k] || String(k);
  let inside = false, run = null, lookOk = null, wanted = '';
  const conns = new Map();   // kind -> what Devices.connect gave
  const devices = () => window.Devices;
  const list = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);

  // Draws a coach screen. Leaving it by any other way runs leave().
  function screen(html, slim = true, teeth) { inside = true; show(html, slim, teeth); inside = false; app.onclick = null; app.onsubmit = null; }
  function endRun() {
    if (!run) return;
    run.offs.forEach(off => off()); run.stage?.stop(); clearInterval(run.clock); run = null; window.Sound?.stop();
  }
  function closeAll() { endRun(); conns.clear(); devices()?.stopAll(); }
  // Another home tab: a device tried out here must not stay on out of sight.
  function away() { const panel = app.querySelector('#labdevices'); if (panel) panel.open = false; devices()?.stopAll(); }
  // Called by app.js before it draws any other screen: nothing stays on behind the learner's back.
  function leave() { if (inside) return; closeAll(); document.body.classList.remove('lab-on'); }

  async function scan() { try { return await devices().scan(); } catch { return []; } }

  // ---------- the Live Lab tab ----------
  function pane(box) {
    const fits = goal => Recipes.filter(r => goal && r.match?.test(goal));
    const card = r => `<button class="lesson" data-r="${esc(r.id)}"><b>${esc(r.title)}</b><span>${esc(r.blurb)}</span></button>`;
    box.innerHTML = `<h2>Live Lab</h2><p>Show me, play me, do it for real. I watch and coach you while you do it.</p>
      <form class="askbox" id="labgo"><input name="goal" aria-label="What do you want to learn?" placeholder="What do you want to learn?" autocomplete="off" maxlength="${GOAL}"><button class="btn go">Plan it</button></form>
      <p class="err" id="labwhy" role="alert"></p><div id="labfit"></div>
      <p class="note" id="labdev" role="status">Looking for your devices…</p>
      <details id="labdevices" hidden><summary class="chip">Try my devices</summary><div></div></details>
      <h3>Ready to go, no AI needed</h3><div class="recipes">${Recipes.map(card).join('')}</div>`;
    const form = box.querySelector('form'), input = form.goal, why = box.querySelector('#labwhy');
    const fit = () => { const f = fits(input.value).slice(0, 2); box.querySelector('#labfit').innerHTML = f.length ? `<p class="note">A ready one fits this:</p><div class="row">${f.map(r => `<button type="button" class="chip" data-r="${esc(r.id)}">Use ${esc(r.title)}</button>`).join('')}</div>` : ''; };
    input.value = wanted || store.labGoal || ''; wanted = ''; fit();
    input.oninput = () => { store.labGoal = input.value; save(); why.textContent = ''; fit(); };
    form.onsubmit = e => {
      e.preventDefault(); const goal = input.value.trim();
      if (!goal) { why.textContent = 'Say what you want to learn first.'; return input.focus(); }
      store.labGoal = goal; save();
      if (!hasKey) {
        why.textContent = 'A new plan needs an AI key, so paste one in Settings. Your words are kept. The ready ones below work without it.';
        return;
      }
      plan(goal);
    };
    box.onclick = e => {
      const id = e.target.closest('[data-r]')?.dataset.r; if (!id) return;
      e.stopPropagation();
      const r = Recipes.find(x => x.id === id);
      setup(r.plan, r.title);
    };
    if (!devices()) { box.querySelector('#labdev').textContent = 'This copy of the app can’t look for devices.'; return; }
    const panel = box.querySelector('#labdevices');
    if (devices().panel) {
      panel.hidden = false;
      panel.ontoggle = () => { if (panel.open) devices().panel(panel.querySelector('div')); else devices().stopAll(); };
    }
    scan().then(found => {
      const line = box.querySelector('#labdev'); if (!line) return;
      // Serial, USB and Bluetooth only say "ask" until one is picked: that is no sign that one is there.
      const have = [...new Set(found.filter(d => d.state === 'ready' || d.state === 'ask' && /^(camera|mic|midi)$/.test(d.kind)).map(d => kindName(d.kind)))];
      line.textContent = have.length ? `I can try your ${list(have)}. Nothing turns on until you press Connect.` : 'I can’t find any devices here.';
    });
  }

  // ---------- making a plan ----------
  async function plan(goal) {
    closeAll();
    const line = 'Ooh! Let me build you a live lab for that!';
    screen(`${talk(line, 'This can take a few minutes. I test it before you see it.')}<div class="load" role="progressbar" aria-label="Making your plan"><i></i></div><div class="row mid"><button class="btn line" id="no">Cancel</button></div>`);
    face('thinking'); speak(line);
    const here = app.querySelector('.load'), gone = () => !here.isConnected;
    app.querySelector('#no').onclick = () => toLab(goal);
    try {
      const found = await scan();
      const body = { goal, learner: aboutMe(), devices: found.map(d => ({ kind: d.kind, name: String(d.name || '').slice(0, 80), state: d.state, streams: devices().KINDS?.[d.kind]?.streams || [] })) };
      let p = await api('coach/plan', body); if (gone()) return;
      const first = await Stage.tryOut(p); if (gone()) return;
      if (!first.ok) {
        // One repair. If that fails too, the learner is told so, and still gets the steps and the live numbers.
        app.querySelector('.talk .sub').textContent = 'My first try had a bug. Fixing it.';
        try { const again = await api('coach/plan', { ...body, broken: { code: p.code, error: first.error } }); if (gone()) return; p = again; const second = await Stage.tryOut(p); if (!second.ok) p = { ...p, broken: true, problem: second.error }; }
        catch (e) { p = { ...p, broken: true, problem: `${first.error} Then the repair did not work: ${e.message}` }; }
        if (gone()) return;
      }
      setup(p);
    } catch (e) {
      if (gone()) return;
      hush(); toLab(goal, e.message);
    }
  }
  function toLab(goal, why = '') {
    closeAll(); tab = 'lab'; wanted = goal || ''; home();
    if (why) { const w = app.querySelector('#labwhy'); if (w) { w.textContent = why; w.scrollIntoView({ block: 'center' }); } }
  }

  // ---------- before we start ----------
  const needsOf = p => (Array.isArray(p.needs) ? p.needs : []).filter(n => n && KIND[n.kind]);
  const canStart = p => needsOf(p).every(n => !n.must || conns.has(n.kind)) && (!p.either || p.either.some(k => conns.has(k)));
  const optionsOf = need => Object.assign({}, ...Object.values(need.streams || {}));

  // Ready recipes that do not need a kind that is not working here.
  const without = (kind, current) => Recipes.filter(r => r.plan.title !== current && !needsOf(r.plan).some(n => n.kind === kind && n.must) && !r.plan.either?.every(k => k === kind));

  async function setup(p) {
    closeAll();
    const needs = needsOf(p);
    screen(`${talk(p.title || 'Your live lab', p.why || '')}
      ${p.broken ? `<div class="panel warn" role="alert"><p>I could not get my own widget to work, so you get my steps${needs.length ? ' and the live numbers from your devices' : ''} instead.</p><p class="note" id="problem"></p><button class="btn" id="rebuild">Build it again</button></div>` : ''}
      <section class="kit" id="needs"></section>
      ${p.setup ? `<section class="panel"><h3>Set it up</h3><p>${esc(p.setup)}</p></section>` : ''}
      ${p.safety ? `<p class="panel warn"><b>Stay safe:</b> ${esc(p.safety)}</p>` : ''}
      <section><h3>What we will do</h3><ol class="plan-steps">${(p.steps || []).map(s => `<li><b>${esc(s.title)}</b> ${esc(s.do)}</li>`).join('')}</ol></section>
      <section class="tongue"><button class="btn go big" id="start">Start</button><button class="btn big" id="back">Back</button></section>`);
    const box = app.querySelector('#needs'), start = app.querySelector('#start');
    app.querySelector('#back').onclick = () => toLab(store.labGoal);
    if (p.broken) {
      app.querySelector('#problem').textContent = `What went wrong: ${String(p.problem || 'it did not start.').slice(0, 300)}`;
      app.querySelector('#rebuild').onclick = () => plan(store.labGoal || p.title);
    }
    start.onclick = () => live(p);
    const rows = new Map();
    let found = [];
    const ready = () => { start.disabled = !canStart(p); };
    ready();
    if (needs.length) box.innerHTML = '<p class="note">Looking for your devices…</p>';
    found = await scan(); if (!box.isConnected) return;
    box.innerHTML = needs.length ? `<h3>Connect</h3>${p.either ? '<p class="note">One of these is enough.</p>' : ''}` : '<p class="note">No device needed for this one.</p>';

    for (const need of needs) {
      const here = found.filter(d => d.kind === need.kind), name = kindName(need.kind);
      const row = document.createElement('div'); row.className = 'need'; row.dataset.kind = need.kind;
      row.innerHTML = `<div><b>${esc(name[0].toUpperCase() + name.slice(1))}</b>${need.must || p.either ? '' : ' <span class="note">(nice to have)</span>'}<p class="note">${esc(need.why || '')}</p><p class="state" role="status"></p></div>
        ${here.filter(d => d.id && (d.state === 'ready' || d.state === 'ask')).length > 1 ? `<select class="field" aria-label="Which ${esc(name)}">${here.map(d => `<option value="${esc(d.id)}">${esc(short(String(d.name || name)))}</option>`).join('')}</select>` : ''}
        <button class="btn">Connect</button><div class="preview"></div>`;
      box.append(row); rows.set(need.kind, row);
      const state = row.querySelector('.state'), button = row.querySelector('button');
      const usable = here.some(d => d.state === 'ready' || d.state === 'ask');
      const stuck = why => {
        state.textContent = why; state.className = 'state err';
        if (!need.must && !p.either) return;
        // Say what still works, and offer it.
        let out = row.querySelector('.still');
        if (!out) { out = document.createElement('div'); out.className = 'still'; row.append(out); }
        const other = p.either?.filter(k => k !== need.kind) || [], others = without(need.kind, p.title).slice(0, 3);
        out.innerHTML = `${other.length ? `<p>Use your ${esc(list(other.map(kindName)))} instead: that works too.</p>` : `<p>Without the ${esc(name)} I can still take you through the steps, and you tick them off yourself.</p><button class="chip" data-anyway>Go without the ${esc(name)}</button>`}
          ${others.length ? `<p>Or try one that does not need it:</p>${others.map(r => `<button class="chip" data-r="${esc(r.id)}">${esc(r.title)}</button>`).join('')}` : ''}`;
        out.querySelector('[data-anyway]')?.addEventListener('click', () => live(p));
        out.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => setup(Recipes.find(r => r.id === b.dataset.r).plan); });
      };
      if (!usable) {
        button.disabled = true;
        stuck(here[0]?.why || `I can’t find a ${name} here. Plug one in, then press Look again.`);
        const again = document.createElement('button'); again.className = 'chip'; again.textContent = 'Look again'; again.onclick = () => setup(p); button.after(again);
      } else state.textContent = here.length === 1 && here[0].name ? `Found: ${short(here[0].name)}` : '';
      button.onclick = async () => {
        button.disabled = true; state.className = 'state'; state.textContent = 'Connecting…';
        try {
          const id = row.querySelector('select')?.value || here.find(d => d.id)?.id;
          const c = await devices().connect(need.kind, { ...optionsOf(need), ...(id && { id }) });
          if (!row.isConnected) return c?.stop();
          if (!c) { button.disabled = false; state.textContent = 'You did not pick one. Press Connect to try again.'; return; }  // the browser's list was closed
          conns.set(need.kind, c); button.textContent = 'Connected'; row.classList.add('on'); state.textContent = `On: ${short(c.name || name)}`; row.querySelector('.still')?.remove();
          if (c.video) { row.querySelector('.preview').append(c.video); c.video.play?.().catch(() => {}); }
          sign(); ready();
        } catch (e) { button.disabled = false; if (row.isConnected) stuck(e.message || `I could not open the ${name}.`); }
      };
    }
    function sign() {
      let s = app.querySelector('.livesign');
      if (!s) { box.insertAdjacentHTML('afterbegin', '<div class="livebar"><span class="livesign">LIVE</span><span class="what"></span><button class="btn" id="off">Stop</button></div>'); s = box.querySelector('.livesign'); box.querySelector('#off').onclick = () => setup(p); }
      app.querySelector('.livebar .what').textContent = `Your ${list([...conns.keys()].map(kindName))} ${conns.size > 1 ? 'are' : 'is'} on`;
    }
  }

  // ---------- live ----------
  // The camera picture is fitted whole into the 16:9 stage, so places in it are moved to where they are shown.
  function place(video) {
    const vw = video?.videoWidth || 16, vh = video?.videoHeight || 9, s = Math.min(Stage.W / vw, Stage.H / vh);
    const sx = vw * s / Stage.W, sy = vh * s / Stage.H, ox = (1 - sx) / 2, oy = (1 - sy) / 2;
    return { point: p => p && { ...p, x: ox + p.x * sx, y: oy + p.y * sy }, box: b => b && { x: ox + b.x * sx, y: oy + b.y * sy, w: b.w * sx, h: b.h * sy }, unbox: b => ({ x: (b.x - ox) / sx, y: (b.y - oy) / sy, w: b.w / sx, h: b.h / sy }) };
  }
  function moved(stream, e, video) {
    if (!stream.startsWith('camera.') || !video) return e;
    const to = place(video);
    if (stream === 'camera.pose') return { ...e, points: e.points && Object.fromEntries(Object.entries(e.points).map(([k, p]) => [k, to.point(p)])) };
    if (stream === 'camera.hands') return { ...e, hands: (e.hands || []).map(h => ({ ...h, points: h.points.map(to.point) })) };
    if (stream === 'camera.motion') return { ...e, ...to.point({ x: e.x, y: e.y }) };
    if (stream === 'camera.grid') return { ...e, box: to.box(e.box) };
    return e;
  }
  // The built-in view of live numbers, for a plan whose code is broken.
  function numbers(e) {
    const r = v => typeof v === 'number' ? Math.round(v * 100) / 100 : v;
    const some = o => Object.entries(o || {}).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k} ${r(v)}`).join(', ');
    if (e.angles) return some(e.angles) || 'I can’t see your whole body yet';
    if (e.hands) return e.hands.map(h => `${h.side} hand, fingers up: ${Object.keys(h.fingers || {}).filter(f => h.fingers[f]).join(' ') || 'none'}`).join('; ') || 'no hands seen';
    if (e.cells) return `colours ${e.cells.slice(0, 9).map(c => c.map(Math.round).join(' ')).join(' | ')}`;
    const { stream, t, data, ...rest } = e;
    return some(rest) + (e.numbers ? `, numbers ${e.numbers.slice(0, 8).join(' ')}` : '') + (e.held ? `, held ${e.held.join(' ')}` : '') + (e.bytes ? `, bytes ${e.bytes.slice(0, 12).join(' ')}` : '') || 'data arriving';
  }

  function live(p) {
    endRun(); hush(); document.body.classList.add('lab-on');
    const steps = p.steps || [], cam = conns.get('camera');
    screen(`<div class="lab">
      <div class="livebar">${conns.size ? `<span class="livesign">LIVE</span><span class="what">${esc(list([...conns.keys()].map(kindName)))} on</span>` : '<span class="what">No device is on</span>'}<span class="heard" aria-hidden="true"></span><button class="btn" id="stop">Stop</button></div>
      <p class="says" aria-live="polite"></p>
      <div class="lab-grid"><div class="lab-main">
        <div class="lab-stage${cam && p.backdrop === 'camera' ? ' seeing' : ''}"></div>
        <p class="turn">Small picture? Turn your phone sideways.</p>
        <div class="ask-look" hidden></div>
        <form class="askbox typebox" hidden><input maxlength="200" autocomplete="off"><button class="btn">Send</button></form><div class="row mid widget-buttons"></div><div class="stats"></div><p class="trouble err" role="status"></p>
      </div><div class="lab-side"><ol class="checklist">${steps.map((s, i) => `<li data-i="${i}"><b>${esc(s.title)}</b><span>${esc(s.do)}</span><button class="chip">Done</button></li>`).join('')}</ol>
        ${p.safety ? `<p class="note"><b>Stay safe:</b> ${esc(p.safety)}</p>` : ''}</div></div></div>`, false, '');
    const $q = s => app.querySelector(s), box = $q('.lab-stage');
    const r = run = { p, offs: [], stats: new Map(), done: new Set(), by: new Map(), now: 0, since: Date.now(), looks: 0, lookAt: 0, summary: '', problem: '' };
    const says = words => { $q('.says').textContent = words; speak(words); };
    const here = () => run === r && box.isConnected;
    // The last clear thing a device sent, short and quiet, next to the LIVE pill.
    const heardBox = $q('.heard');
    let heardNow = '', heardWant = '', heardAt = 0, heardTimer = null;
    const showHeard = text => {
      if (!text || text === heardWant) return;
      heardWant = text;
      if (performance.now() - heardAt >= 250) { heardAt = performance.now(); heardNow = text; heardBox.textContent = text; return; }
      if (!heardTimer) heardTimer = setTimeout(() => {
        heardTimer = null;
        if (!here() || heardWant === heardNow) return;
        heardAt = performance.now(); heardNow = heardWant; heardBox.textContent = heardNow;
      }, 250 - (performance.now() - heardAt));
    };
    const camMiss = { pose: { seen: false, warned: false, timer: null, text: "I can't see you yet" }, hands: { seen: false, warned: false, timer: null, text: "I can't see a hand yet" } };
    const missLater = key => {
      const c = camMiss[key];
      if (c.seen) { c.seen = false; c.warned = false; clearTimeout(c.timer); c.timer = null; }
      if (c.seen || c.warned || c.timer) return;
      c.timer = setTimeout(() => { c.timer = null; if (!c.seen) { c.warned = true; showHeard(c.text); } }, 3000);
    };
    const heard = (stream, e) => {
      if (stream === 'midi.note') { if (e.on && e.note) showHeard(`heard ${e.note}`); }
      else if (stream === 'mic.pitch') { if (e.note && e.clarity > 0.8) showHeard(`heard ${e.note}`); }
      else if (stream === 'mic.onset') showHeard('heard a clap or hit');
      else if (stream === 'serial.line') { const t = String(e.text ?? '').slice(0, 20); if (t) showHeard(`got ${t}`); }
      else if (stream === 'gamepad.state') { const b = e.pressed?.at(-1); if (Number.isInteger(b)) showHeard(`button ${b + 1}`); }
      else if (stream === 'camera.pose') { const see = e.points && Object.values(e.points).some(p => p && p.v >= 0.5); if (see) { const c = camMiss.pose, first = !c.seen; c.seen = true; c.warned = false; clearTimeout(c.timer); c.timer = null; if (first) showHeard('I see you'); } else missLater('pose'); }
      else if (stream === 'camera.hands') { const see = Array.isArray(e.hands) && e.hands.length > 0; if (see) { const c = camMiss.hands, first = !c.seen; c.seen = true; c.warned = false; clearTimeout(c.timer); c.timer = null; if (first) showHeard('I see a hand'); } else missLater('hands'); }
    };
    const heardStop = () => {
      clearTimeout(heardTimer); heardTimer = null;
      for (const c of Object.values(camMiss)) { clearTimeout(c.timer); c.timer = null; c.seen = c.warned = false; }
      heardNow = heardWant = ''; if (heardBox) heardBox.textContent = '';
    };
    const mark = () => app.querySelectorAll('.checklist li').forEach((li, i) => { li.className = r.done.has(i) ? 'done' : i === r.now ? 'now' : ''; li.querySelector('button').textContent = r.done.has(i) ? 'Undo' : 'Done'; });
    const step = (i, state, who = 'widget') => {
      if (state === 'done') { r.done.add(i); r.by.set(i, who); if (r.now === i) r.now = Math.min(steps.length - 1, i + 1); }
      else { r.now = i; r.done.delete(i); r.by.delete(i); }
      mark();
    };
    mark();
    $q('.checklist').onclick = e => {
      const li = e.target.closest('li'); if (!li || !e.target.closest('button')) return;
      const i = +li.dataset.i;
      if (r.done.has(i)) { r.done.delete(i); r.by.delete(i); r.now = i; mark(); } else step(i, 'done', 'you');
    };
    $q('#stop').onclick = () => finish(r);
    if (cam?.video) { box.append(cam.video); cam.video.play?.().catch(() => {}); }
    says(steps[0]?.say || 'Here we go!');
    const events = () => needsOf(p).filter(n => conns.has(n.kind)).flatMap(n => Object.entries(n.streams || {}));
    // Events go to whoever draws them: the widget, or the plain view.
    const listen = give => {
      for (const [stream, opt] of events()) {
        const video = stream.startsWith('camera.') ? cam?.video : null;
        const options = stream === 'camera.grid' && opt?.box && video ? { ...opt, box: place(video).unbox(opt.box) } : opt || {};
        if (stream === 'camera.pose' || stream === 'camera.hands') missLater(stream === 'camera.pose' ? 'pose' : 'hands');
        try { r.offs.push(devices().listen(stream, options, e => { if (here()) { const ev = moved(stream, e, video); heard(stream, ev); give(stream, ev); } })); }
        catch (e) { $q('.trouble').textContent = e.message; }
      }
    };

    if (p.broken) {
      box.classList.add('plain');
      const view = document.createElement('dl'); view.className = 'numbers'; box.append(view);
      const rows = new Map(), show1 = stream => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = stream; dd.textContent = 'waiting'; view.append(dt, dd); rows.set(stream, dd); };
      events().forEach(([s]) => show1(s));
      if (!rows.size) view.textContent = 'No device is on, so there are no numbers. Follow the steps and tick them off.';
      let last = 0;
      listen((stream, e) => { if (performance.now() - last > 100) { last = performance.now(); rows.get(stream).textContent = numbers(e); } });
      r.offs.push(heardStop);
      r.offs.push(watch(r));
      return;
    }

    const buttons = $q('.widget-buttons'), stats = $q('.stats'), trouble = $q('.trouble'), typebox = $q('.typebox'), field = typebox.querySelector('input');
    const clear = () => { buttons.textContent = ''; typebox.hidden = true; box.classList.remove('drags'); box.querySelectorAll('.stopped, .empty').forEach(x => x.remove()); window.Sound?.stop(); };
    typebox.onsubmit = e => { e.preventDefault(); const words = field.value.trim(); if (!words) return; field.value = ''; r.stage?.type(words); };
    const start = () => {
      r.offs.splice(0).forEach(off => off()); r.stage?.stop(); clear(); trouble.textContent = ''; r.problem = '';
      r.stage = Stage.open(box, p, {
        say: says,
        step,
        stat(name, value) {
          let s = r.stats.get(name);
          if (!s) { const d = document.createElement('div'); d.append(document.createElement('b'), document.createElement('span')); d.lastChild.textContent = name; stats.append(d); r.stats.set(name, s = { el: d.firstChild }); }
          s.value = value; s.el.textContent = value;
        },
        button(name, on) {
          const have = [...buttons.children].find(b => b.textContent === name);
          if (!on) return have?.remove();
          const b = document.createElement('button'); b.className = 'btn'; b.textContent = name; b.onclick = () => r.stage.press(name); buttons.append(b);
        },
        look: (id, question) => looks(r, id, question, says),
        drag: on => box.classList.toggle('drags', on),
        type(label) {
          typebox.hidden = label === null; if (label === null) return;
          field.placeholder = label; field.setAttribute('aria-label', label || 'Type here');
        },
        play(sound) {
          if (!sound) return;
          if (store.sound) window.Sound.play(sound);
          else if (!r.quiet) { r.quiet = true; trouble.textContent = 'Your sound is off. Turn it on at the top to hear this.'; }
        },
        drew: () => box.querySelector('.empty')?.remove(),
        // Never an empty box without a word. It may still draw later, so it goes on.
        blank() {
          if (cam && p.backdrop === 'camera') return;
          box.insertAdjacentHTML('beforeend', '<div class="empty" role="status"><p>This widget has not drawn anything. You can still follow the steps, or start it again.</p><button class="btn">Start it again</button></div>');
          box.querySelector('.empty button').onclick = start;
        },
        finish(summary) { r.summary = summary; r.widgetFinished = true; finish(r); },
        error(text, fatal) { trouble.textContent = fatal ? 'This widget broke and could not start.' : 'Part of this widget broke. It may act oddly.'; console.warn('widget:', text); if (fatal) broke('This widget broke.'); },
        dead: why => broke(why === 'flood' ? 'This widget sent far too much, so I stopped it.' : why === 'left' ? 'This widget tried to leave, so I stopped it.' : 'This widget froze, so I stopped it.'),
      });
      listen((stream, e) => r.stage.send(stream, e));
      r.offs.push(watch(r), heardStop);
    };
    function broke(why) {
      if (!here()) return;
      r.offs.splice(0).forEach(off => off()); r.stage?.stop(); clear();
      box.insertAdjacentHTML('beforeend', `<div class="stopped" role="alert"><p>${esc(why)}</p><button class="btn go">Try again</button></div>`);
      box.querySelector('.stopped button').onclick = start;
    }
    // A place on the picture, in the widget's own measure.
    const where = e => {
      const b = box.getBoundingClientRect(), fit = (v, most) => Math.round(Math.min(1, Math.max(0, v)) * most);
      return { x: fit((e.clientX - b.left) / b.width, Stage.W), y: fit((e.clientY - b.top) / b.height, Stage.H) };
    };
    box.onclick = e => {
      if (e.target.closest('.stopped, .empty') || dragged) return;
      const at = where(e); r.stage?.tap(at.x, at.y);
    };
    // A drag, for widgets that ask for it. One finger only, and at most one move every 30 ms.
    let finger = null, from = null, movedAt = 0, dragged = false;
    const drag = (e, state) => { const at = where(e); if (Math.hypot(at.x - from.x, at.y - from.y) > 14) dragged = true; r.stage?.drag(at.x, at.y, state); };
    box.onpointerdown = e => {
      if (!e.isPrimary) return;
      dragged = false;  // a click that ends a real drag is no tap
      if (!box.classList.contains('drags') || e.button || e.target.closest('.stopped, .empty')) return;
      finger = e.pointerId; from = where(e); box.setPointerCapture(finger); drag(e, 'down');
    };
    box.onpointermove = e => { if (e.pointerId === finger && e.timeStamp - movedAt >= 30) { movedAt = e.timeStamp; drag(e, 'move'); } };
    box.onpointerup = box.onpointercancel = e => { if (e.pointerId === finger) { drag(e, 'up'); finger = null; } };
    start();
  }
  const short = name => name.length > 40 ? `${name.slice(0, 39)}…` : name;  // a very long device name
  // A device that goes away is said in plain words.
  function watch(r) {
    const off = devices()?.on?.('change', c => {
      if (run !== r) return;
      if (!conns.has(c?.kind) || !c.message || !['unplugged', 'back', 'problem', 'permission'].includes(c.type)) return;
      // Said once, and it stays on the line under the widget: the widget's own words would wipe it off Alien's line at once.
      if (r.problem === c.message) return;
      r.problem = c.message;
      speak(c.message);
      app.querySelector('.trouble').textContent = c.type === 'unplugged' ? `${c.message} Then press Stop and start again.` : c.message;
    });
    return typeof off === 'function' ? off : () => {};
  }

  // Pictures go to the AI only after a yes, at most one every 6 seconds and 12 a time.
  async function looks(r, id, question, says) {
    const no = why => r.stage?.looked(id, null, why);
    if (!conns.has('camera')) return no('The camera is not on.');
    if (!hasKey) return no('Looking needs an AI key. Paste one in Settings.');
    if (lookOk === false) return no('You said no to sending pictures.');
    if (r.looking) return no('I am still looking at the last one.');
    if (r.looks >= LOOKS) return no(`I already looked ${LOOKS} times. That is the limit for one go.`);
    if (Date.now() - r.lookAt < LOOK_GAP) return no('Wait a few seconds, then ask again.');
    r.looking = true;
    try {
      if (lookOk === null) {
        const box = app.querySelector('.ask-look'); box.hidden = false;
        box.innerHTML = '<p>May I send a picture from your camera to the AI, so I can look at your work?</p><div class="row mid"><button class="btn go" data-y>Yes, send pictures</button><button class="btn line" data-n>No</button></div>';
        box.scrollIntoView({ block: 'nearest' });
        lookOk = await new Promise(done => { box.querySelector('[data-y]').onclick = () => done(true); box.querySelector('[data-n]').onclick = () => done(false); });
        box.hidden = true;
        if (run !== r) return;
        if (!lookOk) return no('You said no to sending pictures.');
      }
      r.looks++; r.lookAt = Date.now();
      app.querySelector('.says').textContent = 'Looking…';
      const images = await devices().snapshot({ max: 960, frames: 1 }), s = r.p.steps?.[r.now] || {};
      const facts = [...r.stats].map(([k, v]) => `${k}: ${v.value}`).join(', ');
      const d = await api('coach/look', { goal: store.labGoal || r.p.title, step: { title: s.title, do: s.do }, question, images, facts });
      if (run !== r) return;
      r.stage?.looked(id, { see: String(d.see || ''), verdict: d.verdict, say: String(d.say || '') });
      if (d.say) says(String(d.say));
    } catch (e) { if (run === r) { app.querySelector('.says').textContent = e.message; no(e.message); } }
    finally { r.looking = false; }
  }

  // ---------- the end ----------
  function finish(r) {
    if (run !== r) return;
    const p = r.p, steps = p.steps || [], seconds = Math.round((Date.now() - r.since) / 1000);
    const time = seconds < 90 ? `${seconds} second${seconds === 1 ? '' : 's'}` : `${Math.round(seconds / 60)} minutes`;
    const used = [...conns.keys()].map(kindName), stats = [...r.stats];
    // The widget ticks from what the devices sent. Ticks made by hand were never checked.
    const byHand = r.done.size > 0 && [...r.done].every(i => r.by.get(i) === 'you');
    closeAll(); hush(); document.body.classList.remove('lab-on');
    const got = r.done.size, total = steps.length, finished = r.widgetFinished || (total > 0 && got === total);
    const line = finished ? 'Nice work, Earthling!' : got ? `You got ${got} of ${total} steps. You can go on any time.` : 'Stopped early. No problem, come back any time.';
    screen(`${talk(line, `${p.title}: ${time}.`)}
      ${r.summary ? '<section class="panel"><p id="sum"></p></section>' : ''}
      <section><h3>Steps ticked: ${r.done.size} of ${steps.length}</h3><ul class="can">${steps.map((s, i) => `<li class="${r.done.has(i) ? '' : 'not'}">${esc(s.title)}${r.done.has(i) ? ` <span class="note">(${r.by.get(i) === 'you' ? 'you ticked this' : 'the widget ticked this'})</span>` : ' (not yet)'}</li>`).join('')}</ul></section>
      ${stats.length ? `<div class="stats">${stats.map(([k, v]) => `<div><b>${esc(v.value)}</b><span>${esc(k)}</span></div>`).join('')}</div>` : ''}
      <p class="note end-note">${used.length ? (byHand ? 'No step was checked by a device. The ticks are yours.' : `I only know what your ${esc(list(used))} picked up, and I can miss or misread things.`) : 'No device was on, so I could not check anything. The ticks are yours.'} Everything is off now.</p>
      <section class="tongue"><button class="btn go big" id="again">Do it again</button><button class="btn big" id="lab">Back to Live Lab</button></section>`);
    if (r.summary) app.querySelector('#sum').textContent = r.summary;
    if (finished) face('party');
    speak(line);
    app.querySelector('#again').onclick = () => setup(p);
    app.querySelector('#lab').onclick = () => toLab(store.labGoal);
  }

  // "Do it live" on a lesson step.
  function doLive(goal) { tab = 'lab'; wanted = goal.slice(0, GOAL); store.labGoal = wanted; save(); home(); app.querySelector('#labgo input')?.focus(); }
  addEventListener('pagehide', closeAll);
  return { pane, away, leave, doLive, setup, live };
})();
