// Lessons in the learner's own style: the question "How do you learn best?", and a step that shows only what that style needs (styles.js).
// Uses the helpers of app.js, which is loaded after this file.
let styleOnce = '';   // a pick for only the next lesson
const styleNow = () => Styles.now(styleOnce, store.style);

const styleCards = now => `<div class="styles">${Styles.ids.map(id => { const s = Styles.ALL[id]; return `<button type="button" class="stylecard" data-style="${id}" aria-pressed="${id === now}"><b>${esc(s.name)}</b><span class="what">${esc(s.what)}</span><span>${esc(s.get)}</span><span class="eg"><i>Example: thermodynamics</i>${esc(s.example)}</span></button>`; }).join('')}</div>`;
// Asked once, before the first lesson. then() goes on with what the learner wanted.
function askStyle(then) {
  if (styleNow()) return then();
  hush(); setBar(0); onScreen = null; tongue = undefined;
  const line = 'How do you learn best?';
  show(`${talk(line, 'Pick one and I teach that way from now on. You can switch before any lesson.', true)}${styleCards('')}<div class="row mid"><button class="btn line" id="h">Back</button></div>`);
  speak(`${line} Pick the one that sounds like you.`); $('#h').onclick = home;
  app.onclick = e => { const id = e.target.closest('[data-style]')?.dataset.style; if (!id) return; store.style = id; styleOnce = ''; save(); app.onclick = null; then(); };
}
const styleLine = () => `${Styles.has(store.style) ? `You learn best: <b>${esc(Styles.ALL[store.style].name)}</b>.` : 'I ask how you learn best before your first lesson.'} <button class="chip" id="mystyle">${store.style ? 'Change it' : 'Pick it now'}</button>`;
// The Style button: the same cards, to change the default.
function styleDialog() {
  hush(); dialog.innerHTML = `<h2>How do you learn best?</h2><p>This is my default for every new lesson. You can still switch before each one.</p>${styleCards(store.style)}<div class="row"><button type="button" class="btn line" data-x>Close</button></div>`;
  dialog.onclick = e => {
    const id = e.target.closest('[data-style]')?.dataset.style; if (!id && !e.target.closest('[data-x]')) return;
    if (id) { store.style = id; styleOnce = ''; save(); document.querySelectorAll('.stylerow').forEach(r => { r.outerHTML = styleRow(); }); if ($('#bestline')) $('#bestline').innerHTML = styleLine(); }
    dialog.onclick = null; dialog.close();
  };
  if (!dialog.open) dialog.showModal();
}
// One tap changes the style of the next lesson only. Nothing to show before the first question was answered.
function styleRow() {
  if (!Styles.has(store.style)) return '<div class="stylerow" hidden></div>';
  const now = styleNow();
  return `<div class="row mid stylerow" role="group" aria-label="How Alien teaches the next lesson"><span class="note">Teach me:</span>${Styles.ids.map(id => `<button type="button" class="chip" data-once="${id}" aria-pressed="${id === now}">${esc(Styles.ALL[id].name)}</button>`).join('')}</div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-once]'); if (!b) return;
  styleOnce = b.dataset.once === store.style ? '' : b.dataset.once; b.parentElement.querySelectorAll('[data-once]').forEach(x => x.setAttribute('aria-pressed', x === b));
});
// The style for a lesson that starts now. A pick for one lesson is used up by it.
function takeStyle() { const s = styleNow(); styleOnce = ''; return s; }
function openReady(id) { askStyle(() => { const l = Ready.lesson(id, takeStyle()), p = prog(l.id); if (p.done) p.step = 0; teach(l, p.step); }); }

// "Not like this": the same lesson in another style. A ready one is there at once, one of the AI's is made again.
const otherStyles = lesson => (lesson.ready || lesson.asked && hasKey ? Styles.ids.filter(id => id !== lesson.style) : []);
const styleSwitch = lesson => `<div class="row mid" id="switch" role="group" aria-label="The same lesson another way">${otherStyles(lesson).map(id => `<button type="button" class="chip" data-to="${id}">${esc(Styles.ALL[id].name)}</button>`).join('')}</div>`;
function switchTo(lesson, id, i = 0) {
  if (lesson.ready) return teach(Ready.lesson(lesson.ready, id), i);
  cook({ ...lesson.asked, style: id }, why => { teach(lesson, i); if (why.message) $('#askerr').textContent = why.message; });
}

const rulesOf = (lesson, i) => {
  const all = lesson.rules || [], last = i + 1 >= stepsOf(lesson); if (!all.length) return '';
  return last ? `<section class="panel rules"><h3>Memorize these ${all.length} rules</h3><ol>${all.map(r => `<li>${esc(r)}</li>`).join('')}</ol></section>` : all[i] ? `<section class="panel rules"><h3>Rule ${i + 1} to remember</h3><p>${esc(all[i])}</p></section>` : '';
};

function teachStyled(lesson, i, detour) {
  const S = Styles.ALL[lesson.style], has = part => S.parts.includes(part), s = detour || lesson.steps[i], p = prog(lesson.id), last = i + 1 >= stepsOf(lesson);
  p.step = i; onScreen = lesson; save(); setBar(stepsOf(lesson), i); app.onclick = null; tongue = lesson.tongue;
  const demo = s.cube || (s.moves && { alg: s.moves, fromSolved: true }), fold = s.fold && Fold.svg(s.fold, `Folding: ${s.title}`), wide = lesson.style !== 'hands';
  show(`<div id="talk"></div><h2 class="mid-text steptitle">${esc(s.title)}</h2>
    <section class="styled ${lesson.style}">${has('lines') ? '<div class="pod" id="pod"></div>' : `<div class="see">${fold || ''}<div id="demo"></div></div>`}
      ${has('do') ? `<div class="left"><div class="todo"><h3>Now for real</h3><p>${esc(s.do)}</p></div><div id="rules">${rulesOf(lesson, i)}</div></div>` : ''}</section>
    <div id="extra"></div><p class="err mid-text" id="askerr" role="alert"></p>
    ${hasKey && lesson.style !== 'memorize' ? '<form class="askbox small" id="ask"><input name="q" aria-label="Ask Alien a question" placeholder="Ask Alien anything" autocomplete="off" maxlength="1500"><button class="btn">Ask</button></form>' : ''}
    <section class="tongue"><button class="btn go big" id="did">${!has('check') && last ? 'Finish!' : S.done}</button>${otherStyles(lesson).length ? '<button class="btn big" id="stuck">Teach it another way</button>' : ''}</section>`, wide);
  const here = $('#talk'), see = $('#demo'), say = (line, sub) => { face(); here.innerHTML = talk(line, sub); return speak(line); };
  extras(lesson, i, detour);
  $('#did').onclick = () => {
    if (has('check')) return check(lesson, i, 'say', detour);
    p.step = last ? i : i + 1; save(); if (last) win(lesson); else teach(lesson, i + 1);
  };
  if ($('#stuck')) $('#stuck').onclick = e => {
    const b = e.currentTarget; if ($('#switch')) return $('#switch button').focus();
    hush(); b.insertAdjacentHTML('beforebegin', styleSwitch(lesson)); b.hidden = true; $('#switch').onclick = x => { const id = x.target.closest('[data-to]')?.dataset.to; if (id) switchTo(lesson, id, lesson.ready ? i : 0); }; $('#switch button').focus();
  };
  if ($('#ask')) $('#ask').onsubmit = async e => {
    e.preventDefault(); const box = e.target.q, q = box.value.trim(); if (!q) return;
    $('#askerr').textContent = ''; say('Good question! Thinking!'); face('thinking'); const at = $('.bubble', here);
    try { const d = await api('ask', { lesson: lesson.title, step: { ...s, say: s.say || s.lines?.join(' ') }, question: q }); if (at.isConnected) { say(d.say); box.value = ''; here.scrollIntoView({ block: 'center' }); } }
    catch (x) { if (at.isConnected) { hush(); face(); here.innerHTML = s.say ? talk(s.say) : ''; } if ($('#askerr') && here.isConnected) $('#askerr').textContent = x.message; }
  };
  if (has('lines')) return podcast($('#pod'), s, say, here);
  if (demo) cube(see, demo); else if (s.tool) practise();
  say(s.say, detour ? 'New angle, made for that exact mix-up!' : '');
  async function practise() {
    see.innerHTML = '<p class="loading">Setting it up...</p>';
    const ready = await toolOf(s, detour ? null : lesson); if (!see.isConnected) return;
    if (ready?.now) return teach(lesson, i);
    see.innerHTML = ''; if (!ready) { see.innerHTML = '<p class="note">This one did not hold up when I tested it, so I left it out. Carry on with the next part.</p>'; return; }
    see.classList.add('tool'); const box = see.appendChild(document.createElement('div')); stopTool();
    tool = Practice.mount(box, ready, {
      say: text => say(text), speak: sayForeign, play: (notes, o = {}) => { if (store.sound) Sound.play({ notes, ...o }); }, devices: window.Devices,
      look: (images, question) => hasKey ? api('look', { lesson: lesson.title, step: { ...s, tool: undefined }, extra: question, images }) : Promise.reject(new Error('I need an AI key to look at that. Paste one in Settings.')),
      done: () => { face('party'); $('#did')?.classList.add('ready'); },
    });
  }
}

// A step that is only heard: line by line, with the words to read along if the learner wants them. Then they say the idea back.
function podcast(box, s, say, here) {
  let at = 0, on = false, run = 0;
  box.innerHTML = `<div class="podbar" role="progressbar" aria-label="How far the story is" aria-valuemin="0" aria-valuemax="${s.lines.length}"><i></i></div>
    <div class="row mid"><button type="button" class="btn" id="again">Start over</button><button type="button" class="btn go big" id="play">Play</button><button type="button" class="btn" id="skip">Next line</button></div><p class="note mid-text" id="podnote" role="status"></p>
    <details class="pt-card"><summary>Read along</summary><ol class="script">${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ol></details>
    <section class="panel talkback" id="back"><h3>Your turn: say it out loud</h3><p class="ask">${esc(s.talk.ask)}</p><div class="row">${window.MediaRecorder && navigator.mediaDevices ? '<button type="button" class="btn" id="rec">Record me</button>' : ''}<button type="button" class="btn" id="said">I said it</button></div><p id="good" role="status" hidden></p></section>`;
  const note = words => { $('#podnote', box).textContent = words; }, mark = () => {
    $('.podbar i', box).style.width = `${100 * at / s.lines.length}%`; $('.podbar', box).setAttribute('aria-valuenow', at); box.querySelectorAll('.script li').forEach((l, k) => l.classList.toggle('on', k === at && on));
    $('#play', box).textContent = on ? 'Pause' : at >= s.lines.length ? 'Play again' : at ? 'Go on' : 'Play'; $('#skip', box).disabled = at >= s.lines.length;
  };
  function pause() { run++; on = false; hush(); mark(); }
  async function play() {
    if (!store.sound) { on = false; note('The sound is off. Press “Sound off” at the top to turn it on, or read along.'); $('details', box).open = true; return mark(); }
    const mine = ++run; on = true; note(''); if (at >= s.lines.length) at = 0;
    for (; at < s.lines.length; at++) {
      mark(); face(); here.innerHTML = talk(s.lines[at]);
      const heard = await speak(s.lines[at]); if (mine !== run || !box.isConnected) return;
      if (heard === undefined) { on = false; return mark(); }   // something else is talking now
      if (!heard) { on = false; note('I can’t play my voice right now. You can read along instead.'); $('details', box).open = true; return mark(); }
    }
    on = false; mark(); face('party'); say(s.talk.ask, 'Say it out loud, in your own words.'); $('#back', box).scrollIntoView({ block: 'nearest' });
  }
  $('#play', box).onclick = () => { if (on) pause(); else play(); };
  $('#again', box).onclick = () => { pause(); at = 0; play(); };
  $('#skip', box).onclick = () => { const was = on; pause(); at = Math.min(s.lines.length, at + 1); mark(); if (was || at < s.lines.length) play(); };
  const good = () => { const g = $('#good', box); g.hidden = false; g.innerHTML = `<b>A good answer:</b> ${esc(s.talk.good)}`; return speak(s.talk.good); };
  $('#said', box).onclick = () => { pause(); good(); };
  // The learner's own voice, played back once and then forgotten. It never leaves the page.
  let rec = null; const b = $('#rec', box);
  if (b) b.onclick = async () => {
    if (rec) return rec.stop(); pause();
    let mic; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return note('I can’t open the microphone. Just say it out loud, then press “I said it”.'); }
    const free = () => mic.getTracks().forEach(t => t.stop()); if (!box.isConnected) return free();
    const bits = []; rec = new MediaRecorder(mic); rec.ondataavailable = e => bits.push(e.data);
    const end = setTimeout(() => rec?.stop(), 20000), gone = setInterval(() => { if (!box.isConnected) rec?.stop(); }, 500);
    rec.onstop = async () => {
      clearTimeout(end); clearInterval(gone); free(); rec = null; b.textContent = 'Record me again'; if (!box.isConnected) return;
      const url = URL.createObjectURL(new Blob(bits)), take = new Audio(url); note('This is you. Then I say my answer.');
      await new Promise(ok => { take.onended = take.onerror = ok; const left = setInterval(() => { if (!box.isConnected) { clearInterval(left); take.pause(); ok(); } }, 300); take.play().catch(ok); });
      URL.revokeObjectURL(url); if (box.isConnected) { note(''); good(); }
    };
    rec.start(); b.textContent = 'Stop'; note('I am listening. Say it!');
  };
  mark(); here.innerHTML = talk(s.lines[0]); play();
}
