const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), dialog = $('#dialog'), bar = $('#bar');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pickOne = a => a[Math.floor(Math.random() * a.length)];

// ---------- saved on this computer ----------
const store = Object.assign({ sound: true, myVoice: false, style: '', progress: {}, mine: [], me: Learner.fresh() }, (() => { try { return JSON.parse(localStorage.alien || '{}'); } catch { return {}; } })());
const save = () => { try { localStorage.alien = JSON.stringify(store); } catch { /* full or blocked: the lesson still works */ } };
const prog = id => (store.progress[id] ??= { step: 0, done: false, missed: [] });
const lessonsAll = () => [...Roux.lessons, ...Ready.lessons, ...store.mine];
let hasKey = false, voice = {};
const aboutMe = () => Learner.summary(store.me, [...new Set(lessonsAll().filter(l => store.progress[l.id]?.done).map(l => l.title))]);
const dueIn = l => Learner.due(prog(l.id), Date.now()).filter(i => l.steps[i]);

// The server says when; the page says it on the student's own clock.
function when(iso) {
  const d = new Date(iso), day = d.toDateString() === new Date().toDateString() ? 'today' : 'tomorrow';
  return `${day} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}
async function api(path, body) {
  if (window.Pages) return Pages.api(path, body);  // the web copy has no server: app/pages.js
  let r;
  try { r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('Alien Learning is not running. Open it again from your apps.'); }
  if (path === 'say' && r.ok) return r.blob();
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.back ? `${d.error} It comes back ${when(d.back)}.` : d.error || 'Something broke. Try again.'), { field: d.field });
  return d;
}

// A lesson that arrives part by part: on(name, data) for each one. stop: an AbortSignal.
async function lessonLive(body, on, stop) {
  if (window.Pages) return Pages.live(body, (name, d) => !stop.aborted && on(name, d));
  let r;
  try { r = await fetch('/api/lesson', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, live: true }), signal: stop }); }
  catch (e) { if (stop.aborted) return; throw new Error('Alien Learning is not running. Open it again from your apps.'); }
  const sorry = d => Object.assign(new Error(d.back ? `${d.error} It comes back ${when(d.back)}.` : d.error || 'Something broke. Try again.'), { field: d.field });
  if (!r.ok) throw sorry(await r.json().catch(() => ({})));
  const reader = r.body.getReader(), letters = new TextDecoder(); let held = '';
  for (;;) {
    let part; try { part = await reader.read(); } catch { if (stop.aborted) return; throw new Error('The lesson stopped in the middle. Try again.'); }
    held += part.done ? letters.decode() : letters.decode(part.value, { stream: true });
    const lines = held.split('\n'); held = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const { part: name, ...d } = JSON.parse(line);
      if (name === 'error') throw sorry(d);
      on(name, d);
    }
    if (part.done) return;
  }
}

// ---------- voice ----------
const audio = new Audio(); let turn = 0;
let tongue;   // the foreign words of the lesson on screen, so Alien says them right
const sayIt = (text, mine) => api('say', { text, mine, tongue });
function hush() { turn++; audio.pause(); window.speechSynthesis?.cancel(); document.body.classList.remove('talking'); }
// Gives true when it was said to the end, false when there was no sound, and nothing when something else came in between.
async function speak(text) {
  hush(); if (!store.sound) return false;
  let heard = true; const me = turn, stop = () => { if (me === turn) document.body.classList.remove('talking'); };
  try {
    // The first sentence starts at once. The rest is made while it plays.
    const cut = store.myVoice || !voice.alien ? null : text.match(/^(.{12,}?[.!?]+)\s+(\S[^]*)$/);
    const parts = (cut ? [cut[1], cut[2]] : [text]).map(t => sayIt(t, store.myVoice));
    parts.forEach(p => p.catch(() => {}));
    for (const [n, part] of parts.entries()) {
      let blob; try { blob = await part; } catch (e) { if (n) text = cut[2]; throw e; }
      if (me !== turn) return;
      if (audio.src) URL.revokeObjectURL(audio.src);
      audio.src = URL.createObjectURL(blob);
      await new Promise((ok, no) => {
        audio.onended = ok; audio.onpause = () => { if (!audio.ended) ok(); }; audio.onerror = no;
        audio.play().then(() => { if (me === turn) document.body.classList.add('talking'); }, e => { if (e.name !== 'NotAllowedError') return no(e); heard = false; ok(); });
      });
      if (me !== turn) return;
    }
  } catch {
    if (me !== turn) return;
    if (!window.speechSynthesis) return false;
    heard = false;
    await new Promise(ok => { const u = new SpeechSynthesisUtterance(text); u.rate = 1.15; u.pitch = 1.2; u.onend = () => { heard = true; ok(); }; u.onerror = ok; u.onstart = () => me === turn && document.body.classList.add('talking'); speechSynthesis.speak(u); setTimeout(ok, 20000); });
    if (me !== turn) return;
  }
  stop(); return heard;
}
// Your own voice takes a few seconds per line, so the likely next lines start early. The space alien needs no head start.
const warm = (...lines) => { if (store.sound && store.myVoice && voice.mine) lines.filter(Boolean).forEach(text => sayIt(text, true).catch(() => {})); };

// ---------- drawings ----------
// Alien draws a step, checks the drawing and fixes it. That takes about a minute, so it starts before you ask. Good ones are kept with the lesson.
const drawing = new Map();
function drawStep(lesson, s) {
  if (s.pic) return Promise.resolve(s.pic);
  if (s.moves) return Promise.reject(new Error('This step has its own cube.'));  // the app's exact cube, never an AI drawing
  if (!drawing.has(s)) drawing.set(s, api('draw', { lesson: lesson.title, step: { ...s, pic: undefined } }).then(d => { s.pic = { svg: d.svg, alt: d.alt }; save(); return s.pic; }).finally(() => drawing.delete(s)));
  return drawing.get(s);
}
// As an <img>, a drawing can never run code.
const picture = p => `<img class="pic" alt="${esc(p.alt)}" src="data:image/svg+xml,${encodeURIComponent(p.svg)}">`;
function showDrawing(box, lesson, s) {
  const put = html => { if (box.isConnected) box.innerHTML = html; };
  if (s.pic) return put(picture(s.pic));
  if (!hasKey && !window.Pages) return put('<p class="note">I need an AI key to draw this. Paste one in Settings.</p>');
  put('<div class="load" role="progressbar" aria-label="Drawing"><i></i></div><p class="note">I’m drawing this one, and I check it before you see it. That can take a few minutes. Don’t wait for me: carry on!</p>');
  drawStep(lesson, s).then(p => put(picture(p)), e => {
    put(`<p>${esc(e.message)}</p>${window.Pages ? '' : '<button class="btn">Draw it again</button>'}`);
    const b = $('.btn', box); if (b) b.onclick = x => { x.stopPropagation(); showDrawing(box, lesson, s); };
  });
}

// ---------- pieces ----------
const talk = (line, sub = '', big = false) => `<section class="talk"><div class="bubble" aria-live="polite">${big ? `<h1>${esc(line)}</h1>` : `<p class="line${line.length > 260 ? ' long' : line.length > 90 ? ' mid' : ''}">${esc(line)}</p>`}${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div></section>`;
const TEETH = `<div class="teeth" aria-hidden="true">${'<span class="tooth"></span>'.repeat(4)}</div>`;
const face = (...c) => { document.body.classList.remove('party', 'thinking'); document.body.classList.add(...c); };
// Alien looks at the pointer.
addEventListener('pointermove', e => {
  document.querySelectorAll('.eye').forEach(eye => {
    const b = eye.getBoundingClientRect(), k = v => Math.max(-1, Math.min(1, v / 420));
    eye.style.setProperty('--lx', `${k(e.clientX - b.left - b.width / 2) * b.width * .2}px`);
    eye.style.setProperty('--ly', `${k(e.clientY - b.top - b.height / 2 - 160) * b.height * (e.clientY > b.top + 160 ? .06 : .3)}px`);
  });
}, { passive: true });
function setBar(n, i) {
  bar.hidden = !n;
  if (n) bar.innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('') + `<span>${i + 1}/${n}</span>`;
}
let tool = null; const stopTool = () => { tool?.stop(); tool = null; };
function show(html, slim, teeth = TEETH) { stopCube(); stopTool(); window.Coach?.leave(); app.className = slim ? 'slim' : ''; face(); app.innerHTML = teeth + html; window.scrollTo(0, 0); tabRow(); }
// On a narrow screen the tabs scroll. Fade the side that has more, and keep the chosen tab in sight.
function tabRow() {
  const row = $('nav.teeth', app); if (!row) return;
  const fade = () => { row.classList.toggle('more-left', row.scrollLeft > 4); row.classList.toggle('more-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
  const on = $('[aria-pressed=true]', row);
  if (on) { const a = on.getBoundingClientRect(), b = row.getBoundingClientRect(); if (a.left < b.left + 40 || a.right > b.right - 40) row.scrollLeft += a.left - b.left - (b.width - a.width) / 2; }
  row.onscroll = fade; fade();
}
addEventListener('resize', tabRow);

// ---------- cube player ----------
let cubeTimer = 0; const stopCube = () => { clearInterval(cubeTimer); cubeTimer = 0; };
const TICK = "A move with ' (I say “tick”) turns that side the other way: anticlockwise as you look at that side.";
const tickNote = alg => alg.includes("'") ? `<p class="note">${esc(TICK)}</p>` : '';
function cube(box, c, caption = '') {
  stopCube();
  const S = Cube.solved(), moves = c.alg ? Cube.parse(c.alg) : [], opt = { keep: c.keep, view: c.view, label: caption || 'The cube you are building', sides: true };
  // A corner view hides one side, so say which colour is round there. Green is not always drawn in the middle, so say where it is.
  const hidden = c.view === 'left' ? 'Orange is hidden: it is round the right side.' : 'Red is hidden: it is round the left side.';
  // A lesson step's moves start from a solved cube. The colours are always the app's own, so say which is which and what a letter means.
  if (!moves.length) { box.innerHTML = Cube.svg(S, opt) + `<p class="note">${esc(caption || (c.keep && c.keep !== 'all' ? 'The goal. Grey squares do not matter yet.' : 'Hold yours like this.'))} Green faces you. ${hidden}</p>`; return; }
  const states = [c.fromSolved ? S : Cube.run(S, c.start ?? Cube.invert(c.alg))]; moves.forEach(m => states.push(Cube.move(states.at(-1), m)));
  let i = 0;
  box.innerHTML = `<div class="pic"></div><div class="moves">${moves.map(m => `<b>${esc(m)}</b>`).join('')}</div>
    <div class="row"><button class="chip" data-c="back">Back</button><button class="chip" data-c="play">Play</button><button class="chip" data-c="next">Next move</button></div>
    <p class="note over" role="status"></p>${tickNote(c.alg)}
    <p class="note">${esc(caption || (c.fromSolved ? 'Yellow is up, green is in front and orange is on the right. A letter like U or R names a side, not a colour.' : 'One example. Your pieces may start somewhere else.'))}</p>`;
  const draw = () => {
    $('.pic', box).innerHTML = Cube.svg(states[i], opt);
    box.querySelectorAll('.moves b').forEach((b, k) => { b.className = k < i - 1 ? 'past' : k === i - 1 ? 'on' : ''; });
    $('[data-c=play]', box).textContent = cubeTimer ? 'Pause' : i === moves.length ? 'Again' : 'Play';
    $('[data-c=next]', box).disabled = i === moves.length;
    $('.over', box).textContent = i === moves.length ? 'That’s all the moves.' : '';
  };
  box.onclick = e => {
    const a = e.target.closest('[data-c]')?.dataset.c; if (!a) return;
    const was = cubeTimer; stopCube();
    if (a === 'next') i = Math.min(i + 1, moves.length);
    if (a === 'back') i = Math.max(i - 1, 0);
    if (a === 'play' && !was) {
      if (i === moves.length) i = 0;
      cubeTimer = setInterval(() => { i++; if (i >= moves.length) { i = moves.length; stopCube(); } draw(); }, 850);
    }
    draw();
  };
  draw();
}
function scramble() {
  const faces = 'RLUDFB', out = []; let last = -1, before = -1;
  while (out.length < 20) {
    const f = Math.floor(Math.random() * 6);
    if (f === last || (f >> 1 === last >> 1 && f >> 1 === before >> 1)) continue;
    out.push(faces[f] + pickOne(['', "'", '2'])); before = last; last = f;
  }
  return out.join(' ');
}

// ---------- maps for the last six edges ----------
const SPOTS = { UB: [105, 30, 'back'], UL: [30, 105, 'left'], UR: [180, 105, 'right'], UF: [105, 180, 'front'], DF: [65, 285, 'front'], DB: [145, 285, 'back'] };
const ORDER = ['UF', 'UR', 'UB', 'UL', 'DF', 'DB'];
const NAME = { UF: 'top front', UR: 'top right', UB: 'top back', UL: 'top left', DF: 'bottom front', DB: 'bottom back' };
const map = cls => `<svg class="map" viewBox="0 0 280 350" role="group" aria-label="Map of the six edges"><text x="0" y="16">From above</text><rect class="fix" x="105" y="105" width="66" height="66" rx="6"/>
  ${Object.entries(SPOTS).map(([k, [x, y, t]]) => `<rect class="spot ${cls[k] || ''}" data-s="${k}" tabindex="0" role="button" aria-label="${NAME[k]}" aria-pressed="${!!cls[k]}" x="${x}" y="${y}" width="66" height="66" rx="6"/><text x="${x + 33}" y="${y + 38}" text-anchor="middle" class="${cls[k] ? 'lit' : ''}">${t}</text>`).join('')}<text x="0" y="276">Bottom</text></svg>`;
function helper(kind, box) {
  const result = (alg, keep, words) => {
    const r = $('.res', box);
    if (alg === undefined) { r.innerHTML = `<p class="err">${esc(words)}</p>`; return; }
    if (!alg) { r.innerHTML = `<h3>${esc(words)}</h3>`; return; }
    r.innerHTML = `<h3>Do these moves</h3><div class="moves" style="justify-content:flex-start">${Cube.parse(alg).map(m => `<b>${esc(m)}</b>`).join('')}</div><p class="note">${esc(words)}</p>${tickNote(alg)}`;
  };
  if (kind === 'flip') {
    const on = new Set();
    const draw = f => {
      box.innerHTML = `<h3>On YOUR cube: Tap every flipped edge</h3>${map(Object.fromEntries([...on].map(k => [k, 'on'])))}<div class="res"></div>`;
      const key = ORDER.filter(k => on.has(k)).join();
      if (on.size % 2) result(undefined, 0, `${on.size} flipped. It must be an even number, so keep looking.`);
      else result(Tables.flip[key], 0, on.size ? 'Top centre must be yellow or white before you start.' : 'Nothing tapped yet. No flipped edges? Go to the next step!');
      if (f) $(`[data-s=${f}]`, box).focus();
    };
    box._tap = k => { on.has(k) ? on.delete(k) : on.add(k); draw(k); }; draw();
  }
  if (kind === 'sides') {
    const at = { a: null, b: null }, EDGE = { a: 'Red-yellow', b: 'Orange-yellow' };
    const draw = f => {
      const { a, b } = at, placed = ['a', 'b'].filter(k => at[k]).map(k => `${EDGE[k]}: ${NAME[at[k]]}.`).join(' ');
      box.innerHTML = `<h3>On YOUR cube${a && b ? '' : `: Tap where ${a ? 'orange' : 'red'}-yellow is`}</h3>${map({ ...(a && { [a]: 'a' }), ...(b && { [b]: 'b' }) })}
        <p class="note placed" role="status">${placed ? esc(placed) + ' Tap it again to take it back.' : ''}</p><div class="res"></div>${a && b ? '<button class="chip" data-again>Start again</button>' : ''}`;
      if (a && b) { const alg = Tables.sides[[a, b].sort().join()]; result(alg, 0, alg ? 'Now both should be on the bottom.' : 'Both are already on the bottom. Next step!'); }
      if (f) { const spot = $(`[data-s=${f}]`, box); spot.focus({ preventScroll: true }); spot.scrollIntoView({ block: 'nearest' }); }
    };
    // With both placed, another spot does nothing: it must not move an edge behind the learner's back.
    box._tap = k => {
      const taken = ['a', 'b'].find(e => at[e] === k), free = ['a', 'b'].find(e => !at[e]);
      if (taken) at[taken] = null; else if (free) at[free] = k; else return;
      draw(k);
    };
    box._again = () => { at.a = at.b = null; draw(); }; draw();
  }
  if (kind === 'middle') {
    const E = { UF: 'Green and yellow', UB: 'Blue and yellow', DF: 'Green and white', DB: 'Blue and white' };
    const sel = (id, label, o) => `<label>${label}<select class="field" id="${id}"><option value="">Pick one</option>${Object.entries(o).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
    box.innerHTML = `<h3>On YOUR cube: What do you see on top?</h3>${sel('m1', 'Front top edge', E)}${sel('m2', 'Back top edge', E)}${sel('m3', 'Top centre', { Y: 'Yellow', W: 'White' })}<div class="res"></div>`;
    box.onchange = () => {
      const k = ['#m1', '#m2', '#m3'].map(i => $(i, box).value); if (k.some(v => !v)) return;
      const alg = Tables.middle[k.join()];
      result(alg, 0, alg === undefined ? 'Those two edges can’t be the same one. Look again.' : alg ? 'After this, your cube is SOLVED.' : 'That cube is already solved. Look at you!');
    };
  }
  box.onclick = e => { const s = e.target.closest('[data-s]'); if (s) box._tap?.(s.dataset.s); else if (e.target.closest('[data-again]')) box._again(); };
  box.onkeydown = e => { const s = e.target.closest('[data-s]'); if (s && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); box._tap?.(s.dataset.s); } };
}

