// Every camera, microphone and gadget Alien can read. Nothing opens without a click, nothing is ever written to a device.
// Load sense/math.js first, then this file, then sense/panel.js if the page wants the status panel.
// Events: { stream, t, ...data }. See LAB.md for the list.
window.Devices = (() => {
  const S = window.Sense;
  const VISION = ['vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'pose_landmarker_lite.task', 'hand_landmarker.task'];
  const KINDS = {
    camera: { name: 'Camera', label: 'sees you and your things', noun: 'camera', streams: ['camera.pose', 'camera.hands', 'camera.grid', 'camera.motion', 'camera.pixels'], missing: 'No camera is plugged in, or the browser is not allowed to use it.' },
    mic: { name: 'Microphone', label: 'hears notes, claps and how loud you are', noun: 'microphone', streams: ['mic.level', 'mic.pitch', 'mic.onset'], missing: 'No microphone is plugged in, or the browser is not allowed to use it.' },
    midi: { name: 'MIDI keyboard', label: 'knows each key you play and how hard', noun: 'MIDI keyboard', streams: ['midi.note', 'midi.control'], missing: 'Safari can’t read MIDI keyboards.' },
    gamepad: { name: 'Game controller', label: 'reads the buttons and sticks', noun: 'controller', streams: ['gamepad.state'], missing: 'A controller shows up after you press one of its buttons.' },
    serial: { name: 'Arduino or serial', label: 'reads lines from your sensor board', noun: 'serial device', streams: ['serial.line'], missing: 'Only Chrome and Edge on a computer can read serial devices.' },
    hid: { name: 'Other USB control', label: 'reads knobs, pedals and odd buttons', noun: 'USB control', streams: ['hid.report'], missing: 'Only Chrome and Edge on a computer can read these.' },
    ble: { name: 'Bluetooth sensor', label: 'reads a heart rate strap and other sensors', noun: 'Bluetooth device', streams: ['ble.value'], missing: 'Firefox and Safari can’t connect to Bluetooth sensors.' },
    motion: { name: 'Motion sensor', label: 'feels how you tilt and swing the phone', noun: 'motion sensor', streams: ['motion.tilt'], missing: 'Only phones and tablets have one.' },
    keys: { name: 'Computer keyboard', label: 'reads the keys you press', noun: 'keyboard', streams: ['keys.press'], missing: 'Phones and tablets have no keyboard.' },
  };
  const STREAMS = Object.values(KINDS).flatMap(k => k.streams);
  const clean = (s, plain) => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80) || plain;
  const oops = message => Object.assign(new Error(message), { plain: true });

  // ---------- listening ----------
  const subs = new Set(), watchers = new Set();
  const wanted = stream => [...subs].filter(s => s.stream === stream);
  const tell = (s, e) => { try { s.fn(e); } catch (err) { console.error(err); } };
  function emit(stream, data, t = performance.now()) { for (const s of subs) if (s.stream === stream) tell(s, { stream, t, ...data }); }
  function change(kind, type, message = '', more = {}) { for (const fn of watchers) try { fn({ kind, type, message, ...more }); } catch (err) { console.error(err); } }
  function listen(stream, options, fn) {
    if (typeof options === 'function') [fn, options] = [options, {}];
    if (!STREAMS.includes(stream) || typeof fn !== 'function') throw new Error('There is no stream like that.');
    const sub = { stream, options: options || {}, fn };
    subs.add(sub);
    if (stream === 'camera.pose' || stream === 'camera.hands') vision().then(v => { if (!v.ok && subs.has(sub)) change('camera', 'problem', v.why, { stream }); });
    return () => { subs.delete(sub); };
  }
  function on(name, fn) { if (name !== 'change') return () => {}; watchers.add(fn); return () => watchers.delete(fn); }

  // ---------- what this browser can do ----------
  const ua = () => navigator.userAgent;
  const who = () => /iPhone|iPad|iPod/.test(ua()) ? 'A browser on iPhone or iPad' : /Firefox\//.test(ua()) ? 'Firefox' : /Safari\//.test(ua()) && !/Chrom|Edg\//.test(ua()) ? 'Safari' : 'This browser';
  function unsupported(kind) {
    if (kind === 'keys') return '';
    if (!window.isSecureContext) return `Phones and other computers only allow the ${KINDS[kind].noun} on a secure (https) page.`;
    const has = {
      camera: navigator.mediaDevices?.getUserMedia, mic: navigator.mediaDevices?.getUserMedia && window.AudioContext,
      midi: navigator.requestMIDIAccess, gamepad: navigator.getGamepads, serial: navigator.serial, hid: navigator.hid,
      ble: navigator.bluetooth, motion: window.DeviceOrientationEvent || window.DeviceMotionEvent,
    }[kind];
    if (has) return '';
    return {
      midi: `${who()} can’t read MIDI keyboards. Use Chrome, Edge or Firefox.`,
      serial: `${who()} can’t read serial devices like an Arduino. Use Chrome or Edge on a computer.`,
      hid: `${who()} can’t read USB controls like this. Use Chrome or Edge on a computer.`,
      ble: `${who()} can’t connect to Bluetooth sensors. Use Chrome or Edge.`,
    }[kind] || `${who()} can’t use the ${KINDS[kind].noun}. Try a newer Chrome, Edge, Firefox or Safari.`;
  }
  async function permission(name) {
    try { return (await navigator.permissions.query({ name })).state; } catch { return ''; }
  }
  const PERMISSION = { camera: 'camera', mic: 'microphone', midi: 'midi' };
  const blocked = kind => `The browser is blocking the ${KINDS[kind].noun}. Click the icon left of the web address, allow it, then press Connect.`;
  // A browser error becomes one plain sentence that says what to do.
  async function explain(kind, e) {
    if (e?.plain) return e;
    const noun = KINDS[kind].noun, name = e?.name || '';
    let state = 'ask', message = `I could not open the ${noun}. Unplug it, plug it in again and press Connect.`;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      if (kind === 'hid') { state = 'busy'; message = 'Your computer would not let the browser open this. Close other programs that use it, then press Connect.'; }
      else if (/system/i.test(e.message)) { state = 'blocked'; message = `Your computer is blocking the ${noun}. Allow your browser to use it in the privacy settings.`; }
      else if (await permission(PERMISSION[kind]) === 'denied' || kind === 'motion') { state = 'blocked'; message = blocked(kind); }
      else message = `You did not allow the ${noun}. Press Connect and choose Allow.`;
    } else if (name === 'NotFoundError' || name === 'OverconstrainedError') { state = 'none'; message = `I can’t find that ${noun}. Plug it in and press Connect.`; }
    else if (['NotReadableError', 'AbortError', 'NetworkError', 'InvalidStateError'].includes(name)) { state = 'busy'; message = `Another program is using the ${noun}. Close it, then press Connect.`; }
    return Object.assign(oops(message), { state });
  }

  // ---------- connections ----------
  const live = {}, pending = {}, opening = {}, closing = {}, problems = {}, gone = {};
  function connection(kind) {
    const ends = [];
    const c = {
      kind, id: kind, name: KINDS[kind].name, dead: false,
      add(fn) { if (c.dead) fn(); else ends.push(fn); },
      stop(why) {
        if (c.dead) return;
        c.dead = true;
        const waits = ends.splice(0).reverse().map(fn => { try { return Promise.resolve(fn()).catch(() => {}); } catch { return null; } });
        closing[kind] = Promise.all(waits);
        if (live[kind] !== c) return;
        delete live[kind];
        const type = typeof why === 'string' ? why : 'stopped';
        if (type === 'unplugged') gone[kind] = true;
        change(kind, type, type === 'unplugged' ? `The ${KINDS[kind].noun} was unplugged. Plug it back in, then press Connect.` : '', { id: c.id, name: c.name });
      },
    };
    return c;
  }
  function every(c, ms, fn) { const t = setInterval(fn, ms); c.add(() => clearInterval(t)); }
  function hear(c, target, type, fn) { target.addEventListener(type, fn); c.add(() => target.removeEventListener(type, fn)); }

  // Gives { kind, id, name, stop(), video? }, or null when the learner closed the browser's list without picking. Call it from a click.
  function connect(kind, options = {}) {
    if (!KINDS[kind]) return Promise.reject(oops('There is no device like that.'));
    const now = live[kind];
    if (now && (!options.id || options.id === now.id)) return Promise.resolve(now);
    if (pending[kind]) return pending[kind];
    const no = unsupported(kind) || (navigator.userActivation && !navigator.userActivation.hasBeenActive ? 'Press Connect first.' : '');
    if (no) return Promise.reject(oops(no));
    now?.stop();
    const c = connection(kind);
    opening[kind] = c;
    delete problems[kind];
    // The opener starts at once, inside the click: iPhones and device pickers insist on that.
    let opened;
    try { opened = openers[kind](options, c); } catch (e) { opened = Promise.reject(e); }
    return pending[kind] = opened.then(found => {
      if (c.dead || found === null) { c.stop(); return null; }  // stopped while the browser was still asking
      live[kind] = c; delete gone[kind];
      change(kind, 'connected', '', { id: c.id, name: c.name });
      return c;
    }, async e => {
      const dead = c.dead; c.stop();
      if (dead) return null;
      const err = await explain(kind, e);
      problems[kind] = { state: err.state || 'ask', why: err.message };
      change(kind, 'error', err.message);
      throw err;
    }).finally(() => { delete pending[kind]; delete opening[kind]; });
  }
  function stop(kind) { opening[kind]?.stop(); live[kind]?.stop(); }
  function stopAll() { for (const kind of Object.keys(KINDS)) stop(kind); }
  window.addEventListener('pagehide', stopAll);

  // ---------- camera ----------
  async function camera(o, c) {
    const pick = o.id ? { deviceId: { exact: o.id } } : { facingMode: { ideal: o.facing || 'user' } };
    const stream = await navigator.mediaDevices.getUserMedia({ video: { ...pick, width: { ideal: 1280 }, height: { ideal: 720 } } });
    c.add(() => stream.getTracks().forEach(t => t.stop()));
    if (c.dead) return;
    const track = stream.getVideoTracks()[0], set = track.getSettings();
    c.id = set.deviceId || 'camera';
    c.name = clean(track.label, 'Camera');
    // A camera that looks at the learner is shown like a mirror. One on the back of a phone is not.
    c.mirror = typeof o.mirror === 'boolean' ? o.mirror : set.facingMode !== 'environment' && !/\b(back|rear|environment)\b/i.test(track.label);
    const video = c.video = document.createElement('video');
    video.muted = true; video.autoplay = true; video.playsInline = true; video.srcObject = stream;
    if (c.mirror) video.style.transform = 'scaleX(-1)';
    c.add(() => { video.pause(); video.srcObject = null; });
    hear(c, track, 'ended', () => c.stop('unplugged'));
    await video.play().catch(() => {});
    if (!video.videoWidth) await new Promise((ok, no) => {
      const t = setTimeout(() => no(oops('The camera sends no picture. Close other programs that use it, then press Connect.')), 10000);
      video.addEventListener('loadedmetadata', () => { clearTimeout(t); ok(); }, { once: true });
      c.add(() => { clearTimeout(t); ok(); });
    });
    watchPicture(c);
  }
  function watchPicture(c) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true }), video = c.video;
    const last = { motion: 0, grid: 0, pixels: 0 };
    let before = null;
    const due = (stream, now, gap) => wanted(stream).length && now - last[stream.slice(7)] >= gap && (last[stream.slice(7)] = now);
    const read = (w, h) => {
      canvas.width = w; canvas.height = h;
      if (c.mirror) { g.translate(w, 0); g.scale(-1, 1); }
      g.drawImage(video, 0, 0, w, h);
      return g.getImageData(0, 0, w, h).data;
    };
    every(c, 33, () => {
      const now = performance.now(), W = video.videoWidth, H = video.videoHeight;
      if (video.readyState < 2 || !W) return;
      look(c, now);
      if (due('camera.motion', now, 100)) {
        const size = S.fit(W, H, 64, 48), data = read(size.w, size.h);
        if (before?.length === data.length) emit('camera.motion', S.motion(before, data, size.w, size.h), now);
        before = data;
      }
      if (due('camera.pixels', now, 100)) { const size = S.fit(W, H); emit('camera.pixels', { w: size.w, h: size.h, data: read(size.w, size.h) }, now); }
      if (due('camera.grid', now, 200)) {
        const size = S.fit(W, H, 480, 480), data = read(size.w, size.h);
        for (const s of wanted('camera.grid')) {
          const rows = Math.min(12, Math.max(1, Math.round(s.options.rows) || 3)), cols = Math.min(12, Math.max(1, Math.round(s.options.cols) || 3));
          const box = S.gridBox(W, H, s.options.box), cells = S.gridCells(data, size.w, size.h, box, rows, cols);
          s.steady ??= S.steadiness();
          tell(s, { stream: 'camera.grid', t: now, rows, cols, cells, box, steady: s.steady(cells, now) });
        }
      }
    });
    c.add(closeVision);
  }

  // ---------- pose and hands ----------
  let found = null, eyes = null, broken = '', seen = [], took = 0;
  async function vision() {
    if (window.Pages) return { ok: false, why: 'Body and hand tracking only works in the app on your computer. The rest of the camera works here.' };
    found ??= Promise.all(VISION.map(f => fetch('/vision/' + f, { method: 'HEAD' }).then(r => r.ok, () => false))).then(all => {
      if (all.every(Boolean)) return { ok: true, why: '' };
      found = null;  // it may be installed in a moment
      return { ok: false, why: 'The body and hand tracker is not installed on this computer. Run tools/get_vision.py once. The rest of the camera works.' };
    });
    const v = await found;
    return broken ? { ok: false, why: broken } : v;
  }
  function closeVision() { eyes?.worker?.terminate(); eyes?.local?.close(); eyes = null; seen = []; }
  function startEyes(c, plain) {
    const e = eyes = { busy: true, sent: 0, frame: -1, ready: false };
    const failed = why => {
      if (eyes !== e) return;
      console.warn('vision:', why);
      closeVision();
      if (!plain && !e.ready) return startEyes(c, true);  // no worker here: try on the page itself, slower
      broken = 'The body and hand tracker could not start in this browser. The numbers can’t be checked here, so tick the steps yourself. Or try Chrome or Edge with graphics turned on. The rest of the camera works.';
      change('camera', 'problem', broken, { stream: 'camera.pose' });
    };
    e.failed = failed;
    vision().then(v => {
      if (eyes !== e) return;
      if (!v.ok) { setTimeout(() => { if (eyes === e) eyes = null; }, 10000); return; }  // look again in a while
      if (plain) {
        const script = window.Vision ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/sense/vision.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
        script.then(() => window.Vision.load()).then(local => { if (eyes !== e) return local.close(); e.local = local; e.busy = false; }).catch(err => failed(err.message));
      } else {
        e.worker = new Worker('/sense/vision.js');
        e.worker.onmessage = m => { if (eyes !== e) return; if (m.data.error) return failed(m.data.error); e.busy = false; seeing(c, m.data); };
        e.worker.onerror = err => failed(err.message || 'worker failed');
        e.busy = false;
      }
    });
    return e;
  }
  // At most one frame is on its way. The others are skipped, so the page stays smooth.
  function look(c, now) {
    const want = ['pose', 'hands'].filter(task => wanted('camera.' + task).length);
    if (!want.length) return closeVision();
    if (broken) return;
    const e = eyes || startEyes(c), video = c.video;
    if (e.busy || now - e.sent < (e.local ? Math.max(100, took * 2) : 50) || video.currentTime === e.frame) return;
    e.busy = true; e.sent = now; e.frame = video.currentTime;
    if (e.local) {
      const began = performance.now();
      e.local.detect(video, now, want).then(out => { if (eyes === e) { e.busy = false; seeing(c, { ...out, t: now, ms: performance.now() - began }); } }, err => e.failed(err.message));
      return;
    }
    const size = S.fit(video.videoWidth, video.videoHeight, 640, 640);
    createImageBitmap(video, { resizeWidth: size.w, resizeHeight: size.h }).then(bitmap => {
      if (eyes !== e || !e.worker) return bitmap.close();
      e.worker.postMessage({ bitmap, t: now, want }, [bitmap]);
    }, () => { e.busy = false; });
  }
  function seeing(c, { pose, hands, t, ms }) {
    if (c.dead || !eyes) return;
    eyes.ready = true; took = ms;
    seen = [...seen.filter(s => t - s < 3000), t];
    const W = c.video.videoWidth, H = c.video.videoHeight;
    if (pose !== undefined) { const points = S.posePoints(pose, c.mirror); emit('camera.pose', { points, angles: S.poseAngles(points, W, H) }, t); }
    if (hands) emit('camera.hands', { hands: S.hands(hands.marks, hands.handedness, c.mirror, W, H) }, t);
  }
  const stats = () => ({ visionFps: seen.length > 1 ? (seen.length - 1) * 1000 / (seen.at(-1) - seen[0]) : 0, visionMs: took, thread: eyes?.local ? 'page' : 'worker' });

  // Pictures for the vision AI, as the camera took them (not mirrored), so left and right and any writing are true.
  async function snapshot({ max = 960, frames = 1, every: gap = 400 } = {}) {
    const c = live.camera, out = [];
    if (!c) throw oops('Turn the camera on first.');
    const n = Math.min(4, Math.max(1, Math.round(frames) || 1));
    for (let i = 0; i < n && !c.dead; i++) {
      if (i) await new Promise(ok => setTimeout(ok, Math.min(2000, Math.max(100, gap))));
      if (c.dead) break;
      const size = S.fit(c.video.videoWidth, c.video.videoHeight, max, max), canvas = document.createElement('canvas');
      canvas.width = size.w; canvas.height = size.h;
      canvas.getContext('2d').drawImage(c.video, 0, 0, size.w, size.h);
      out.push(canvas.toDataURL('image/jpeg', 0.85));
    }
    return out;
  }

  // ---------- microphone ----------
  async function mic(o, c) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(o.id && { deviceId: { exact: o.id } }), echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    c.add(() => stream.getTracks().forEach(t => t.stop()));
    if (c.dead) return;
    const track = stream.getAudioTracks()[0];
    c.id = track.getSettings().deviceId || 'mic';
    c.name = clean(track.label, 'Microphone');
    const ctx = c.audio = new AudioContext();
    c.add(() => ctx.close());
    ctx.resume().catch(() => {});
    const ear = ctx.createAnalyser();
    ear.fftSize = 4096;
    ctx.createMediaStreamSource(stream).connect(ear);
    hear(c, track, 'ended', () => c.stop('unplugged'));
    const x = new Float32Array(ear.fftSize), onset = S.onsetDetector();
    let loud = 0, tone = 0;
    every(c, 20, () => {
      if (!['mic.level', 'mic.pitch', 'mic.onset'].some(s => wanted(s).length)) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = performance.now();
      ear.getFloatTimeDomainData(x);
      const strength = onset(S.level(x, x.length - 1024).rms, now);
      if (strength !== null) emit('mic.onset', { strength }, now);
      if (now - loud >= 50) { loud = now; emit('mic.level', S.level(x, x.length - 2048), now); }
      if (now - tone >= 100 && wanted('mic.pitch').length) { tone = now; emit('mic.pitch', S.pitch(x, ctx.sampleRate), now); }
    });
  }

  // ---------- MIDI ----------
  let midiAccess = null;
  const midiInputs = () => [...(midiAccess?.inputs.values() || [])].filter(i => i.state !== 'disconnected');
  async function midi(o, c) {
    midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    if (c.dead) return;
    const chosen = () => midiInputs().filter(i => !o.id || i.id === o.id);
    if (!chosen().length) throw Object.assign(oops('I can’t find a MIDI keyboard. Plug it in with its USB cable, switch it on and press Connect.'), { state: 'none' });
    const bound = new Map();
    const bind = () => {
      const inputs = chosen();
      for (const input of inputs) if (!bound.has(input.id)) {
        const parse = S.midiParser();
        input.onmidimessage = m => parse(m.data).forEach(({ stream, ...data }) => emit(stream, data));
        bound.set(input.id, input);
      }
      for (const [id, input] of bound) if (!inputs.some(i => i.id === id)) { input.onmidimessage = null; bound.delete(id); }
      c.id = o.id || 'midi';
      c.name = inputs.length === 1 ? clean(inputs[0].name, 'MIDI keyboard') : `${inputs.length} MIDI keyboards`;
      return inputs.length;
    };
    bind();
    const moved = () => { if (!bind()) c.stop('unplugged'); else change('midi', 'plugged', '', { name: c.name }); };
    midiAccess.addEventListener('statechange', moved);
    c.add(() => {
      midiAccess.removeEventListener('statechange', moved);
      return Promise.all([...bound.values()].map(i => { i.onmidimessage = null; return i.close?.(); }));
    });
  }

  // ---------- game controller ----------
  const pads = () => [...(navigator.getGamepads?.() || [])].filter(Boolean);
  async function gamepad(o, c) {
    const pad = pads().find(p => !o.id || `pad:${p.index}` === o.id);
    if (!pad) throw Object.assign(oops('I can’t see a controller yet. Plug it in, press one of its buttons, then press Connect.'), { state: 'none' });
    c.id = `pad:${pad.index}`; c.name = clean(pad.id, 'Game controller');
    let buttons = [], axes = [];
    every(c, 16, () => {
      const p = pads().find(q => q.index === pad.index);
      if (!p) return c.stop('unplugged');
      const b = p.buttons.map(x => Math.round(x.value * 100) / 100), a = p.axes.map(x => Math.round(x * 100) / 100);
      const differs = (now, was) => now.length !== was.length || now.some((v, i) => Math.abs(v - was[i]) > 0.02);
      if (!differs(b, buttons) && !differs(a, axes)) return;
      const down = v => v > 0.5;
      const pressed = b.flatMap((v, i) => down(v) && !down(buttons[i] || 0) ? [i] : []), released = b.flatMap((v, i) => !down(v) && down(buttons[i] || 0) ? [i] : []);
      buttons = b; axes = a;
      emit('gamepad.state', { index: p.index, buttons: b, axes: a, pressed, released });
    });
  }

  // ---------- serial (Arduino and friends) ----------
  const ids = new WeakMap(); let count = 0;
  const idOf = (kind, port) => { if (!ids.has(port)) ids.set(port, `${kind}:${++count}`); return ids.get(port); };
  const usb = v => v === undefined ? '' : v.toString(16).padStart(4, '0');
  const portName = p => { const i = p.getInfo?.() || {}; return i.usbVendorId === undefined ? 'Serial device' : `Serial device (${usb(i.usbVendorId)}:${usb(i.usbProductId)})`; };
  async function serial(o, c) {
    let port;
    if (o.id) port = (await navigator.serial.getPorts()).find(p => idOf('serial', p) === o.id);
    else try { port = await navigator.serial.requestPort(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
    if (!port) throw Object.assign(new Error(), { name: 'NotFoundError' });
    await closing.serial;
    if (c.dead) return;
    const baud = Number(o.baud || wanted('serial.line').find(s => s.options.baud)?.options.baud) || 9600;
    await port.open({ baudRate: Math.min(4000000, Math.max(300, baud)) });
    c.id = idOf('serial', port); c.name = portName(port); c.port = port;
    let reader = null, done = Promise.resolve();
    c.add(async () => { await reader?.cancel().catch(() => {}); await done; await port.close(); });
    if (c.dead) return;
    hear(c, port, 'disconnect', () => c.stop('unplugged'));
    const split = S.lineSplitter(500);
    done = (async () => {
      let errors = 0;
      while (port.readable && !c.dead && errors < 20) {
        const words = new TextDecoder();
        reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done: end } = await reader.read();
            if (end || c.dead) break;
            for (const text of split(words.decode(value, { stream: true }))) emit('serial.line', { text, numbers: S.numbersIn(text) });
          }
        } catch { errors++; }  // a garbled byte (wrong speed) ends the reader, not the port
        finally { reader.releaseLock(); }
        if (!c.dead) await new Promise(ok => setTimeout(ok, 50));
      }
      if (!c.dead) setTimeout(() => c.stop('unplugged'));
    })();
  }

  // ---------- other USB controls (HID) ----------
  async function hid(o, c) {
    let device;
    if (o.id) device = (await navigator.hid.getDevices()).find(d => idOf('hid', d) === o.id);
    else device = (await navigator.hid.requestDevice({ filters: [] }))[0];
    if (!device) { if (o.id) throw Object.assign(new Error(), { name: 'NotFoundError' }); return null; }
    await closing.hid;
    if (c.dead) return;
    if (!device.opened) await device.open();
    c.add(() => device.close());
    c.id = idOf('hid', device); c.name = clean(device.productName, 'USB control');
    if (c.dead) return;
    hear(c, device, 'inputreport', e => emit('hid.report', { reportId: e.reportId, bytes: [...new Uint8Array(e.data.buffer, e.data.byteOffset, Math.min(256, e.data.byteLength))] }));
    hear(c, navigator.hid, 'disconnect', e => { if (e.device === device) c.stop('unplugged'); });
  }

  // ---------- Bluetooth ----------
  const HEART = '00002a37-0000-1000-8000-00805f9b34fb', BATTERY = '00002a19-0000-1000-8000-00805f9b34fb';
  const service = s => typeof s === 'string' && /^0x[0-9a-f]{4}$/i.test(s) ? Number(s) : typeof s === 'string' ? s.toLowerCase() : s;
  async function ble(o, c) {
    const asked = (o.services || wanted('ble.value').flatMap(s => s.options.services || [])).slice(0, 10).map(service);
    let device;
    try {
      device = await navigator.bluetooth.requestDevice(asked.length ? { filters: asked.map(s => ({ services: [s] })), optionalServices: ['battery_service'] } : { acceptAllDevices: true, optionalServices: ['heart_rate', 'battery_service'] });
    } catch (e) {
      if (e.name === 'NotFoundError' && !/adapter|available/i.test(e.message)) return null;
      if (e.name === 'NotFoundError') throw oops('Bluetooth is off. Turn it on and press Connect.');
      throw e;
    }
    if (c.dead) return;
    c.id = 'ble:' + clean(device.id, '1'); c.name = clean(device.name, 'Bluetooth device');
    hear(c, device, 'gattserverdisconnected', () => c.stop('unplugged'));
    c.add(() => device.gatt.disconnect());
    const gatt = await device.gatt.connect();
    let listening = 0;
    for (const s of await gatt.getPrimaryServices()) for (const ch of await s.getCharacteristics()) {
      if (c.dead) return;
      const read = value => {
        const bytes = [...new Uint8Array(value.buffer, value.byteOffset, Math.min(256, value.byteLength))];
        emit('ble.value', { service: s.uuid, characteristic: ch.uuid, bytes, ...(ch.uuid === HEART && { heartRate: S.heartRate(bytes) }), ...(ch.uuid === BATTERY && { battery: bytes[0] }) });
      };
      try {
        if (ch.properties.notify || ch.properties.indicate) {
          hear(c, ch, 'characteristicvaluechanged', () => read(ch.value));
          await ch.startNotifications();
          c.add(() => ch.stopNotifications());
          listening++;
        }
        if (ch.properties.read) { read(await ch.readValue()); listening++; }
      } catch { /* this one needs pairing or says no: the others still work */ }
    }
    if (!listening) throw oops('This Bluetooth device sends nothing I can read.');
  }

  // ---------- motion ----------
  let motionAllowed = false;
  async function motion(o, c) {
    // Both questions must be asked before anything else happens, or an iPhone ignores the tap.
    const asks = [window.DeviceOrientationEvent, window.DeviceMotionEvent].filter(E => typeof E?.requestPermission === 'function').map(E => E.requestPermission());
    if ((await Promise.all(asks)).some(a => a !== 'granted')) throw Object.assign(oops('You did not allow motion. Close this tab, open Alien again, press Connect and choose Allow.'), { state: 'blocked' });
    if (c.dead) return;
    motionAllowed = true;
    const at = { alpha: 0, beta: 0, gamma: 0, ax: 0, ay: 0, az: 0 };
    let last = 0, first;
    const came = new Promise(ok => { first = ok; });
    const round = v => Math.round(v * 100) / 100 || 0;
    const send = () => {
      first(true);
      const now = performance.now();
      if (now - last >= 33) { last = now; emit('motion.tilt', { ...at }, now); }
    };
    hear(c, window, 'deviceorientation', e => { if (e.alpha === null && e.beta === null) return; Object.assign(at, { alpha: round(e.alpha), beta: round(e.beta), gamma: round(e.gamma) }); send(); });
    hear(c, window, 'devicemotion', e => { const a = e.acceleration?.x != null ? e.acceleration : e.accelerationIncludingGravity; if (a?.x == null) return; Object.assign(at, { ax: round(a.x), ay: round(a.y), az: round(a.z) }); send(); });
    const wait = setTimeout(() => first(false), 2000);
    c.add(() => { clearTimeout(wait); first(false); });
    if (!await came && !c.dead) throw Object.assign(oops('This device has no motion sensor. Use a phone or tablet.'), { state: 'none' });
  }

  // ---------- computer keyboard ----------
  async function keys(o, c) {
    const typing = t => t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName);
    const press = down => e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      emit('keys.press', { key: e.key, code: e.code, down });
    };
    hear(c, window, 'keydown', press(true));
    hear(c, window, 'keyup', press(false));
  }
  const openers = { camera, mic, midi, gamepad, serial, hid, ble, motion, keys };

  // ---------- what is there ----------
  const media = async kind => {
    const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    return list.filter(d => d.kind === (kind === 'camera' ? 'videoinput' : 'audioinput') && !['default', 'communications'].includes(d.deviceId));
  };
  // One row per device (or one per kind when there is nothing to name). Never opens anything or asks anything.
  async function scanKind(kind) {
    const k = KINDS[kind], c = live[kind];
    const row = (state, why = '', id = '', name = k.name) => ({ kind, id, name, state, why, connected: !!c && (!id || c.id === id || c.id === kind), streams: k.streams });
    const no = unsupported(kind);
    if (no) return [row('unsupported', no)];
    const fine = (why = '') => problems[kind]?.why || why;
    if (kind === 'camera' || kind === 'mic') {
      const state = await permission(PERMISSION[kind]), list = await media(kind);
      if (state === 'denied') return [row('blocked', blocked(kind))];
      if (!list.length) return [row('none', `I can’t find a ${k.noun}. Plug one in.`)];
      const ready = state === 'granted' || !!c || list.some(d => d.label);
      const rows = list.map((d, i) => row(ready ? 'ready' : problems[kind]?.state || 'ask', fine(ready ? '' : 'Press Connect, then choose Allow.'), d.deviceId, clean(d.label, list.length > 1 ? `${k.name} ${i + 1}` : k.name)));
      if (kind === 'camera') {
        const v = await vision();
        for (const r of rows) if (!v.ok) { r.streams = k.streams.filter(s => s !== 'camera.pose' && s !== 'camera.hands'); r.why = r.why || v.why; }
      }
      return rows;
    }
    if (kind === 'midi') {
      const state = await permission('midi');
      if (state === 'denied') return [row('blocked', blocked(kind))];
      if (!midiAccess) return [row(problems.midi?.state || (state === 'granted' ? 'ready' : 'ask'), fine(state === 'granted' ? '' : 'Plug the keyboard in, then press Connect.'))];
      const list = midiInputs();
      return list.length ? list.map(i => row('ready', fine(), i.id, clean(i.name, 'MIDI keyboard'))) : [row('none', 'I can’t find a MIDI keyboard. Plug it in with its USB cable.')];
    }
    if (kind === 'gamepad') {
      const list = pads();
      return list.length ? list.map(p => row('ready', fine(), `pad:${p.index}`, clean(p.id, k.name))) : [row('none', 'Plug a controller in and press one of its buttons.')];
    }
    if (kind === 'serial' || kind === 'hid') {
      const list = await (kind === 'serial' ? navigator.serial.getPorts() : navigator.hid.getDevices()).catch(() => []);
      const rows = list.map(d => row('ready', fine(), idOf(kind, d), kind === 'serial' ? portName(d) : clean(d.productName, k.name)));
      return rows.length ? rows : [row(problems[kind]?.state || 'ask', fine('Plug it in, press Connect and pick it from the list.'))];
    }
    if (kind === 'ble') {
      if (await navigator.bluetooth.getAvailability?.().catch(() => true) === false) return [row('none', 'Bluetooth is off or this computer has none.')];
      return c ? [row('ready', '', c.id, c.name)] : [row(problems.ble?.state || 'ask', fine('Switch the sensor on, press Connect and pick it from the list.'))];
    }
    const touch = matchMedia('(any-pointer: coarse)').matches;
    if (kind === 'motion') {
      if (c) return [row('ready')];
      if (problems.motion) return [row(problems.motion.state, problems.motion.why)];
      if (!touch) return [row('none', 'Only phones and tablets have one.')];
      return typeof window.DeviceOrientationEvent?.requestPermission === 'function' && !motionAllowed ? [row('ask', 'Press Connect, then tap Allow.')] : [row('ready')];
    }
    return matchMedia('(any-pointer: fine)').matches || c ? [row('ready')] : [row('none', 'No keyboard here.')];
  }
  const scan = async () => (await Promise.all(Object.keys(KINDS).map(scanKind))).flat();

  // ---------- plugged, unplugged, permission changed ----------
  const counts = {};
  async function recount(quiet) {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    for (const kind of ['camera', 'mic']) {
      const n = (await media(kind)).length, was = counts[kind];
      counts[kind] = n;
      if (quiet || was === undefined || n === was) continue;
      const noun = KINDS[kind].noun;
      if (n > was) change(kind, gone[kind] ? 'back' : 'plugged', gone[kind] ? `The ${noun} is back. Press Connect to use it.` : '');
      else change(kind, 'unplugged', `A ${noun} was unplugged.`);
      if (n > was) { delete gone[kind]; delete problems[kind]; }
    }
  }
  const plugged = kind => () => {
    delete problems[kind];
    change(kind, gone[kind] ? 'back' : 'plugged', gone[kind] ? `The ${KINDS[kind].noun} is back. Press Connect to use it.` : '');
    delete gone[kind];
  };
  navigator.mediaDevices?.addEventListener?.('devicechange', () => recount());
  recount(true);
  window.addEventListener('gamepadconnected', plugged('gamepad'));
  window.addEventListener('gamepaddisconnected', e => { if (live.gamepad?.id === `pad:${e.gamepad.index}`) live.gamepad.stop('unplugged'); else change('gamepad', 'unplugged'); });
  for (const kind of ['serial', 'hid']) {
    navigator[kind]?.addEventListener?.('connect', plugged(kind));
    navigator[kind]?.addEventListener?.('disconnect', () => change(kind, 'unplugged'));
  }
  for (const [kind, name] of Object.entries(PERMISSION)) navigator.permissions?.query({ name }).then(status => {
    status.onchange = () => { delete problems[kind]; if (status.state === 'denied') live[kind]?.stop(); change(kind, 'permission', status.state === 'denied' ? blocked(kind) : ''); };
  }).catch(() => {});

  return {
    KINDS, scan, connect, listen, on, snapshot, stop, stopAll, vision, stats,
    connected: kind => live[kind] || null,
  };
})();
