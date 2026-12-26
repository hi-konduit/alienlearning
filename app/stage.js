// The inside of the stage. This page is sandboxed: no network, no storage, no way to the app's page but messages.
// Widget code (from the AI or from a recipe) runs only in a Worker made here, and draws on an OffscreenCanvas.
// The walls are the sandbox and the server's Content-Security-Policy. Taking names away in the worker is a second lock.
(function (root) {
  const W = 960, H = 540;
  // What each helper needs loaded, in order.
  const LIBS = { cube: ['cube.js', 'lse.js'], tables: ['tables.js'], roux: ['cube.js', 'roux.js'], art: ['cube.js', 'roux.js', 'art.js'], music: ['recipes/music.js'], chess: ['tools/chess.js', 'tools/board.js'], space: ['tools/space.js'], paint: ['tools/paint.js'], flow: ['tools/flow.js'], cubescan: ['cube.js', 'lse.js', 'tables.js', 'recipes/cubescan.js'] };
  const libFiles = names => [...new Set((Array.isArray(names) ? names : []).flatMap(n => Object.hasOwn(LIBS, String(n).toLowerCase()) ? LIBS[String(n).toLowerCase()] : []))];

  // Runs inside the worker, before the widget code. It keeps the only way to talk to the frame to itself.
  function boot(cfg) {
    const post = self.postMessage.bind(self), listen = self.addEventListener.bind(self), now = performance.now.bind(performance), every = self.setInterval.bind(self);
    const later = cfg.origin ? performance.timeOrigin - cfg.origin : 0;  // this worker's clock started later than the page's
    if (cfg.libs.length) self.importScripts(...cfg.libs);
    const lib = { Cube: self.Cube, Tables: self.Tables, Roux: self.Roux, Art: self.Art, LSE: self.LSE, music: self.music, chess: self.chess, space: self.space, paint: self.paint, flow: self.flow, CubeScan: self.CubeScan };
    const gone = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'RTCPeerConnection', 'importScripts', 'indexedDB', 'caches', 'cookieStore',
      'BroadcastChannel', 'Worker', 'SharedWorker', 'Notification', 'navigator', 'postMessage', 'close'];
    for (const name of gone) {
      for (let o = self; o; o = Object.getPrototypeOf(o)) { try { delete o[name]; } catch { /* kept: the policy still blocks it */ } }
      if (self[name] !== undefined) { try { Object.defineProperty(self, name, { value: undefined }); } catch { /* the same */ } }
    }
    const text = (v, n) => { try { return String(v).slice(0, n); } catch { return ''; } };
    // Never more than 60 messages a second from the widget, whatever it does.
    let from = 0, sent = 0;
    const send = m => { const t = now(); if (t - from > 1000) { from = t; sent = 0; } if (++sent <= 60) post(m); };
    const errors = new Set();
    const fail = e => { const why = text(e?.message ?? e, 300) || 'something broke'; if (errors.size < 5 && !errors.has(why)) { errors.add(why); send({ type: 'error', text: why }); } };
    const safe = (fn, a, b) => { try { const r = fn?.(a, b); r?.then?.(null, fail); } catch (e) { fail(e); } };
    listen('error', e => { e.preventDefault(); fail(e.error || e.message); });
    listen('unhandledrejection', e => { e.preventDefault(); fail(e.reason); });

    const handlers = new Map(), buttons = new Map(), looks = new Map(), stats = new Map();
    let draw, tap, drag, typed, canvas, small, asked = 0, drew = false, blanks = 0, checked = now();
    // Is there anything to see? The picture is made small and laid on the stage's own dark colour, so black on dark counts as nothing.
    const seen = () => {
      small ??= new OffscreenCanvas(240, 135).getContext('2d', { willReadFrequently: true });
      small.fillStyle = '#0d1a08'; small.fillRect(0, 0, 240, 135); small.drawImage(canvas.canvas, 0, 0, 240, 135);
      const d = small.getImageData(0, 0, 240, 135).data;
      let other = 0;
      for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40 && ++other > 12) return true;
      return false;
    };
    listen('message', e => {
      const m = e.data;
      if (m.ping !== undefined) return post({ type: 'pong', n: m.ping });
      if (m.canvas) { canvas = m.canvas.getContext('2d', {}); return; }
      if (m.ev !== undefined) {
        if (typeof m.data?.t === 'number') m.data.t -= later;  // the same clock as draw's t and performance.now() here
        for (const fn of handlers.get(m.ev) || []) safe(fn, m.data); if (m.ack) post({ type: 'ack', stream: m.ev });
      }
      else if (m.button !== undefined) safe(buttons.get(m.button));
      else if (m.tap) safe(tap, m.tap);
      else if (m.drag) safe(drag, m.drag);
      else if (m.typed !== undefined) safe(typed, m.typed);
      else if (m.look !== undefined) { const p = looks.get(m.look); looks.delete(m.look); if (p) m.error ? p.no(new Error(m.error)) : p.ok(m.data); }
    });
    every(() => {
      if (!canvas) return;
      if (draw) {
        canvas.save(); canvas.setTransform(1, 0, 0, 1, 0, 0); canvas.clearRect(0, 0, cfg.w, cfg.h); canvas.restore();
        canvas.save(); safe(draw, canvas, now()); canvas.restore();
      }
      if (drew || now() - checked < (cfg.dry ? 300 : 1500)) return;
      checked = now();
      if (draw && seen()) { drew = true; send({ type: 'drew' }); } else if (++blanks === 4) send({ type: 'blank' });
    }, 33);
    const flush = () => { for (const [name, s] of stats) if (s.now !== s.sent) { s.sent = s.now; send({ type: 'stat', name, value: s.now }); } };
    every(flush, 100);

    // In the try before a learner sees it, a call that would quietly do nothing is told as a fault, so it gets repaired.
    const wrong = (is, why) => { if (is && cfg.dry) fail(why); };

    const live = Object.freeze({
      w: cfg.w, h: cfg.h, lib: Object.freeze(lib),
      on(stream, fn) {
        wrong(!cfg.streams.includes(stream), `live.on('${text(stream, 30)}') gets nothing: the plan's needs do not ask for that stream`);
        if (cfg.streams.includes(stream) && typeof fn === 'function') handlers.set(stream, [...(handlers.get(stream) || []), fn]);
      },
      draw(fn) { draw = typeof fn === 'function' ? fn : undefined; },
      say(words) { send({ type: 'say', text: text(words, 200) }); },
      step(i, state) {
        wrong(!(Number.isInteger(Number(i)) && i >= 0 && i < cfg.steps), `live.step(${text(i, 20)}) but the plan has ${cfg.steps} steps, counted from 0`);
        wrong(state !== 'now' && state !== 'done', `live.step takes 'now' or 'done', not ${text(state, 20)}`);
        send({ type: 'step', i: Number(i), state: text(state, 8) });
      },
      stat(name, value) { const k = text(name, 30); if (stats.has(k) || stats.size < 4) stats.set(k, { ...stats.get(k), now: text(value, 30) }); },
      button(name, fn) {
        const k = text(name, 30);
        if (typeof fn !== 'function') { if (buttons.delete(k)) send({ type: 'button', name: k, gone: true }); return; }
        const have = buttons.has(k); if (!have && buttons.size >= 4) return wrong(true, `live.button('${k}') is the fifth button: only 4 fit`);
        buttons.set(k, fn); if (!have) send({ type: 'button', name: k });
      },
      tap(fn) { tap = typeof fn === 'function' ? fn : undefined; },
      drag(fn) { drag = typeof fn === 'function' ? fn : undefined; send({ type: 'drag', on: !!drag }); },
      type(label, fn) { typed = typeof fn === 'function' ? fn : undefined; send({ type: 'type', label: typed ? text(label, 60) : null }); },
      play(notes, o) {
        const one = v => typeof v === 'number' ? v : text(v, 8);
        send({ type: 'play', notes: Array.isArray(notes) ? notes.slice(0, 8).map(one) : one(notes), at: o?.at, long: o?.long, kind: o?.kind, loud: o?.loud });
      },
      look(question) {
        return new Promise((ok, no) => { const id = ++asked; looks.set(id, { ok, no }); send({ type: 'look', id, question: text(question, 300) }); });
      },
      finish(summary) { flush(); send({ type: 'finish', summary: text(summary, 500) }); },
    });
    return live;
  }

  // The widget code gets one name, live. It is not in strict mode: the code of an AI is not either.
  const program = (code, cfg) => `const __live = (${boot})(${JSON.stringify(cfg)});\n;(async function (live) {\n${code}\n})(__live);\n`;

  if (typeof module !== 'undefined' && module.exports) return (module.exports = { program, libFiles, LIBS });
  if (!root.parent || root.parent === root) return;

  let worker = null, canvas = null, from = 0, count = 0;
  const up = m => root.parent.postMessage(m, '*');  // the page has a plain origin and this frame has none, so '*'
  const stop = () => { worker?.terminate(); worker = null; canvas?.remove(); canvas = null; };
  function start({ code, libs, streams, steps, dry, origin }) {
    stop();
    const cfg = { w: W, h: H, dry: dry === true, steps: Number(steps) || 0, origin: Number.isFinite(origin) ? origin : 0, streams: (Array.isArray(streams) ? streams : []).map(String), libs: libFiles(libs).map(f => new URL(f, location.href).href) };
    canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; document.body.append(canvas);
    const off = canvas.transferControlToOffscreen();
    const url = URL.createObjectURL(new Blob([program(String(code), cfg)], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    const me = worker;
    me.onerror = e => { e.preventDefault(); if (me === worker) up({ type: 'error', text: String(e.message || 'The code could not start.').slice(0, 300), fatal: true }); };
    me.onmessage = e => {
      if (me !== worker) return;
      const t = performance.now();
      if (t - from > 1000) { from = t; count = 0; }
      if (++count > 300) { stop(); return up({ type: 'flood' }); }
      up(e.data);
    };
    me.postMessage({ canvas: off }, [off]);
  }
  addEventListener('message', e => {
    if (e.source !== root.parent) return;
    const m = e.data; if (!m || typeof m !== 'object') return;
    if (m.type === 'run') { try { start(m); } catch (x) { up({ type: 'error', text: String(x.message).slice(0, 300), fatal: true }); } }
    else if (m.type === 'stop') stop();
    else if (worker) worker.postMessage(m);
  });
  up({ type: 'ready' });
})(this);