// ---------- Witty clips ----------
let ytReady;
const loadYT = () => ytReady ??= new Promise((ok, no) => {
  window.onYouTubeIframeAPIReady = ok; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = no; document.head.append(s); setTimeout(no, 10000);
});
const LOADING = '<p class="loading">Loading the clip...</p>';
async function clip(box, c, victory) {
  const url = `https://www.youtube.com/watch?v=${c.id}&t=${c.start}s`;
  box.innerHTML = `<h3>${victory ? 'A victory clip from Witty Alien’s channel' : 'Witty Alien'}</h3><div class="screen">${LOADING}<div></div></div><p class="note"><a href="${url}" target="_blank" rel="noopener">${esc(c.title)}</a> on his channel</p>`;
  const screen = $('.screen', box); let player, played = false;
  // No clip after 12 seconds: show a link, not a black box. A victory clip is only a bonus, so it just goes.
  const giveUp = () => { if (played || !screen.isConnected) return; played = true; player?.destroy?.(); if (victory) return box.remove(); screen.remove(); $('.note', box).insertAdjacentHTML('beforebegin', `<p>The clip did not load here.</p><a class="btn" href="${url}" target="_blank" rel="noopener">Watch it on YouTube</a>`); };
  // At the end the player goes away. Its own play button would run on past the clip.
  const over = () => { player.destroy(); screen.classList.add('over'); screen.innerHTML = '<button class="btn">Play it again</button>'; $('.btn', screen).onclick = () => clip(box, c, victory); };
  try {
    await loadYT(); if (!box.isConnected) return;
    setTimeout(giveUp, 12000);
    player = new YT.Player(screen.lastElementChild, { videoId: c.id, playerVars: { start: c.start, end: c.end, autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
      events: { onError: giveUp, onAutoplayBlocked: () => { played = true; $('.loading', screen)?.remove(); }, onStateChange: e => { if (e.data === 1) played = true; if (e.data === 0) over(); },
        onReady: e => { $('.loading', screen)?.remove(); if (!store.sound) e.target.mute(); e.target.playVideo(); } } });
  } catch { giveUp(); }
}

// ---------- home ----------
// A pasted topic that is too long is cut after a whole word, and the student is told. maxlength alone cuts in silence.
const TOPIC = 100;
function shorten(text) {
  const t = text.replace(/\s+/g, ' ').trim(); if (t.length <= TOPIC) return t;
  const cut = t.slice(0, TOPIC + 1), end = cut.lastIndexOf(' ');
  return cut.slice(0, end > 0 ? end : TOPIC);
}
function topicBox(box, note) {
  box.onpaste = e => {
    const all = box.value.slice(0, box.selectionStart) + e.clipboardData.getData('text') + box.value.slice(box.selectionEnd);
    if (all.trim().length <= TOPIC) return;
    e.preventDefault(); box.value = shorten(all); note('That was too long, so I shortened it. Change it if you like.');
  };
}
const HELLO = ['What are we learning today?', 'Name a thing. ANY thing!', 'Back for more? I LOVE it. What’s next?'];
let tab = 'learn';
function home() {
  onScreen = null; hush(); setBar(0); tongue = undefined;
  // Any topic comes first. The cube is one starter course, in the last tab.
  const next = [...store.mine, ...Ready.lessons].find(l => prog(l.id).step && !prog(l.id).done);
  const missed = lessonsAll().reduce((n, l) => n + dueIn(l).length, 0), known = Learner.best(store.me);
  const card = l => { const p = prog(l.id); return `<button class="lesson${p.done ? ' done' : ''}" data-l="${esc(l.id)}"><b>${esc(l.title)}</b><span>${p.done ? 'Done. Play it again?' : p.step ? `Step ${p.step + 1} of ${stepsOf(l)}` : esc(l.blurb || `${stepsOf(l)} step${stepsOf(l) === 1 ? '' : 's'}`)}</span></button>`; };
  const course = (id, body) => `<section class="kit" data-pane="${id}">${body}</section>`;
  const PANES = { learn: 'Learn anything', lab: 'Live Lab', ...(store.mine.length && { mine: 'Your lessons' }), me: 'About you', roux: 'Try a course: Rubik’s cube' };
  if (!PANES[tab]) tab = 'learn';
  show(`${course('learn', `${talk(Object.values(store.progress).some(p => p.done) ? HELLO[2] : HELLO[0], '', true)}
      <form class="askbox" id="go"><input name="t" aria-label="Topic" placeholder="Type any topic" autocomplete="off" maxlength="100"><button class="btn go">Teach me</button></form>
      <p class="err mid-text" id="goerr" role="alert"></p>
      ${styleRow()}
      ${window.Pages && !hasKey ? ''  // the web copy starts without a key: only offer what works
        : `<div class="row mid">${['Fractions', 'Guitar chords', 'World War 1', 'Spanish greetings'].map(t => `<button class="chip" data-t="${t}">${t}</button>`).join('')}</div>`}
      <h3 class="mid-text">Ready now, no key needed</h3><div class="row mid">${Object.entries(Ready.topics).map(([id, t]) => `<button class="chip" data-now="${id}">${esc(t.name)}</button>`).join('')}${Recipes.slice(0, 3).map(r => `<button class="chip" data-ready="${esc(r.id)}">${esc(r.title)}</button>`).join('')}<button class="chip" data-ready="">Rubik’s cube</button></div>
      ${missed ? `<section class="panel why"><p><b>Rematch!</b> ${missed === 1 ? 'One question got you' : `${missed} questions got you`} last time. Get them back.</p><button class="btn" id="re">Rematch</button></section>` : ''}`)}
    ${course('lab', '')}
    ${course('roux', `<div class="course">${Cube.svg(Cube.solved(), { keep: 'blocks' })}<div><h2>Roux: solve the cube in blocks</h2><div class="lessons">${Roux.lessons.map(card).join('')}</div></div></div>`)}
    ${course('mine', `<h2>Your lessons</h2><ul class="mine">${store.mine.map(l => `<li>${card(l)}<button class="chip" data-del="${esc(l.id)}" aria-label="Remove ${esc(l.title)}">Remove</button></li>`).join('')}</ul>`)}
    ${course('me', `<h2>What Alien knows about you</h2>
      <p>${known ? `<b>${Learner.NAMES[known]}</b> works best for you: ${store.me.ways[known].won} of ${store.me.ways[known].shown} right on the first try. I start with it now.` : 'You tell me how you learn best, and I teach that way.'}</p>
      <label>Things you like. I use them in examples.<input class="field" id="likes" maxlength="200" placeholder="Minecraft, basketball, drawing" value="${esc(store.me.likes)}"></label><p class="note" id="saved" role="status"></p>
      <p id="bestline">${styleLine()}</p>
      <div class="row">${store.me.misses.length >= 2 ? '<button class="btn" id="weak">Practice my weak spots</button>' : ''}<button class="btn line" id="forget">Forget what you know about me</button></div>`)}
    <section class="tongue">${next ? `<button class="btn big" data-l="${esc(next.id)}">Keep going: ${esc(next.title)}</button>` : ''}<button class="btn big" data-t="">Use my homework, notes or a link</button></section>`, true,
    `<nav class="teeth" aria-label="Sections">${Object.entries(PANES).map(([k, n]) => `<button class="tooth" data-tab="${k}">${n}</button>`).join('')}</nav>`);
  const open = t => { tab = t; app.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== t; }); app.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t)); $('.tongue', app).hidden = t === 'lab'; if (t !== 'lab') Coach.away(); tabRow(); };
  Coach.pane($('[data-pane=lab]'));
  open(tab);
  // Saved at every key, so leaving the page can't lose it. "Saved" shows once the typing stops.
  let shown; $('#likes').oninput = e => { store.me.likes = e.target.value; save(); $('#saved').textContent = ''; clearTimeout(shown); shown = setTimeout(() => { const s = $('#saved'); if (s) s.textContent = 'Saved'; }, 500); };
  $('#bestline').onclick = e => { if (e.target.closest('button')) styleDialog(); };
  $('#forget').onclick = () => { store.me = Learner.fresh(); save(); home(); };
  if ($('#weak')) $('#weak').onclick = () => { const go = () => cook({ mode: 'practice', topic: 'The ideas this learner got wrong', level: 'They had a first lesson on each idea' }); hasKey ? askStyle(go) : settings(() => askStyle(go)); };
  $('#go').onsubmit = e => { e.preventDefault(); const t = e.target.t.value.trim(); if (t) return setup(t); $('#goerr').textContent = 'Type a topic first'; e.target.t.focus(); };
  $('#go').oninput = e => { $('#goerr').textContent = e.target.value.length < TOPIC ? '' : 'That is as long as a topic can be.'; };
  topicBox($('#go input'), m => { $('#goerr').textContent = m; });
  if (missed) $('#re').onclick = rematch;
  app.onclick = e => {
    const x = e.target.closest('[data-tab]'); if (x) return open(x.dataset.tab);
    const t = e.target.closest('[data-t]'), l = e.target.closest('[data-l]'), d = e.target.closest('[data-del]');
    if (t) setup(t.dataset.t);
    const r = e.target.closest('[data-ready]'); if (r && !r.dataset.ready) return open('roux');
    if (r) { const x = Recipes.find(x => x.id === r.dataset.ready); open('lab'); return Coach.setup(x.plan, x.title); }
    const n = e.target.closest('[data-now]'); if (n) return openReady(n.dataset.now);
    if (l) { const L = lessonsAll().find(x => x.id === l.dataset.l), p = prog(L.id); teach(L, p.step); }
    if (d) { store.mine = store.mine.filter(x => x.id !== d.dataset.del); delete store.progress[d.dataset.del]; save(); home(); }
  };
}

