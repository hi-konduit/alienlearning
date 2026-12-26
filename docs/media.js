// Camera, photos, videos and files. Pictures are shrunk here, before they go anywhere.
window.Media = (() => {
  const wait = (el, ev, ms = 12000) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('That file took too long to open.')), ms);
    el.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(t); no(new Error('I can’t open that file.')); }, { once: true });
  });
  function shrink(src, w, h, max = 1280) {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  }
  async function fromImage(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try { const w = wait(img, 'load'); img.src = url; await w; return shrink(img, img.naturalWidth, img.naturalHeight, 1600); }
    finally { URL.revokeObjectURL(url); }
  }
  // Even samples from a video, first to last.
  async function fromVideo(file, count = 6) {
    const v = document.createElement('video'), url = URL.createObjectURL(file);
    v.muted = true; v.preload = 'auto'; v.playsInline = true;
    try {
      const w = wait(v, 'loadeddata'); v.src = url; await w;
      if (!Number.isFinite(v.duration)) { const d = wait(v, 'seeked'); v.currentTime = 1e7; await d; }
      const len = Number.isFinite(v.duration) ? v.duration : v.currentTime, out = [];
      for (let i = 0; i < count; i++) {
        const s = wait(v, 'seeked'); v.currentTime = len * (i + 0.5) / count; await s;
        out.push(shrink(v, v.videoWidth, v.videoHeight, 960));
      }
      return out;
    } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  }
  const asData = file => new Promise((ok, no) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('I can’t read that file.')); r.readAsDataURL(file);
  });
  const TEXT = /\.(txt|md|csv|json|html?|py|js|ts|java|c|cpp|lua|srt|vtt)$/i;
  // One picked file becomes pictures or a document.
  async function read(file) {
    if (file.size > 300e6) throw new Error('That file is too big. Try one under 300 MB.');
    if (file.type.startsWith('image/')) return { name: file.name, images: [await fromImage(file)] };
    if (file.type.startsWith('video/')) return { name: file.name + ' (6 pictures from it, no sound)', images: await fromVideo(file) };
    if (file.type === 'application/pdf' || file.type.startsWith('text/') || TEXT.test(file.name)) {
      if (file.size > 20e6) throw new Error('That document is too big. Try one under 20 MB.');
      return { name: file.name, doc: { name: file.name, data: await asData(file) } };
    }
    throw new Error('I can read photos, videos, PDFs and text files. Not that one yet.');
  }

  // Opens the camera window. Gives back a list of pictures, or null if it was closed.
  function camera(dialog, title) {
    return new Promise(done => {
      let stream = null, closed = false;
      dialog.innerHTML = `<h2></h2><video autoplay playsinline muted aria-label="Camera view"></video>
        <p class="note" role="status">Turning on the camera…</p>
        <div class="row"><button class="btn go" data-a="snap" disabled>Take a photo</button><button class="btn" data-a="clip" disabled>Record 5 seconds</button>
        <button class="btn" data-a="file">Pick a photo or video</button><button class="btn line" data-a="close">Close</button></div>
        <input type="file" accept="image/*,video/*" hidden>`;
      const $ = s => dialog.querySelector(s), video = $('video'), note = $('.note'), pick = $('input');
      $('h2').textContent = title;
      const end = pics => {
        if (closed) return; closed = true;
        stream?.getTracks().forEach(t => t.stop());
        dialog.removeEventListener('close', onClose); if (dialog.open) dialog.close();
        done(pics);
      };
      const onClose = () => end(null);
      dialog.addEventListener('close', onClose);
      const ready = on => dialog.querySelectorAll('[data-a=snap],[data-a=clip]').forEach(b => { b.disabled = !on; });
      const frame = max => shrink(video, video.videoWidth, video.videoHeight, max);
      dialog.onclick = async e => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'close') end(null);
        if (a === 'file') pick.click();
        if (a === 'snap') end([frame(1280)]);
        if (a === 'clip') {
          ready(false); const out = [];
          for (let i = 0; i < 6 && !closed; i++) {
            note.textContent = `Recording… ${5 - Math.min(i, 4)}`;
            out.push(frame(960)); if (i < 5) await new Promise(r => setTimeout(r, 1000));
          }
          end(out);
        }
      };
      pick.onchange = async () => {
        const f = pick.files[0]; if (!f) return;
        note.textContent = 'Opening it…';
        try { end((await read(f)).images || null); } catch (err) { note.textContent = err.message; }
      };
      dialog.showModal();
      (navigator.mediaDevices?.getUserMedia({ video: { width: { ideal: 1280 }, facingMode: { ideal: 'environment' } } }) || Promise.reject())
        .then(async s => {
          if (closed) return s.getTracks().forEach(t => t.stop());
          stream = s; video.srcObject = s; await video.play();
          ready(true); note.textContent = 'Hold it close and keep it bright. The picture goes to the AI only when you take it.';
        }).catch(() => { if (!closed) { video.hidden = true; note.textContent = 'I can’t open the camera. Allow it in the browser, or pick a photo or video.'; } });
    });
  }
  // Records the learner. Gives back { wav, text }: a WAV (24 kHz, one channel) as base64 and the words in it. Null if it was closed.
  function toWav(x) {
    const v = new DataView(new ArrayBuffer(44 + x.length * 2)), put = (at, t) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, x.length * 2, true);
    x.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return new Blob([v], { type: 'audio/wav' });
  }
  async function cleanVoice(blob) {
    const ctx = new OfflineAudioContext(1, 1, 24000), a = await ctx.decodeAudioData(await blob.arrayBuffer());
    const x = new Float32Array(a.length);
    for (let c = 0; c < a.numberOfChannels; c++) a.getChannelData(c).forEach((s, i) => { x[i] += s / a.numberOfChannels; });
    const peak = x.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
    if (peak < 0.03) throw new Error('I can barely hear you. Get closer to the microphone and try again.');
    // Cut the quiet start and end, keep a quarter second.
    const loud = s => Math.abs(s) > peak * 0.08, from = Math.max(0, x.findIndex(loud) - 6000), to = Math.min(x.length, x.findLastIndex(loud) + 6000);
    if (to - from < 24000 * 6) throw new Error('That was very short. Yell for at least 6 seconds.');
    if (to - from > 24000 * 44) throw new Error('That was very long. Keep it under 44 seconds.');
    return toWav(x.subarray(from, to).map(s => s * 0.9 / peak));
  }
  function voice(dialog, script, ownWords) {
    return new Promise(done => {
      let stream = null, rec = null, ctx = null, wav = null, closed = false;
      dialog.innerHTML = `<h2>Yell your heart out</h2><label>Your words. Change them to anything you want to yell.<textarea class="field" maxlength="1000"></textarea></label><p class="note" role="status">Alien copies your energy too. Yell for 10 to 20 seconds. The box must match what you say.</p>
        <div class="level" aria-hidden="true"><i></i></div><audio controls hidden></audio>
        <div class="row"><button class="btn go" data-a="rec">Start recording</button><button class="btn" data-a="use" hidden>Use this one</button><button class="btn line" data-a="close">Cancel</button></div>`;
      const $ = s => dialog.querySelector(s), note = $('.note'), main = $('[data-a=rec]'), use = $('[data-a=use]'), play = $('audio');
      const words = $('textarea'); words.value = script;
      words.readOnly = !ownWords; // a server from before this change saves only its own script
      const off = () => { stream?.getTracks().forEach(t => t.stop()); ctx?.close(); stream = ctx = null; $('.level i').style.width = 0; };
      const end = out => { if (closed) return; closed = true; dialog.removeEventListener('close', onClose); if (rec?.state === 'recording') rec.stop(); off(); if (play.src) URL.revokeObjectURL(play.src); done(out); };
      const onClose = () => end(null);
      dialog.addEventListener('close', onClose);
      async function start() {
        main.disabled = true; use.hidden = play.hidden = true; play.pause(); wav = null;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
        catch { note.textContent = 'I can’t open the microphone. Allow it in the browser and try again.'; main.disabled = false; return; }
        if (closed) return off();
        const parts = []; rec = new MediaRecorder(stream); rec.ondataavailable = e => parts.push(e.data);
        rec.onstop = async () => {
          off(); if (closed) return; main.textContent = 'Record again'; main.classList.remove('go');
          try { wav = await cleanVoice(new Blob(parts, { type: rec.mimeType })); if (play.src) URL.revokeObjectURL(play.src); play.src = URL.createObjectURL(wav); play.hidden = use.hidden = false; note.textContent = 'Listen to it. Did you yell something else? Fix the words in the box.'; }
          catch (e) { note.textContent = e.message || 'That recording broke. Try again.'; }
        };
        ctx = new AudioContext(); const an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize); ctx.createMediaStreamSource(stream).connect(an);
        (function meter() { if (!ctx) return; an.getFloatTimeDomainData(buf); $('.level i').style.width = Math.min(100, buf.reduce((m, s) => Math.max(m, Math.abs(s)), 0) * 130) + '%'; requestAnimationFrame(meter); })();
        rec.start(); note.textContent = 'Recording. Go!'; main.textContent = 'Stop'; main.disabled = false;
        const mine = rec; setTimeout(() => { if (mine.state === 'recording') mine.stop(); }, 45000);
      }
      dialog.onclick = async e => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'close') end(null);
        if (a === 'rec') rec?.state === 'recording' ? rec.stop() : start();
        if (a === 'use' && wav) {
          if (words.value.trim().split(/\s+/).length < 5) { note.textContent = 'Put the words you said in the box. At least 5 words.'; return words.focus(); }
          end({ wav: (await asData(wav)).split(',')[1], text: words.value });
        }
      };
    });
  }
  return { read, camera, voice };
})();
