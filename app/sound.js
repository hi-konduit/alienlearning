// Sound for the Live Lab widgets. A worker has no WebAudio, so the page makes the sound: window.Sound = { play, stop, check }.
// Everything that comes from a widget is untrusted: check() makes a clean message or null, and play() only plays clean ones.
(function (root) {
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const DRUMS = ['kick', 'snare', 'hat', 'click'], KINDS = ['piano', 'pluck', 'soft', 'beep'];
  const LOW = 21, HIGH = 108, MANY = 8, VOICES = 24, LEVEL = .35, FADE = .02;

  // 'C4' -> 60, 'F#3' -> 54, 'Bb4' -> 70. A small copy, so the page does not need music.js.
  function midiOf(name) {
    const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*(\d+)\s*$/.exec(name);
    if (!m) return null;
    const oct = Number(m[3]);
    if (oct > 8) return null;
    const n = (oct + 1) * 12 + NOTES.indexOf(m[1].toUpperCase()) + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0);
    return n >= 0 && n <= 127 ? n : null;
  }
  function cleanNote(v) {
    if (typeof v === 'number') return Number.isInteger(v) && v >= LOW && v <= HIGH ? v : null;
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (DRUMS.includes(s.toLowerCase())) return s.toLowerCase();
    const n = midiOf(s);
    return n !== null && n >= LOW && n <= HIGH ? n : null;
  }
  const clamp = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

  // An untrusted message { notes, at, long, kind, loud } -> a clean one, or null when there is nothing to play. Never throws.
  // It reads nothing but the five fields, each once, and makes no sound: the page runs it on every message from a widget.
  function check(m) {
    try {
      if (!m || typeof m !== 'object') return null;
      const raw = m.notes, notes = [];
      if (typeof raw === 'number' || typeof raw === 'string') { const n = cleanNote(raw); if (n !== null) notes.push(n); }
      else if (Array.isArray(raw)) {
        const many = Math.min(raw.length, MANY);
        for (let i = 0; i < many; i++) { let v; try { v = raw[i]; } catch { continue; } const n = cleanNote(v); if (n !== null) notes.push(n); }
      }
      if (!notes.length) return null;
      const at = m.at, long = m.long, loud = m.loud, kind = m.kind;
      return { notes, at: clamp(at, 0, 8, 0), long: clamp(long, .05, 4, .5), loud: clamp(loud, 0, 1, .7),
        kind: KINDS.includes(kind) ? kind : 'piano' };
    } catch { return null; }
  }

  // ---------- the page side: one AudioContext, made on the first play (a click) ----------
  // voices -> bus (the gain of the current run) -> comp (the compressor) -> master -> ctx.destination. Every stop() fades the old bus out
  // and makes a new one at full level at once, so a play() straight after stop() is heard, and nothing already scheduled rings later.
  let ctx = null, comp = null, bus = null, noise = null;
  const live = new Set();  // voices still sounding: { nodes, end } where end is the context time it stops
  let room = VOICES;  // voices still free, so no more than VOICES sound at once
  function wake() {
    const C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    if (!ctx || ctx.state === 'closed') {
      ctx = new C();
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 8; comp.attack.value = .003; comp.release.value = .15;
      const master = ctx.createGain(); master.gain.value = LEVEL;  // low, so eight notes together do not clip
      comp.connect(master); master.connect(ctx.destination);
      bus = null; live.clear(); room = VOICES;
      // Two seconds of noise, reused by the drums.
      const len = Math.floor(ctx.sampleRate * 2), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noise = buf;
    }
    if (!bus) { bus = ctx.createGain(); bus.connect(comp); }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);
  const fall = (param, t, peak, life) => {  // quick attack, then a natural decay to silence
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, t + .006);
    param.exponentialRampToValueAtTime(Math.max(.0001, peak * .002), t + life);
    param.linearRampToValueAtTime(0, t + life + .03);
  };

  // One pitched note. Makes the nodes and starts them at t; gives the context time it ends.
  function tone(t, kind, f, long, loud, at) {
    const g = ctx.createGain(), nodes = [];
    g.connect(at);
    const osc = (type, freq, detune) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; if (detune) o.detune.value = detune; nodes.push(o); return o; };
    let end = t + long + .1;
    if (kind === 'piano') {
      // A few sine partials: the bright ones fade first, like a real string.
      const peak = loud * .22;
      for (const [mul, amp, life] of [[1, 1, 1], [2, .42, .55], [3, .2, .32], [4, .1, .2]]) {
        const p = ctx.createGain(), life2 = Math.max(.08, long * life), o = osc('sine', f * mul);
        fall(p.gain, t, peak * amp, life2);
        o.connect(p); p.connect(g); o.start(t); o.stop(t + life2 + .06);
        end = Math.max(end, t + life2 + .08);
      }
      g.gain.value = 1;
    } else if (kind === 'pluck') {
      // A filtered saw: the filter closes as the string dies away.
      const o = osc('sawtooth', f), lp = ctx.createBiquadFilter(), p = ctx.createGain();
      lp.type = 'lowpass'; lp.Q.value = 4;
      lp.frequency.setValueAtTime(Math.min(9000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.2), t + long);
      fall(p.gain, t, loud * .26, long);
      o.connect(lp); lp.connect(p); p.connect(g); o.start(t); o.stop(t + long + .06);
      end = t + long + .06;
    } else if (kind === 'soft') {
      // A slow sine pad: two sines a hair apart for warmth.
      const attack = Math.min(.35, long * .5), o = osc('sine', f), o2 = osc('sine', f * 1.003, 4);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * .2, t + attack);
      g.gain.setValueAtTime(loud * .2, t + Math.max(attack, long - .25));
      g.gain.linearRampToValueAtTime(0, t + long + .2);
      o.connect(g); o2.connect(g); o.start(t); o2.start(t); o.stop(t + long + .25); o2.stop(t + long + .25);
      end = t + long + .25;
    } else {
      // A plain triangle beep.
      const o = osc('triangle', f), p = ctx.createGain();
      fall(p.gain, t, loud * .2, long);
      o.connect(p); p.connect(g); o.start(t); o.stop(t + long + .06);
      end = t + long + .06;
    }
    return { nodes, end };
  }
  function noiseAt(t, long, loud, type, f0, f1, q) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = noise; s.loop = true;
    f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + long);
    const peak = loud * .3;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .002);
    g.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * .01), t + long);
    g.gain.linearRampToValueAtTime(0, t + long + .03);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + long + .04);
    return { nodes: [s], end: t + long + .05 };
  }
  function drum(t, name, loud) {
    if (name === 'kick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + .18);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * .6, t + .004);
      g.gain.exponentialRampToValueAtTime(.0001, t + .32); g.gain.linearRampToValueAtTime(0, t + .36);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + .4);
      return { nodes: [o], end: t + .4 };
    }
    if (name === 'hat') return noiseAt(t, .05, loud * .6, 'highpass', 7000);
    if (name === 'click') return noiseAt(t, .015, loud * .5, 'bandpass', 2500, 0, 3);
    // snare: noise plus a short tone
    const n = noiseAt(t, .18, loud, 'highpass', 1200), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 190;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * .2, t + .003);
    g.gain.exponentialRampToValueAtTime(.0001, t + .1); g.gain.linearRampToValueAtTime(0, t + .12);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + .14);
    return { nodes: [...n.nodes, o], end: n.end };
  }

  // Play a message, or a list of messages. Gives true when something started.
  function play(m) {
    let list;
    try { list = (Array.isArray(m) ? m : [m]).map(check).filter(Boolean); } catch { return false; }
    if (!list.length) return false;
    let c;
    try { c = wake(); } catch { return false; }
    if (!c) return false;
    const now = c.currentTime;
    for (const x of list) {
      if (room <= 0) break;
      const t = now + .005 + x.at, share = x.loud / Math.sqrt(x.notes.length);
      for (const n of x.notes) {
        if (room <= 0) break;
        let v;
        try {
          if (typeof n === 'string') v = drum(t, n, share);
          else { const g = c.createGain(); g.connect(bus); v = tone(t, x.kind, hz(n), x.long, share, g); }
        } catch { continue; }  // the context was closed under us: skip this note, keep the rest
        room--; v.end += .01;
        live.add(v);
        // Give the voice back when its note has ended.
        setTimeout(() => { if (live.delete(v)) room++; }, (v.end - now) * 1000 + 30);
      }
    }
    return true;
  }

  // Silence everything within a few milliseconds: the bus fades to 0, every voice stops, and nothing already scheduled rings later.
  // A new bus at full level takes its place at once, so a play() right after stop() is heard.
  function stop() {
    if (!ctx) return;
    const old = bus, now = ctx.currentTime; bus = null;
    if (old) {
      try {
        old.gain.cancelScheduledValues(now);
        old.gain.setValueAtTime(old.gain.value, now);
        old.gain.linearRampToValueAtTime(0, now + FADE);
      } catch { /* the context is closed */ }
      setTimeout(() => { try { old.disconnect(); } catch { /* already gone */ } }, FADE * 1000 + 50);
    }
    for (const v of live) for (const n of v.nodes) { try { n.stop(now + FADE); } catch { /* not started or already over */ } }
    live.clear(); room = VOICES;
  }

  const api = { play, stop, check };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sound = api;
})(typeof window !== 'undefined' ? window : this);