// ---------- new lesson ----------
function setup(topic, kept = {}, problem) {
  const ready = Ready.find(topic); if (ready && !hasKey) return openReady(ready);
  if (!hasKey) return settings(() => setup(topic, kept, problem));
  if (!styleNow()) return askStyle(() => setup(topic, kept, problem));
  hush(); setBar(0); tongue = undefined; app.onclick = null;
  const things = kept.things || []; let level = kept.level || '';
  const line = topic ? `${topic}? YES. Great pick! What can you do already, and what do you want to learn?` : 'Show me your stuff! Homework, notes, a video. I turn it into a lesson!';
  show(`${talk(line)}${ready ? `<section class="panel why"><p><b>This one is ready now.</b> No waiting, and it costs nothing.</p><button class="btn go" id="readynow">Start ${esc(Ready.topics[ready].name)}</button></section>` : ''}${styleRow()}<form class="kit" id="f">
    ${topic ? '' : '<label>Topic, if you want one<input class="field" name="topic" maxlength="100"></label><p class="note" id="cut" role="status"></p>'}
    <label>Tell Alien in your own words<textarea class="field tell" name="notes" maxlength="60000" placeholder="I can already ...  I want to learn ..."></textarea></label>
    <p class="note">Say what you can do already, so I skip it. You can paste notes here too.</p>
    <div class="row" role="group" aria-label="What you know already"><span class="note">Or just tap one:</span>${['Nothing yet', 'A little bit', 'Quite a lot'].map((l, i) => `<button type="button" class="chip" data-v="${l}" aria-pressed="${l === level}">${l}</button>`).join('')}</div>
    <h3>Got your own material? Add it.</h3>
    <div class="row"><button type="button" class="btn" id="add">Add files</button><button type="button" class="btn" id="cam">Use the camera</button><span class="note">Photos, videos, PDFs or text.</span></div>
    <input type="file" id="files" multiple accept="image/*,video/*,.pdf,.txt,.md,.csv" hidden><div class="files" id="list"></div>
    <label>YouTube link<input class="field" name="link" inputmode="url" placeholder="https://www.youtube.com/watch?v="></label><p class="err" id="linkerr" role="alert"></p>
    <p class="err" id="err" role="alert"></p></form><section class="tongue"><button class="btn go big" form="f">Make my lesson</button></section>`, true);
  if (!problem) speak(line);
  if (ready) $('#readynow').onclick = () => openReady(ready);
  if (!topic) topicBox($('#f [name=topic]'), m => { $('#cut').textContent = m; });
  const list = () => { $('#list').innerHTML = things.map((t, i) => `<span>${esc(t.name)}<button type="button" data-x="${i}" aria-label="Remove ${esc(t.name)}">Remove</button></span>`).join(''); };
  const err = m => { $('#err').textContent = m || ''; };
  const form = $('#f'); form.notes.value = kept.notes || ''; form.link.value = kept.link || ''; if (form.topic) form.topic.value = kept.name || ''; list();
  if (problem?.message) { const at = $(problem.field === 'link' ? '#linkerr' : '#err'); at.textContent = problem.message; at.scrollIntoView({ block: 'center' }); }
  $('#add').onclick = () => $('#files').click();
  $('#files').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; err(); for (const f of fs) { try { things.push(await Media.read(f)); } catch (x) { err(x.message); } } if ($('#list')) list(); };
  $('#cam').onclick = async () => { hush(); const p = await Media.camera(dialog, 'Show me what you’ve got'); if (p) { things.push({ name: p.length > 1 ? 'Camera video' : 'Camera photo', images: p }); list(); } };
  $('#f').onclick = e => {
    const v = e.target.closest('[data-v]'), x = e.target.closest('[data-x]');
    if (v) { level = v.dataset.v === level ? '' : v.dataset.v; $('#f').querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === level)); }
    if (x) { things.splice(+x.dataset.x, 1); list(); }
  };
  $('#f').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const images = things.flatMap(t => t.images || []), files = things.filter(t => t.doc).map(t => t.doc);
    if (images.length > 12) return err('That is a lot of pictures. Keep it to 12, and a video counts as 6.');
    if (files.length > 3) return err('Three documents at a time, please.');
    const body = { topic: topic || f.topic.value.trim(), level, notes: f.notes.value, link: f.link.value.trim(), images, files };
    if (!(body.topic || body.notes.trim() || body.link || images.length || files.length)) return err('Give me a topic or some material first.');
    cook(body, why => setup(topic, { level, things, notes: f.notes.value, link: f.link.value, name: f.topic?.value }, why));
  };
}
// Shows what really happens, and opens step 1 the moment it is there. The other steps arrive while the learner is busy.
// back: shows the form again, still filled in, with the reason.
const CAN = { beginner: 'New to this', intermediate: 'You know the basics', advanced: 'You are advanced' };
async function cook(body, back) {
  body = { ...body, style: body.style ?? takeStyle() };
  tongue = undefined; setBar(0); app.onclick = null;
  const line = pickOne(['On it! I read what you wrote first.', 'Loading my brain. All three of them!', 'Okay! Let me see what you need.']);
  show(`<div id="talk">${talk(line)}</div><div class="load" role="progressbar" aria-label="Making your lesson"><i></i></div><ol class="stages" id="stages" aria-live="polite"></ol><div class="row mid"><span class="note" id="clock">0 seconds</span><button class="btn line" id="no">Cancel</button></div>`, true); face('thinking');
  const here = $('.load'), stop = new AbortController(), begin = Date.now(); let lesson, plan;
  const tick = setInterval(() => { if (!here.isConnected) return clearInterval(tick); const n = Math.round((Date.now() - begin) / 1000); $('#clock').textContent = `${n} second${n === 1 ? '' : 's'}`; }, 500);
  $('#no').onclick = () => { stop.abort(); if (back) back({ message: '' }); else home(); }; speak(line);
  const stage = (words, more = '') => { if (!here.isConnected) return; $('#stages').lastElementChild?.classList.add('done'); $('#stages').insertAdjacentHTML('beforeend', `<li>${esc(words)}${more ? `<span>${esc(more)}</span>` : ''}</li>`); };
  const extra = body.style && !body.images?.length && !body.files?.length && !body.link && (body.notes || '').length < 3000 && body.mode !== 'practice' ? { asked: { topic: body.topic, level: body.level, notes: body.notes, how: body.how, style: body.style } } : {};
  const on = (name, d) => {
    if (name === 'stage') {
      if (d.now === 'read') stage('Reading what you wrote');
      if (d.now === 'search') stage(`Looking for a real tutorial for “${d.named}”`);
      if (d.now === 'watch') stage('Reading what the tutorial says', `${d.video.title}, by ${d.video.channel}`);
      if (d.now === 'write') stage('Writing step 1');
    }
    if (name === 'plan') {
      plan = d; if (!here.isConnected) return;
      if (d.hello) { $('#talk').innerHTML = talk(d.hello); speak(d.hello); }
      stage(`Your goal: ${d.goal}`, `${CAN[d.level]}${d.knows.length ? `. I skip: ${d.knows.join('; ')}` : ''}`);
    }
    if (name === 'facts') {
      if (d.video) extra.video = { ...d.video, used: d.used };
      if (d.state === 'none') { extra.unknown = d.named; extra.asked = { topic: body.topic, level: body.level, notes: body.notes, style: body.style }; extra.instead = d.skill; stage(`I found no real tutorial for “${d.named}”`, d.skill ? `I will not make its moves up. First we train: ${d.skill}` : 'I will not make its moves up.'); }
    }
    if (name === 'title') {
      lesson = { id: 'mine-' + Date.now(), title: d.title, kind: d.kind, level: d.level, goal: plan?.goal, named: plan?.named, can: [plan?.goal || d.title], steps: [], ...extra, ...(d.style && { style: d.style }) };
      if (d.tongue) lesson.tongue = d.tongue;
      making.set(lesson, { count: d.count });
      store.mine.unshift(lesson); store.mine.splice(30).forEach(o => delete store.progress[o.id]);
    }
    if (name === 'step' && lesson) {
      lesson.steps[d.i] = d.step; save();
      if (d.step.tool && window.Practice) toolOf(d.step, lesson);  // checked while the learner reads
      if (!d.i && here.isConnected) teach(lesson, 0);
      making.get(lesson)?.wake?.();
    }
    if (name === 'done' && lesson) { lesson.can = d.can; if (d.rules) { lesson.rules = d.rules; if (onScreen === lesson && $('#rules')) $('#rules').innerHTML = rulesOf(lesson, prog(lesson.id).step); } if (d.tongue) lesson.tongue = d.tongue; finished(); }
    if (name === 'fix' && lesson?.steps[d.i]) {
      if (d.step.tool && window.Practice) toolOf(d.step, lesson);
      lesson.steps[d.i] = d.step;
      // A step the learner has not seen yet is just right from the start. For one they saw, Alien says what was wrong.
      const seen = prog(lesson.id).step >= d.i || prog(lesson.id).done;
      if (seen) { (lesson.fixed ??= []).push({ i: d.i, why: d.why }); if ($('#extra') && onScreen === lesson) extras(lesson, prog(lesson.id).step, false); }
      save();
    }
  };
  const finished = () => { const m = making.get(lesson); making.delete(lesson); if (m?.count > lesson.steps.length) lesson.short = m.count; if (onScreen === lesson && !bar.hidden) setBar(lesson.steps.length, prog(lesson.id).step); save(); m?.wake?.(); };
  try {
    await lessonLive({ ...body, learner: aboutMe() }, on, stop.signal);
    if (stop.signal.aborted) return;
    if (!lesson?.steps.length) throw new Error('That lesson came out weird. Try again, or say the topic another way.');
    if (making.has(lesson)) finished();
  } catch (e) {
    if (stop.signal.aborted) return;
    if (lesson?.steps.length) return finished();   // the steps that came are still good
    if (!here.isConnected) return;
    hush(); if (back) return back(e);
    show(`${talk(e.message)}<section class="tongue"><button class="btn go" id="again">Try again</button><button class="btn" id="h">Home</button></section>`, true);
    $('#again').onclick = () => cook(body); $('#h').onclick = home;
  } finally { clearInterval(tick); }
}

