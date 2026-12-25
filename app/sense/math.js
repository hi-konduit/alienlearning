// The sums behind the devices. No browser calls here, so node tests can check them with exact numbers.
(function (root) {
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const noteName = midi => NOTES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  function toNote(hz) {
    const exact = 69 + 12 * Math.log2(hz / 440), midi = Math.round(exact);
    return { midi, note: noteName(midi), cents: Math.round((exact - midi) * 100) || 0 };
  }

  // ---------- sound ----------
  function level(x, from = 0) {
    let sum = 0, peak = 0;
    for (let i = from; i < x.length; i++) { const a = Math.abs(x[i]); sum += a * a; if (a > peak) peak = a; }
    return { rms: Math.min(1, Math.sqrt(sum / Math.max(1, x.length - from))), peak: Math.min(1, peak) };
  }
  // McLeod's pitch method: how well does the sound match itself one period later?
  function pitch(x, rate, { min = 40, max = 2000, clear = 0.8, quiet = 0.008 } = {}) {
    const none = clarity => ({ hz: null, note: null, midi: null, cents: null, clarity });
    if (level(x).rms < quiet) return none(0);
    const n = x.length, top = Math.min(n >> 1, Math.ceil(rate / min) + 2), nsdf = new Float32Array(top);
    let m = 0;
    for (let i = 0; i < n; i++) m += 2 * x[i] * x[i];
    for (let lag = 0; lag < top; lag++) {
      if (lag) m -= x[lag - 1] * x[lag - 1] + x[n - lag] * x[n - lag];
      let r = 0;
      for (let i = 0; i < n - lag; i++) r += x[i] * x[i + lag];
      nsdf[lag] = m > 0 ? 2 * r / m : 0;
    }
    // The first peak of each hill after the first dip. The highest is rarely the note itself; the first nearly as high is.
    const peaks = [];
    let lag = 1;
    while (lag < top && nsdf[lag] > 0) lag++;
    for (let best = 0; lag < top; lag++) {
      if (nsdf[lag] > 0 && (!best || nsdf[lag] > nsdf[best])) best = lag;
      if (best && (nsdf[lag] <= 0 || lag === top - 1)) { if (best < top - 1) peaks.push(best); best = 0; }
    }
    if (!peaks.length) return none(0);
    const highest = Math.max(...peaks.map(p => nsdf[p])), p = peaks.find(k => nsdf[k] >= 0.9 * highest);
    const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1], bend = a - 2 * b + c, shift = bend ? (a - c) / (2 * bend) : 0;
    const clarity = clamp(b - (a - c) * shift / 4, 0, 1), hz = rate / (p + shift);
    if (clarity < clear || hz < min || hz > max) return none(clarity);
    return { hz, ...toNote(hz), clarity };
  }
  // A clap, a hit or a pluck: the sound jumps well above what it just was.
  function onsetDetector({ floor = 0.04, jump = 2, gap = 120 } = {}) {
    let usual = 0, last = -Infinity, armed = true;
    return (rms, t) => {
      const hit = armed && rms > floor && rms > usual * jump && t - last >= gap;
      const strength = hit ? clamp((rms - usual) * 3, 0, 1) : null;
      if (hit) { last = t; armed = false; } else if (rms < usual * 1.2 || rms < floor) armed = true;
      usual += (rms - usual) * (rms > usual ? 0.5 : 0.15);
      return strength;
    };
  }

  // ---------- body ----------
  const POSE_NAMES = ('nose leftEyeInner leftEye leftEyeOuter rightEyeInner rightEye rightEyeOuter leftEar rightEar mouthLeft mouthRight leftShoulder rightShoulder ' +
    'leftElbow rightElbow leftWrist rightWrist leftPinky rightPinky leftIndex rightIndex leftThumb rightThumb leftHip rightHip leftKnee rightKnee ' +
    'leftAnkle rightAnkle leftHeel rightHeel leftFootIndex rightFootIndex').split(' ');
  // The angle at b, in degrees, 0 to 180. Points may have z.
  function angle(a, b, c) {
    const u = [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)], v = [c.x - b.x, c.y - b.y, (c.z || 0) - (b.z || 0)];
    const long = Math.hypot(...u) * Math.hypot(...v);
    return long ? Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / long, -1, 1)) * 180 / Math.PI : null;
  }
  const JOINTS = { Elbow: ['Shoulder', 'Elbow', 'Wrist'], Shoulder: ['Elbow', 'Shoulder', 'Hip'], Hip: ['Shoulder', 'Hip', 'Knee'], Knee: ['Hip', 'Knee', 'Ankle'], Body: ['Shoulder', 'Hip', 'Ankle'] };
  // points are 0..1 of the picture, so width and height turn them back into the real shape first.
  function poseAngles(points, width = 1, height = 1, seen = 0.5) {
    const out = {};
    for (const [name, three] of Object.entries(JOINTS)) for (const side of ['left', 'right']) {
      const p = three.map(part => points[side + part]);
      const a = p.every(q => q && q.v >= seen) ? angle(...p.map(q => ({ x: q.x * width, y: q.y * height }))) : null;
      out[side + name] = a === null ? null : Math.round(a);
    }
    return out;
  }
  // MediaPipe marks of the picture as the camera took it -> named points of the picture as shown.
  // The names stay: leftElbow is the learner's own left elbow, mirrored or not.
  function posePoints(marks, mirror) {
    return Object.fromEntries(POSE_NAMES.map((name, i) => {
      const m = marks?.[i];
      return [name, m ? { x: mirror ? 1 - m.x : m.x, y: m.y, z: m.z || 0, v: m.visibility ?? 0 } : { x: 0, y: 0, z: 0, v: 0 }];
    }));
  }
  const FINGERS = { thumb: [1, 2, 3, 4], index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
  function fingers(points, width = 1, height = 1) {
    const at = i => ({ x: points[i].x * width, y: points[i].y * height, z: (points[i].z || 0) * width });
    return Object.fromEntries(Object.entries(FINGERS).map(([name, [a, b, c, d]]) => {
      const least = name === 'thumb' ? 150 : 155;
      return [name, angle(at(a), at(b), at(c)) > least && angle(at(b), at(c), at(d)) > least];
    }));
  }
  // We give MediaPipe the camera's own picture, not the mirrored one, and then its "Left" is the learner's left.
  // Checked on real footage against the pose tracker's wrists (tests/test_devices.py).
  function hands(marks, handedness, mirror, width = 1, height = 1) {
    return (marks || []).map((list, i) => {
      const points = list.map(p => ({ x: mirror ? 1 - p.x : p.x, y: p.y, z: p.z || 0 }));
      return { side: handedness?.[i]?.[0]?.categoryName === 'Left' ? 'left' : 'right', points, fingers: fingers(points, width, height) };
    });
  }

  // ---------- picture ----------
  // The square in the middle, 60% as tall as the picture, unless the plan says otherwise.
  function gridBox(width, height, box) {
    if (box && [box.x, box.y, box.w, box.h].every(Number.isFinite)) {
      const x = clamp(box.x, 0, 0.98), y = clamp(box.y, 0, 0.98);
      return { x, y, w: clamp(box.w, 0.02, 1 - x), h: clamp(box.h, 0.02, 1 - y) };
    }
    const w = Math.min(1, 0.6 * height / width), h = w * width / height;
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }
  const median = a => { a.sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };
  // data is the RGBA of the whole picture. Each cell gives the median colour of its middle half.
  function gridCells(data, width, height, box, rows, cols) {
    const cells = [], cw = box.w * width / cols, ch = box.h * height / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = box.x * width + c * cw, y0 = box.y * height + r * ch, rgb = [[], [], []];
      const stepX = Math.max(1, Math.floor(cw / 24)), stepY = Math.max(1, Math.floor(ch / 24));
      for (let y = Math.floor(y0 + ch / 4); y < Math.ceil(y0 + ch * 3 / 4) && y < height; y += stepY)
        for (let x = Math.floor(x0 + cw / 4); x < Math.ceil(x0 + cw * 3 / 4) && x < width; x += stepX) {
          const i = (y * width + x) * 4;
          rgb[0].push(data[i]); rgb[1].push(data[i + 1]); rgb[2].push(data[i + 2]);
        }
      cells.push(rgb.map(a => a.length ? median(a) : 0));
    }
    return cells;
  }
  // How long have the colours stayed the same? Camera noise does not count as change.
  function steadiness(limit = 24) {
    let was = null, since = 0;
    return (cells, t) => {
      if (!was || was.length !== cells.length || cells.some((c, i) => c.some((v, k) => Math.abs(v - was[i][k]) > limit))) { was = cells; since = t; }
      return Math.round(t - since);
    };
  }
  // What moved between two RGBA pictures of the same size.
  function motion(before, after, width, height, limit = 25) {
    let n = 0, sx = 0, sy = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]) > limit * 3) { n++; sx += x + 0.5; sy += y + 0.5; }
    }
    return { level: n / (width * height), x: n ? sx / n / width : 0.5, y: n ? sy / n / height : 0.5 };
  }
  function fit(width, height, maxW = 160, maxH = 120) {
    const k = Math.min(1, maxW / width, maxH / height);
    return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
  }

  // ---------- MIDI, serial, Bluetooth ----------
  // Bytes in, events out. Keeps the last status byte ("running status") and the keys held down.
  function midiParser() {
    let status = 0, data = [];
    const held = new Set();
    return bytes => {
      const out = [];
      for (const b of bytes) {
        if (b >= 0xf8) continue;                                  // clock and the like may come in the middle of anything
        if (b & 0x80) { status = b < 0xf0 ? b : 0; data = []; continue; }  // system messages end running status; their bytes are skipped
        if (!status) continue;
        data.push(b);
        const kind = status & 0xf0, channel = (status & 15) + 1;
        if (data.length < (kind === 0xc0 || kind === 0xd0 ? 1 : 2)) continue;
        const [one, two] = data; data = [];
        if (kind === 0x90 || kind === 0x80) {
          const on = kind === 0x90 && two > 0;                    // note-on with velocity 0 means note off
          if (on) held.add(one); else held.delete(one);
          out.push({ stream: 'midi.note', on, midi: one, note: noteName(one), velocity: two, channel, held: [...held].sort((a, b) => a - b) });
        } else if (kind === 0xb0) {
          if (one === 120 || one === 123) held.clear();
          out.push({ stream: 'midi.control', control: one, value: two, channel, ...(one === 64 && { pedal: two >= 64 }) });
        }
      }
      return out;
    };
  }
  // Text arrives in pieces. Gives back whole lines, never longer than max.
  function lineSplitter(max = 500) {
    let line = '', cr = false;
    return text => {
      const out = [];
      for (const c of text) {
        if (c === '\n' && cr) { cr = false; continue; }
        cr = c === '\r';
        if (c === '\n' || c === '\r') { out.push(line); line = ''; }
        else if (line.length < max) line += c;
      }
      return out;
    };
  }
  // "t=21.5 C, h: -3" -> [21.5, -3]. A digit inside a name, like T1, is not a number.
  const numbersIn = text => (String(text).match(/(?<![A-Za-z_\d.])[-+]?(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?/g) || []).map(Number).filter(Number.isFinite).slice(0, 50);
  // Heart Rate Measurement (0x2A37): flag bit 0 says whether the rate takes one byte or two.
  function heartRate(bytes) {
    const wide = bytes[0] & 1;
    return bytes.length < (wide ? 3 : 2) ? null : wide ? bytes[1] | bytes[2] << 8 : bytes[1];
  }

  const Sense = { noteName, toNote, level, pitch, onsetDetector, POSE_NAMES, angle, poseAngles, posePoints, fingers, hands, gridBox, gridCells, steadiness, motion, fit, midiParser, lineSplitter, numbersIn, heartRate };
  if (typeof module !== 'undefined') module.exports = Sense; else root.Sense = Sense;
})(this);