// ---------- teaching ----------
const WAYS = [['say', 'Play first'], ['tiny', 'Tiny steps'], ['nickname', 'Nickname'], ['story', 'Story'], ['draw', 'Draw it']];
const SWITCH = ['That way bounced. New plan!', 'Different angle. Here we go!', 'My brain has more doors. Next one!', 'Okay okay okay. Try THIS!'];
const YES = ['YES! That is IT!', 'BOOM! You got it!', 'Look at that brain GO!', 'Oh, that was CLEAN!', 'YES! I felt that one in my antennae!'];
// detour: a step the AI made for one mix-up. After it, the learner goes back to the question they missed.
// The AI guesses positions wrong when it has to work them out, so it gets the whole table.
const cubeFacts = s => s.cube || s.helper ? `Learner's cube, yellow always up and white down. Green facing you: red left, orange right, blue behind. Orange facing you: green left, blue right, red behind. Blue facing you: orange left, red right, green behind. Red facing you: blue left, green right, orange behind. Every colour position you mention must match this table. Demo moves in this step: ${s.cube?.alg || 'none'}. In the picture, grey squares do not matter yet.` : '';
// instead: a new step could not be made, so say why and show another ready-made way.
function teach(lesson, i, detour, instead) {
  if (!detour && !lesson.steps[i]) return soon(lesson, i);
  if (lesson.style) return teachStyled(lesson, i, detour);
  // Only the ways this step has. "Draw it" is there when a drawing helps, and a lesson never starts with it.
  const s = detour || lesson.steps[i], p = prog(lesson.id), seen = new Set(), ways = Learner.order(store.me).filter(w => s[w]), start = detour ? 'say' : ways.find(w => w !== 'draw'); let way = start, picked = false;
  p.step = i; onScreen = lesson; save(); setBar(stepsOf(lesson), i); app.onclick = null; tongue = lesson.tongue;
  const scr = s.scramble ? scramble() : '';
  const isCube = !!s.cube, extra = cubeFacts(s);
  // A step that names its cube moves shows the app's exact cube from a solved cube, also in Draw it. Kept apart from s.cube: no helpers, no course facts.
  const demo = s.cube || (s.moves && { alg: s.moves, fromSolved: true });
  show(`<div id="talk"></div>
    <section class="stage${isCube && !s.helper ? ' cubed' : ''}"><div class="left">
      <div class="todo"><h3>${esc(s.title)}: your turn</h3><p>${esc(s.do)}</p>${scr ? `<p class="scr">${esc(scr)}</p>` : ''}</div>
      <div id="extra"></div>
      ${s.pick ? `<div id="pick"><h3>${esc(s.pick.q)}</h3><div class="row" style="margin:12px 0">${s.pick.options.map((o, k) => `<button class="chip" data-p="${k}">${esc(o.label)}</button>`).join('')}</div><p id="ptext"></p></div>` : ''}
      <form class="askbox small" id="ask"><input name="q" aria-label="Ask Alien a question" placeholder="Ask Alien anything" autocomplete="off" maxlength="1500"><button class="btn">Ask</button></form><p class="err" id="askerr" role="alert"></p>
      <div class="row"><button class="chip" id="cam">Show Alien with the camera</button><button class="chip" id="live">Do it live</button><button class="chip" id="pep">I need a pep talk</button></div>
      <div class="tv" id="tv" hidden></div>
    </div><div class="see"><div id="art" hidden>${s.art ? Art.svg(s.art, s.draw) : ''}</div><div id="demo"></div></div></section>
    <section class="tongue"><button class="btn go big" id="did">I did it!</button><button class="btn big" id="stuck">I’m stuck, switch it up</button></section>`, false,
    `<nav class="teeth" aria-label="Ways to teach this">${[...WAYS.filter(([k]) => s[k]), ['teach', 'I teach Alien'], ['quiz', 'Quiz battle']].map(([k, n]) => `<button class="tooth" data-w="${k}">${n}</button>`).join('')}</nav>`);
  const see = $('#demo'), art = $('#art'), here = $('#talk');
  const goal = s.scramble ? 'The goal: this is what you are building. The scramble is for your real cube.' : '';
  if (s.helper) { see.classList.add('kit'); helper(s.helper, see); }
  else if (demo) cube(see, demo, goal);
  else if (s.tool) practise();
  else pictureOf(see);
  // The drawing of this step, and then the next one, so it is ready in time. A step no drawing helps with has none.
  function pictureOf(box) {
    if (!s.draw) { if (!see.firstChild) $('.stage').classList.add('alone'); return; }
    showDrawing(box, lesson, s);
    const after = !detour && lesson.steps[i + 1];
    if (hasKey && after?.draw && !after.tool) drawStep(lesson, s).catch(() => {}).then(() => { if (box.isConnected) drawStep(lesson, after).catch(() => {}); });
  }
  // The practice tool of the step: tested code of our own, with the data the AI filled in. One that does not hold up is left out.
  async function practise() {
    see.innerHTML = '<p class="loading">Setting up your practice tool...</p>';
    const ready = await toolOf(s, detour ? null : lesson); if (!see.isConnected) return;
    if (ready?.now) return teach(lesson, i);   // the step was repaired while they waited: its words changed too
    see.innerHTML = ''; if (!ready) return pictureOf(see);
    see.classList.add('tool'); $('.stage').classList.add('practice');
    const box = see.appendChild(document.createElement('div')), note = see.appendChild(document.createElement('p')); note.className = 'note'; note.setAttribute('role', 'status');
    stopTool(); tool = Practice.mount(box, ready, {
      say: text => say(text), speak: sayForeign, play: (notes, o = {}) => { if (store.sound) Sound.play({ notes, ...o }); }, devices: window.Devices,
      look: (images, question) => hasKey ? api('look', { lesson: lesson.title, step: { ...s, pic: undefined, tool: undefined }, extra: question, images }) : Promise.reject(new Error('I need an AI key to look at that. Paste one in Settings.')),
      done: words => { note.textContent = `${words || 'You did it!'} Press “I did it!” when you are ready.`; face('party'); $('#did')?.classList.add('ready'); },
    });
  }
  extras(lesson, i, detour);
  const say = (line, sub, aloud = line) => { face(); here.innerHTML = talk(line, sub); return speak(aloud); };
  const mark = w => { app.querySelectorAll('[data-w]').forEach(b => b.setAttribute('aria-pressed', b.dataset.w === w)); tabRow(); };
  const go = (w, intro = '') => {
    way = w; seen.add(w);
    // A course step has its own picture. It takes the turning cube's place, but never the maps you tap.
    const inTool = see.classList.contains('tool'), pic = w === 'draw' && (!!s.art || inTool);
    if (pic && inTool && !art.firstChild) pictureOf(art);
    art.hidden = !pic; see.hidden = pic && !s.helper && !picked && !s.moves;
    mark(w); $('.stage').classList.toggle('drawn', w === 'draw' && !s.helper);
    if (pic && inTool) hush();
    if (w === 'draw') {
      face(); here.innerHTML = talk(s.title); speak(pickOne(['Okay, look at this one!', 'Pictures! My favourite food!']));
    } else say(s[w], intro, (intro ? intro + ' ' : '') + s[w]);
  };
  // Gives true when Alien answered. On a failure the old words come back (with anything typed in them) and failed() gets the reason.
  const askAI = async (path, body, wait, failed) => {
    if (!hasKey) return settings(() => teach(lesson, i));
    const before = $('.bubble', here)?.held || [...here.childNodes];
    $('#askerr').textContent = '';
    say(wait); face('thinking'); const at = $('.bubble', here), mine = () => at.isConnected; at.held = before;
    try { const d = await api(path, { lesson: lesson.title, step: s, extra, ...body }); if (mine()) { say(d.say, d.see ? `What I can see: ${d.see}` : ''); if (d.verdict === 'yes') face('party'); return true; } }
    catch (e) {
      if (mine()) { hush(); face(); here.replaceChildren(...before); }
      if (here.isConnected) failed(e.message);
    }
  };
  const beside = why => { const e = $('#askerr'); e.textContent = why; e.scrollIntoView({ block: 'nearest' }); };
  app.onclick = e => {
    const w = e.target.closest('[data-w]')?.dataset.w, k = e.target.closest('[data-p]');
    if (w === 'quiz') check(lesson, i, way, detour); else if (w === 'teach') teachAlien(); else if (w) go(w);
    if (k) {
      const o = s.pick.options[k.dataset.p]; $('#pick').querySelectorAll('[data-p]').forEach(b => b.setAttribute('aria-pressed', b === k));
      $('#ptext').textContent = o.text; if (o.cube) { picked = true; art.hidden = way !== 'draw' || !s.art; see.hidden = false; cube(see, o.cube, 'One example. Hold yours like this, then do the moves.'); }
    }
  };
  $('#did').onclick = () => check(lesson, i, way, detour);
  $('#stuck').onclick = () => {
    const next = ways.find(w => !seen.has(w));
    if (next) go(next, pickOne(SWITCH));
    else { seen.clear(); seen.add(way); say('We tried every door! Tell me which part is weird. Type it below, or show me on camera. I am not going anywhere!'); $('#ask input').focus(); }
  };
  $('#live').onclick = () => { hush(); Coach.doLive(`${lesson.title}: ${s.title}. ${s.do}`); };
  $('#pep').onclick = () => { hush(); const tv = $('#tv'); tv.hidden = false; clip(tv, pickOne(CLIPS.pep)); };
  $('#cam').onclick = async () => { hush(); const images = await Media.camera(dialog, 'Show me! ' + s.title); if (images && here.isConnected) askAI('look', { images }, 'Ooh, let me look. Zooming in with both eyes!', beside); };
  // The question stays in the box until it is answered.
  $('#ask').onsubmit = async e => { e.preventDefault(); const box = e.target.q, q = box.value.trim(); if (q && await askAI('ask', { question: q }, 'Good question! Thinking!', beside) && box.value.trim() === q) box.value = ''; };
  function teachAlien() {
    const line = 'Swap! You are the coach now. Explain this step to me like I just landed on Earth.';
    mark('teach'); say(line); $('.bubble', here).insertAdjacentHTML('beforeend', '<form class="kit"><textarea class="field" name="t" maxlength="3000" aria-label="Your explanation"></textarea><button class="btn go">Teach Alien</button><p class="err" role="alert"></p></form>');
    const f = $('form', here); f.t.focus(); f.onsubmit = e => { e.preventDefault(); const text = f.t.value.trim(); $('.err', f).textContent = ''; if (text) askAI('teach', { text }, 'Ooh, coach! Let me think about that!', why => { $('.err', f).textContent = why; }); };
  }
  if (instead) {
    seen.add(instead.way);   // Draw it shows no words, so the reason would be lost there
    go(ways.find(w => w !== instead.way && w !== 'draw') || 'say', instead.why); $('.sub', here).classList.add('err');
  } else go(start, detour ? 'New angle, made for that exact mix-up!' : '');
  warm(s.check.q);
}
// A line in the voice of someone who speaks that language. The browser's own voice is the backup.
async function sayForeign(text, lang) {
  hush(); const me = turn;
  try {
    const blob = await api('say', { text, lang }); if (me !== turn) return;
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob);
    await new Promise((ok, no) => { audio.onended = ok; audio.onpause = ok; audio.onerror = no; audio.play().catch(no); });
  } catch {
    if (me !== turn || !window.speechSynthesis) return;
    await new Promise(ok => { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = .9; u.onend = u.onerror = ok; speechSynthesis.speak(u); setTimeout(ok, 15000); });
  }
}
const toolsReady = new WeakMap();
// The tool of a step, tested by really running it. When it fails, the AI hears exactly why and repairs the step, once.
const toolOf = (s, lesson) => {
  if (!toolsReady.has(s)) toolsReady.set(s, (async () => {
    let why = ''; const tool = await Practice.ready(s.tool, w => { why = w; });
    if (tool || !why || !lesson || !hasKey || s.mended) return tool;
    try {
      const { step } = await api('mend', { step: { ...s, pic: undefined }, why, lesson: lesson.title, plan: { kind: lesson.kind, level: lesson.level, goal: lesson.goal || lesson.title, named: lesson.named, style: lesson.style } });
      if (s.fold) step.fold = s.fold;
      step.mended = true; const i = lesson.steps.indexOf(s); if (i < 0) return null;
      const good = await toolOf(step, lesson); if (!good) return null;
      lesson.steps[i] = step; save(); return { now: step };
    } catch (e) { console.info('the step was not repaired:', String(e?.message || e).slice(0, 200)); return null; }
  })());
  return toolsReady.get(s);
};

// ---------- a lesson that is still being written ----------
let onScreen = null;        // the lesson the learner is in
const making = new Map();   // lesson -> { wake } while more steps are on their way
const stepsOf = lesson => Math.max(lesson.steps.length, making.has(lesson) ? making.get(lesson).count || Styles.ALL[lesson.style]?.steps || 4 : lesson.short || 0);
// The learner was faster than the AI.
function soon(lesson, i) {
  if (!making.has(lesson)) return lesson.short && lesson.steps.length ? cutShort(lesson, i) : lesson.steps.length ? win(lesson) : home();
  const line = 'Whoa, you are FAST! I am still writing the next step.';
  setBar(stepsOf(lesson), i); show(`${talk(line)}<div class="load" role="progressbar" aria-label="Writing the next step"><i></i></div>`, true); face('thinking'); speak(line);
  const here = $('.load'); making.get(lesson).wake = () => { if (here.isConnected) teach(lesson, i); };
}
// The AI stopped in the middle, so this is not the end of the lesson and nobody gets a party.
function cutShort(lesson, i) {
  const line = 'My AI stopped before the next step.', n = lesson.steps.length; prog(lesson.id).step = i; save(); setBar(stepsOf(lesson), i);
  show(`${talk(line, `You did ${n} of ${lesson.short} steps, and they are saved. The rest did not come.`)}<section class="tongue">${lesson.asked ? '<button class="btn go big" id="again">Make the lesson again</button>' : ''}<button class="btn" id="one">Go through my ${n === 1 ? 'step' : `${n} steps`} again</button><button class="btn" id="h">Home</button></section>`, true);
  face('thinking'); app.onclick = null; speak(line);
  if (lesson.asked) $('#again').onclick = () => cook(lesson.asked); $('#one').onclick = () => teach(lesson, 0); $('#h').onclick = home;
}
// What belongs beside the first words of a step: a repaired step, the tutorial behind the lesson, or a trick Alien does not know.
function extras(lesson, i, detour) {
  const box = $('#extra'); if (!box) return; box.innerHTML = '';
  for (const f of lesson.fixed || []) {
    if (f.i > i) continue;
    const note = document.createElement('section'); note.className = 'panel';
    note.innerHTML = `<p><b>I checked step ${f.i + 1} again and fixed a mistake of mine.</b> ${esc(f.why)}</p><button class="chip">${f.i === i ? 'Show the fixed step' : `Look at step ${f.i + 1} again`}</button>`;
    $('button', note).onclick = e => { e.stopPropagation(); lesson.fixed = lesson.fixed.filter(x => x !== f); save(); teach(lesson, f.i); $('#extra')?.insertAdjacentHTML('afterbegin', `<p class="note">This is the fixed step. ${esc(f.why)}</p>`); };
    box.append(note);
  }
  if (detour || i) return;
  if (lesson.video) box.insertAdjacentHTML('beforeend', `<p class="note">${lesson.video.used ? 'I built this lesson on a real tutorial' : 'A real tutorial to watch'}: <a href="https://www.youtube.com/watch?v=${encodeURIComponent(lesson.video.id)}" target="_blank" rel="noopener">${esc(lesson.video.title)}</a> by ${esc(lesson.video.channel)}.</p>`);
  if (lesson.unknown) {
    box.insertAdjacentHTML('beforeend', `<form class="panel kit" id="how"><p><b>I could not find “${esc(lesson.unknown)}” anywhere, so I will not make it up.</b> How does yours go? Then every step fits it. Until then we train ${lesson.instead ? `“${esc(lesson.instead)}”, from a real tutorial` : 'another trick that is as hard'}.</p>
      <textarea class="field" name="how" maxlength="1500" aria-label="How your ${esc(lesson.unknown)} goes" placeholder="First I ... then I ... and it ends with ..."></textarea><button class="btn">Make the lesson fit my trick</button></form>`);
    $('#how').onsubmit = e => { e.preventDefault(); const how = e.target.how.value.trim(); if (!how) return e.target.how.focus(); cook({ ...lesson.asked, how }, why => { teach(lesson, i); $('#how textarea').value = how; $('#askerr').textContent = why.message; }); };
  }
}

async function mixUp(lesson, i, s, picked, way) {
  if (lesson.style && !hasKey) return teach(lesson, i);   // a ready lesson has nothing newer than the step itself
  const back = () => { teach(lesson, i); if (!lesson.style) $('#stuck').click(); }, sorry = why => { teach(lesson, i, undefined, { way, why }); if (lesson.style) $('#askerr').textContent = why; };
  if (!hasKey) return sorry('I need an AI key to build a new step. Paste one in Settings.');
  const line = 'I see what happened there! Building you a new angle!';
  show(`${talk(line)}<div class="load" role="progressbar" aria-label="Making a new step"><i></i></div><div class="row mid"><button class="btn line" id="no">Show me the old one again</button></div>`, true); face('thinking');
  const here = $('.load'); $('#no').onclick = back; app.onclick = null; speak(line);
  try {
    const d = await api('fix', { lesson: lesson.title, step: { ...s, say: s.say || s.lines?.join(' '), kind: lesson.kind, style: lesson.style, pic: undefined }, extra: cubeFacts(s), picked, right: s.check.options[s.check.answer], learner: aboutMe() });
    if (here.isConnected) teach(lesson, i, { ...d, cube: s.cube, fold: s.fold, ...(s.art && { art: s.art, draw: s.draw }) });
  } catch (e) { if (here.isConnected) sorry(e.message); }
}

// One question. Calls right() after a correct answer. missed() runs once on the first wrong one.
// aloud: also read the choices, for a lesson that is only heard.
function question(c, { missed, right, after, retry, lead, aloud }) {
  let wrong = false;
  show(`${talk(c.q, lead)}<section class="answers${c.options.every(o => o.length <= 14) ? ' short' : ''}">${c.options.map((o, k) => `<button class="btn" data-o="${k}">${esc(o)}</button>`).join('')}</section><div id="fb" hidden></div>`, true);
  speak(aloud ? `${c.q} ${c.options.map((o, k) => `${'ABCD'[k] || k + 1}: ${o.replace(/[.!?]$/, '')}.`).join(' ')}` : c.q); const tell = html => { const f = $('#fb'); f.hidden = false; f.className = 'tongue'; f.innerHTML = html; };
  app.onclick = e => {
    const b = e.target.closest('[data-o]'); if (!b || b.disabled) return;
    if (+b.dataset.o === c.answer) {
      app.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; }); b.classList.add('yes');
      const y = wrong ? 'THERE it is! You came back and got it!' : pickOne(YES);
      const more = right(wrong); tell(`<p><b>${esc(y)}</b> ${esc(c.why)}</p><button class="btn go big" id="n">${after}</button>${more ? `<button class="btn" id="fast">${more[0]}</button>` : ''}`);
      if (more) $('#fast').onclick = e2 => { e2.stopPropagation(); more[1](); };
      $('#n').onclick = e2 => { e2.stopPropagation(); next(); }; $('#n').focus(); speak(`${y} ${c.why}`); face('party');
    } else {
      b.disabled = true; b.classList.add('no'); const picked = c.options[b.dataset.o]; if (!wrong) { wrong = true; missed(picked); }
      const o = `Ooh, not that one! ${c.nope?.[b.dataset.o] || 'Being wrong is how the brain gets muscles.'}`;
      tell(`<p>${esc(o)} Pick again${retry ? ', or let me teach it another way' : ''}.</p>${retry ? '<button class="btn" id="r">Teach me again</button>' : ''}`);
      if (retry) $('#r').onclick = e2 => { e2.stopPropagation(); retry(picked); };
      speak(o);
    }
  };
  let next = () => {}; return f => { next = f; };
}
let streak = 0;   // right on the first try, in a row
function check(lesson, i, way = 'say', detour) {
  const p = prog(lesson.id), last = i + 1 >= stepsOf(lesson), s = detour || lesson.steps[i], c = s.check; setBar(stepsOf(lesson), i); tongue = lesson.tongue;
  question(c, {
    missed: picked => {
      streak = 0; if (Learner.first(p, c.q) && !lesson.style) Learner.record(store.me, way, false); Learner.miss(store.me, { lesson: lesson.title, q: c.q, picked, right: c.options[c.answer] });
      if (!p.missed.includes(i)) p.missed.push(i); save();
    },
    right: wrong => {
      if (Learner.first(p, c.q) && !wrong) { streak++; if (!lesson.style) Learner.record(store.me, way, true); }
      if (!detour) p.step = last ? i : i + 1;
      save();
      // Three in a row: offer to prove the next step without the talking.
      if (!detour && streak >= 3 && i + 2 < lesson.steps.length && lesson.steps[i + 1].check) return ['Too easy? Go straight to the next question', () => check(lesson, i + 1, way)];
    },
    after: detour ? 'Back to the one that got me' : last ? 'Finish!' : 'Next step',
    retry: picked => mixUp(lesson, i, s, picked, way),
    lead: 'One quick question before you move on.', aloud: lesson.style === 'audio',
  })(() => detour ? check(lesson, i, way) : last ? win(lesson) : teach(lesson, i + 1));
}
function rematch() {
  const todo = lessonsAll().flatMap(l => dueIn(l).map(i => ({ l, i }))); let n = 0;
  (function one() {
    if (n >= todo.length) return home();
    const { l, i } = todo[n], p = prog(l.id); setBar(todo.length, n); tongue = l.tongue;
    question(l.steps[i].check, { missed: () => { Learner.rematch(p, i, false, Date.now()); save(); }, right: wrong => { if (!wrong) { Learner.rematch(p, i, true, Date.now()); save(); } }, after: n + 1 < todo.length ? 'Next one' : 'Done!' })(() => { n++; one(); });
  })();
}
async function win(lesson) {
  const p = prog(lesson.id); p.done = true; p.step = 0; p.seen = []; save(); setBar(0); tongue = lesson.tongue;
  const at = Roux.lessons.indexOf(lesson), next = at >= 0 ? Roux.lessons[at + 1] : null, line = 'YOU DID THAT!', clips = !lesson.style;   // a lesson in a style ends with only what it needs
  // The app can not see the real cube, so it asks instead of claiming.
  show(`${talk(line, `${lesson.title}: lesson finished.`, true)}${clips ? '<section class="tv" id="tv"></section>' : ''}
    <section><h2>${at >= 0 ? 'Can your real cube do this now?' : 'What you can do now'}</h2><ul class="can">${lesson.can.map(c => `<li>${esc(c)}</li>`).join('')}</ul></section>${lesson.rules?.length ? rulesOf(lesson, lesson.steps.length - 1) : ''}
    ${lesson.style && otherStyles(lesson).length ? `<section><h3 class="mid-text">Want it another way?</h3>${styleSwitch(lesson)}</section>` : ''}
    <section class="tongue">${dueIn(lesson).length ? '<button class="btn" id="re">Rematch what got you</button>' : ''}${next ? `<button class="btn go big" id="nx">Next: ${esc(next.title)}</button>` : ''}<button class="btn" id="h">Learn something else</button></section>`, true);
  face('party'); app.onclick = null;
  if (dueIn(lesson).length) $('#re').onclick = rematch;
  if (next) $('#nx').onclick = () => teach(next, prog(next.id).step); $('#h').onclick = home;
  if ($('#switch')) $('#switch').onclick = e => { const id = e.target.closest('[data-to]')?.dataset.to; if (id) switchTo(lesson, id); };
  if (!clips) return speak('You did that! That was all you! I am so proud I could explode!');
  const tv = $('#tv'); tv.innerHTML = `<h3>A victory clip from Witty Alien’s channel</h3><div class="screen">${LOADING}</div>`;
  loadYT().catch(() => tv.remove());   // known to fail: take the whole block away, do not wait for Alien to finish
  await speak('You did that! That was all you! I am so proud I could explode!');
  if (tv.isConnected) clip(tv, pickOne(CLIPS.win), true);
}

// ---------- settings ----------
// Where the learner's words and pictures go, for each choice.
const GOES = {
  hackclub: 'They go to Hack Club’s AI.', openai: 'They go to OpenAI.', openrouter: 'They go to OpenRouter, and on to the company that runs the model.',
  ollama: 'They stay on this computer when the model runs here. With an Ollama “cloud” model they go to Ollama.', lmstudio: 'They stay on this computer.',
  deepai: 'They go to DeepAI, through the DeepAI Code program on this computer.',
};
const WHERE = { pc: 'They stay on this computer.', home: 'They stay on your home network.' };
function goes(preset, saved, base) {
  let host = ''; try { host = new URL(base.includes('://') ? base : 'https://' + base).host; } catch { /* still typing */ }
  const here = /^(localhost|127(\.\d+){3}|\[::1\])(:\d+)?$/.test(host) && WHERE.pc;
  return 'Your words, files, camera pictures and the notes about what works for you go to the AI you pick. '
    + (GOES[preset] || here || WHERE[saved?.base === base.trim() ? saved.where : ''] || (host ? `They go to whatever answers at ${host}.` : ''));
}
function settings(then, more) {
  hush();
  dialog.onclick = null;
  const easy = !hasKey && !more && !window.Pages;   // a child with a Hack Club key sees one box and nothing else
  dialog.innerHTML = `<h2>${hasKey || more ? 'Settings' : 'I need a brain!'}</h2>${easy ? `<p>Paste your Hack Club AI key. A key is like a password that lets me use the AI (DeepSeek V4.1 Flash), and you get $3 of AI every day. Without it I can still teach the cube, but I can’t make new lessons or answer questions. Get a key at <a href="https://ai.hackclub.com/dashboard" target="_blank" rel="noopener">ai.hackclub.com</a>.</p>
    <form class="kit"><label>Hack Club AI key<input class="field" type="password" name="key" autocomplete="off" placeholder="Paste it here" required></label>
    <p class="note" id="keynote" role="status">It stays on this computer and only goes to Hack Club. Your questions, files, pictures and the notes about what works for you go to Hack Club’s AI too.</p>
    <div class="row"><button class="btn go">Save key</button><button type="button" class="btn line" data-x>Close</button></div></form><p><button type="button" class="chip" id="otherai">I use a different AI</button></p>`
    : `${window.Pages ? '<p>This is the try-out copy for the web. The ready lessons need no key. New lessons and questions need your own AI key. The full app runs on your computer.</p>' : ''}<section class="kit" id="brain"><p class="note">One moment…</p></section><div class="row"><button type="button" class="btn line" data-x>Close</button></div>`}<hr><section class="kit" id="voice"></section>`;
  dialog.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => dialog.close(); });
  if (easy) {
    $('#otherai').onclick = () => settings(then, true);
    $('form', dialog).onsubmit = async e => {
      e.preventDefault(); const n = $('#keynote'), b = $('.btn.go', dialog); b.disabled = true; n.className = 'note'; n.textContent = 'Trying the key…';
      try { await api('key', { key: e.target.key.value }); hasKey = true; dialog.close(); then?.(); }
      catch (x) { n.className = 'err note'; n.textContent = x.message; b.disabled = false; }
    };
  } else brainPart(then);
  voicePart(); if (!dialog.open) dialog.showModal();
}
// Without this list (an older server) there is still the Hack Club box.
const NO_STATE = { active: 'hackclub', list: [], presets: [{ id: 'hackclub', name: 'Hack Club AI', model: '', where: 'internet', keys: 'https://ai.hackclub.com/dashboard' }] };
async function brainPart(then, state, said = '') {
  const box = $('#brain');
  if (!state) state = await (window.Pages ? Pages.state() : fetch('/api/provider').then(r => r.ok ? r.json() : Promise.reject()).catch(() => NO_STATE));
  if (!box.isConnected) return;
  const preset = id => state.presets.find(p => p.id === id), active = state.list.find(x => x.id === state.active);
  box.innerHTML = `<h3>Alien’s brain</h3>
    ${state.list.length ? `<ul class="brains">${state.list.map(x => `<li><p><b>${esc(x.name)}</b><span>${esc(x.model)}${x.id === state.active ? ' · <em>in use</em>' : ''}</span></p>
      ${x.id === state.active ? '' : `<button type="button" class="chip" data-use="${esc(x.id)}">Use</button>`}<button type="button" class="chip" data-edit="${esc(x.id)}">Change</button><button type="button" class="chip" data-rm="${esc(x.id)}">Remove</button></li>`).join('')}</ul>` : '<p>No AI is set up yet. Without one I can still teach the cube, but I can’t make new lessons or answer questions.</p>'}
    <form class="kit" id="aiform" novalidate>
      <label>AI service<select class="field" name="preset">${state.presets.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><p class="panel warn" id="nope" hidden></p><div class="kit" id="fields">
      <label data-f="base">Address<input class="field" name="base" autocomplete="off" spellcheck="false" placeholder="http://localhost:11434/v1"></label>
      <label data-f="key">Key<input class="field" type="password" name="key" autocomplete="off"></label><p class="note" id="getkey"></p>
      <label>Model<input class="field" name="model" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Name of the model"></label>
      <div class="row"><button type="button" class="chip" id="list">Show models</button><select class="field pickmodel" aria-label="Models this AI offers" hidden></select></div>
      <label>Model that looks at pictures<input class="field" name="vision" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Empty: same model"></label>
      <label>Model that checks the facts<input class="field" name="checker" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Empty: same model"></label>
      ${window.Pages ? '<label class="tick"><input type="checkbox" name="remember"> Remember the key in this browser</label><p class="note">Without it, the key is gone when you close this tab. Do not tick it on a shared computer: other people, and other pages at this web address, could read it.</p>' : ''}
      <p class="note" id="goes"></p>
      <p class="note" id="ainote" role="status">${esc(said)}</p>
      <div class="row"><button class="btn go">Test and save</button></div></div>
    </form>`;
  const f = $('#aiform'), note = $('#ainote'), pickmodel = $('.pickmodel', f); let editing;
  const tell = (text, bad) => { note.className = bad ? 'err' : 'note'; note.textContent = text; };
  const where = () => { $('#goes').textContent = goes(f.preset.value, editing, f.base.value); };
  // The form for one choice: a saved one to change, or a fresh one.
  const fill = (id, saved = state.list.find(x => x.id === id && x.preset !== 'other')) => {
    const p = preset(saved?.preset || id); editing = saved;
    f.preset.value = p.id; $('#nope').hidden = !p.note; $('#nope').textContent = p.note || ''; $('#fields').hidden = !!p.note;  // one that can't work here
    if (f.remember) f.remember.checked = !!saved?.remember;
    f.base.value = saved?.base || ''; f.key.value = '';
    f.model.value = saved?.model || p.model || ''; f.vision.value = saved && saved.vision !== saved.model ? saved.vision : ''; f.checker.value = saved && saved.checker !== saved.model ? saved.checker || '' : '';
    $('[data-f=base]', f).hidden = p.id !== 'other';
    $('[data-f=key]', f).hidden = p.where === 'pc' || p.nokey;
    f.key.placeholder = saved?.hasKey ? 'Saved. Empty keeps it.' : p.id === 'other' ? 'Home AI: leave empty' : 'Paste it here';
    $('#getkey').innerHTML = p.keys ? `Get a key at <a href="${esc(p.keys)}" target="_blank" rel="noopener">${esc(new URL(p.keys).host)}</a>.` : '';
    pickmodel.hidden = true; where();
  };
  const sent = () => ({ id: editing?.id, preset: f.preset.value, base: f.base.value, key: f.key.value, model: f.model.value, vision: f.vision.value, checker: f.checker.value, remember: f.remember?.checked });
  const done = (next, words) => { hasKey = next.ready; if (box.isConnected) { brainPart(then, next, words); voicePart(); } };
  fill(active?.preset || state.presets[0].id, active);
  f.preset.onchange = () => { tell(''); fill(f.preset.value); };
  f.base.oninput = where;
  pickmodel.onchange = () => { if (pickmodel.value) f.model.value = pickmodel.value; };
  $('#list').onclick = async e => {
    const b = e.target; b.disabled = true; pickmodel.hidden = true; tell('Asking for the list…');
    try {
      const { models } = await api('provider/models', sent());
      if (!f.isConnected) return;
      pickmodel.innerHTML = `<option value="">Pick a model (${models.length})</option>` + models.map(m => `<option>${esc(m)}</option>`).join('');
      pickmodel.hidden = !models.length; tell(models.length ? '' : 'The list is empty. Type the model name yourself.');
    } catch (x) { tell(x.message, true); }
    b.disabled = false;
  };
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('.btn.go', f); b.disabled = true; tell('Testing it… a model on your own computer can take a minute.');
    try {
      const next = await api('provider', sent());
      hasKey = next.ready;
      if (then && f.isConnected) { dialog.close(); return then(); }
      done(next, `It works. Alien uses ${next.list.find(x => x.id === next.active).name} now.`);
    } catch (x) { tell(x.message, true); b.disabled = false; note.scrollIntoView({ block: 'nearest' }); }
  };
  box.onclick = async e => {
    const t = e.target.closest('[data-use], [data-edit], [data-rm]'); if (!t) return;
    const { use, edit, rm } = t.dataset;
    if (edit) { tell(''); fill(edit, state.list.find(x => x.id === edit)); return f.scrollIntoView({ block: 'nearest' }); }
    if (rm && !t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Really remove?'; return; }
    try { done(await api(use ? 'provider/use' : 'provider/remove', { id: use || rm }), ''); } catch (x) { tell(x.message, true); }
  };
}
function voicePart(problem = '') {
  const box = $('#voice');
  if (voice.note) return box.innerHTML = `<h3>Alien’s voice</h3><p class="note">${esc(voice.note)}</p>`;
  box.innerHTML = `<h3>Alien’s voice</h3>
    ${voice.mine ? `<div class="row" role="group" aria-label="Pick a voice"><button class="chip" data-v="alien" aria-pressed="${!store.myVoice}">Space Alien (fast)</button><button class="chip" data-v="me" aria-pressed="${store.myVoice}">My voice (slow)</button></div>` : '<p><b>Space Alien.</b> Record yourself and you can pick your own voice too.</p>'}
    <p class="note">${voice.alien ? 'The Space Alien is made on this computer.' : 'The Space Alien voice is not set up on this computer, so you hear a Microsoft voice.'} ${voice.engine ? 'Your own voice takes 4 seconds or more for each new line. Your recording stays on this computer. Only record yourself.' : 'A voice of your own is not set up on this computer.'} If a voice breaks, Microsoft reads out Alien’s words instead.</p>
    <p class="err" role="alert">${esc(problem)}</p>
    ${voice.engine ? `<div class="row"><button class="btn" data-v="rec">${voice.mine ? 'Record it again' : 'Record my voice'}</button>${voice.mine ? '<button class="btn line" data-v="del">Delete my voice</button>' : ''}</div>` : ''}`;
  $('.err', box).hidden = !problem;
  box.onclick = async e => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (v === undefined) return;
    if (v === 'alien' || v === 'me') { store.myVoice = v === 'me'; save(); voicePart(); speak('Greetings, Earthling! Your brain is about to go TURBO!'); }
    if (v === 'rec') {
      const take = await Media.voice(dialog, voice.script, voice.ownWords); settings();
      if (!take) return;
      try { voice = await api('voice', take); store.myVoice = true; save(); voicePart(); speak('That is MY voice! I am a legend! Let’s GO!'); } catch (x) { voicePart(x.message); }
    } else if (v === 'del') {
      try { voice = await api('voice', { delete: true }); store.myVoice = false; save(); voicePart(); } catch (x) { voicePart(x.message); }
    }
  };
}
const soundLabel = () => { $('#sound').textContent = store.sound ? 'Sound on' : 'Sound off'; $('#sound').setAttribute('aria-pressed', store.sound); };
$('#sound').onclick = () => { store.sound = !store.sound; save(); soundLabel(); if (!store.sound) { hush(); window.Sound?.stop(); } };
$('#settings').onclick = () => settings(); $('#style').onclick = styleDialog; $('#home').onclick = home;
soundLabel(); home();
(window.Pages ? Pages.status() : fetch('/api/status').then(r => r.json())).then(d => { hasKey = d.key; voice = d.voice; }).catch(() => {});
