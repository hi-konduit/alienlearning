const test = require('node:test'), A = require('node:assert'), S = require('../app/sense/math.js');
const wave = (f, n = 4096, rate = 48000) => Float32Array.from({ length: n }, (_, i) => f(i / rate));
const sine = (hz, amp = 0.5) => wave(t => amp * Math.sin(2 * Math.PI * hz * t));
// A plucked string: the second harmonic is as loud as the note itself, which fools simple methods.
const pluck = hz => wave(t => [1, 1, 0.6, 0.4, 0.2].reduce((s, a, k) => s + 0.15 * a * Math.sin(2 * Math.PI * hz * (k + 1) * t + k), 0) * Math.exp(-3 * t));

test('note names', () => {
  A.deepEqual([60, 61, 69, 0, 21, 108].map(S.noteName), ['C4', 'C#4', 'A4', 'C-1', 'A0', 'C8']);
  A.deepEqual(S.toNote(440), { midi: 69, note: 'A4', cents: 0 });
  A.deepEqual(S.toNote(445), { midi: 69, note: 'A4', cents: 20 });
  A.deepEqual(S.toNote(261.6256), { midi: 60, note: 'C4', cents: 0 });
});
test('pitch of a 440 Hz tone', () => {
  const p = S.pitch(sine(440), 48000);
  A.ok(Math.abs(p.hz - 440) < 0.2, `${p.hz}`); A.deepEqual([p.note, p.midi, p.cents], ['A4', 69, 0]); A.ok(p.clarity > 0.99);
});
test('pitch of guitar strings is the string, not its octave', () => {
  for (const [hz, note] of [[82.41, 'E2'], [110, 'A2'], [196, 'G3'], [329.63, 'E4']]) {
    const p = S.pitch(pluck(hz), 48000);
    A.equal(p.note, note); A.ok(Math.abs(p.hz / hz - 1) < 0.004, `${note} ${p.hz}`);
  }
  A.ok(Math.abs(S.pitch(sine(440), 44100).hz - 404.25) < 0.2);  // the rate counts: the same samples played slower
});
test('no pitch in silence or noise', () => {
  A.deepEqual(S.pitch(new Float32Array(4096), 48000), { hz: null, note: null, midi: null, cents: null, clarity: 0 });
  let x = 7; const noise = wave(() => ((x = (x * 16807) % 2147483647) / 2147483647) - 0.5);
  A.equal(S.pitch(noise, 48000).hz, null);
});
test('level', () => {
  A.deepEqual(S.level(Float32Array.from([0.5, -0.5, 0.5, -0.5])), { rms: 0.5, peak: 0.5 });
  A.deepEqual(S.level(Float32Array.from([1, 1, 0, 0]), 2), { rms: 0, peak: 0 });
});
test('a hit is found once, and the next one after it', () => {
  const hit = S.onsetDetector(), got = [];
  const sound = [0.005, 0.005, 0.3, 0.28, 0.2, 0.1, 0.03, 0.005, 0.005, 0.005, 0.25, 0.2];
  sound.forEach((rms, i) => { if (hit(rms, i * 40) !== null) got.push(i); });
  A.deepEqual(got, [2, 10]);
});
test('a long steady tone is one start', () => {
  const hit = S.onsetDetector(); let n = 0;
  for (let i = 0; i < 100; i++) if (hit(i < 3 ? 0 : 0.3, i * 20) !== null) n++;
  A.equal(n, 1);
});

test('joint angles', () => {
  A.equal(S.angle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 90);
  A.equal(S.angle({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 180);
  A.equal(Math.round(S.angle({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 45);
  A.equal(S.angle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }), null);
});
const p = (x, y, v = 1) => ({ x, y, v });
test('pose angles use the real shape of the picture, and hide what is not seen', () => {
  // 200 x 100 picture: elbow at (100,50) px, shoulder 20 px above it, wrist 20 px to the side.
  const points = { leftShoulder: p(0.5, 0.3), leftElbow: p(0.5, 0.5), leftWrist: p(0.6, 0.5), leftHip: p(0.5, 0.7), rightShoulder: p(0.4, 0.3), rightElbow: p(0.4, 0.5), rightWrist: p(0.3, 0.5, 0.4) };
  const a = S.poseAngles(points, 200, 100);
  A.equal(a.leftElbow, 90); A.equal(a.leftShoulder, 0); A.equal(a.rightElbow, null); A.equal(a.leftKnee, null);
  A.deepEqual(Object.keys(a).sort(), ['leftBody', 'leftElbow', 'leftHip', 'leftKnee', 'leftShoulder', 'rightBody', 'rightElbow', 'rightHip', 'rightKnee', 'rightShoulder']);
});
test('mirroring moves the points but the learner’s left stays left', () => {
  A.equal(S.POSE_NAMES.length, 33);
  const marks = S.POSE_NAMES.map((_, i) => ({ x: i / 100, y: 0.5, z: 0, visibility: 0.9 }));
  const shown = S.posePoints(marks, true), plain = S.posePoints(marks, false);
  A.deepEqual(shown.leftWrist, { x: 0.85, y: 0.5, z: 0, v: 0.9 });
  A.equal(plain.leftWrist.x, 0.15); A.equal(plain.rightWrist.x, 0.16); A.equal(shown.rightWrist.x, 0.84);
  A.equal(Object.keys(S.posePoints(null, true)).length, 33);
  A.deepEqual(S.posePoints(null, true).nose, { x: 0, y: 0, z: 0, v: 0 });
});
// A hand flat in the picture: the wrist at the bottom, each finger a straight line up.
const hand = () => Array.from({ length: 21 }, (_, i) => i ? { x: 0.3 + Math.floor((i - 1) / 4) * 0.1, y: 0.8 - ((i - 1) % 4 + 1) * 0.1, z: 0 } : { x: 0.5, y: 0.9, z: 0 });
test('straight and bent fingers', () => {
  const h = hand();
  A.deepEqual(S.fingers(h), { thumb: true, index: true, middle: true, ring: true, pinky: true });
  h[8] = { x: h[6].x, y: h[6].y + 0.05, z: 0 };  // the index tip folds back down
  A.deepEqual(S.fingers(h), { thumb: true, index: false, middle: true, ring: true, pinky: true });
});
test('hand sides are the learner’s own, mirrored or not', () => {
  const names = [[{ categoryName: 'Left' }], [{ categoryName: 'Right' }]];
  for (const mirror of [true, false]) A.deepEqual(S.hands([hand(), hand()], names, mirror).map(h => h.side), ['left', 'right']);
  A.equal(S.hands([hand()], names, true)[0].points[0].x, 0.5);
  A.equal(S.hands([hand()], names, true)[0].points[1].x, 0.7);
  A.deepEqual(S.hands(undefined, undefined, true), []);
});

const picture = (w, h, colour) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...colour(x, y), 255], (y * w + x) * 4); return d; };
test('grid box: a centred square, 60% of the height', () => {
  A.deepEqual(S.gridBox(1000, 500), { x: 0.35, y: 0.2, w: 0.3, h: 0.6 });
  A.deepEqual(S.gridBox(1000, 500, { x: 0.5, y: 0, w: 0.9, h: 0.5 }), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
});
test('grid cells are medians, so a few odd pixels do not count', () => {
  const d = picture(40, 40, (x, y) => x % 7 === 0 && y % 7 === 0 ? [255, 255, 255] : x < 20 ? (y < 20 ? [200, 0, 0] : [0, 200, 0]) : y < 20 ? [0, 0, 200] : [200, 200, 0]);
  A.deepEqual(S.gridCells(d, 40, 40, { x: 0, y: 0, w: 1, h: 1 }, 2, 2), [[200, 0, 0], [0, 0, 200], [0, 200, 0], [200, 200, 0]]);
});
test('steady counts the time since the colours changed, and ignores noise', () => {
  const s = S.steadiness();
  A.equal(s([[100, 100, 100]], 1000), 0); A.equal(s([[110, 95, 100]], 1400), 400);
  A.equal(s([[200, 95, 100]], 1600), 0); A.equal(s([[200, 95, 100]], 2100), 500);
});
test('motion: how much moved and where', () => {
  const dark = picture(10, 10, () => [0, 0, 0]), lit = picture(10, 10, (x, y) => x >= 8 && y < 5 ? [255, 255, 255] : [0, 0, 0]);
  A.deepEqual(S.motion(dark, lit, 10, 10), { level: 0.1, x: 0.9, y: 0.25 });
  A.deepEqual(S.motion(dark, dark, 10, 10), { level: 0, x: 0.5, y: 0.5 });
});
test('small pictures stay inside 160 x 120 with their shape', () => {
  A.deepEqual(S.fit(1280, 720), { w: 160, h: 90 }); A.deepEqual(S.fit(480, 640), { w: 90, h: 120 }); A.deepEqual(S.fit(100, 50), { w: 100, h: 50 });
});

test('MIDI bytes: running status, note-on with velocity 0, pedal', () => {
  const read = S.midiParser();
  A.deepEqual(read([0x90, 60, 100]), [{ stream: 'midi.note', on: true, midi: 60, note: 'C4', velocity: 100, channel: 1, held: [60] }]);
  A.deepEqual(read([64, 90]), [{ stream: 'midi.note', on: true, midi: 64, note: 'E4', velocity: 90, channel: 1, held: [60, 64] }]);
  A.deepEqual(read([60, 0]), [{ stream: 'midi.note', on: false, midi: 60, note: 'C4', velocity: 0, channel: 1, held: [64] }]);
  A.deepEqual(read([0xb0, 64, 127]), [{ stream: 'midi.control', control: 64, value: 127, channel: 1, pedal: true }]);
  A.deepEqual(read([64, 0]), [{ stream: 'midi.control', control: 64, value: 0, channel: 1, pedal: false }]);
  A.deepEqual(read([1, 33]), [{ stream: 'midi.control', control: 1, value: 33, channel: 1 }]);
  A.deepEqual(read([0x83, 64, 40])[0], { stream: 'midi.note', on: false, midi: 64, note: 'E4', velocity: 40, channel: 4, held: [] });
});
test('MIDI bytes: clock in the middle, system messages and program changes do no harm', () => {
  const read = S.midiParser();
  A.equal(read([0x90, 0xf8, 60, 0xfe, 100]).length, 1);
  A.deepEqual(read([0xf0, 1, 2, 3, 0xf7, 4, 5]), []);
  A.deepEqual(read([0xc0, 5]), []);
  A.deepEqual(read([0x90, 62, 1, 0xb0, 123, 0, 0x90, 65, 1]).at(-1).held, [65]);
});
test('serial text becomes whole lines, at most 500 letters', () => {
  const read = S.lineSplitter();
  A.deepEqual(read('te'), []); A.deepEqual(read('mp 2\r'), ['temp 2']); A.deepEqual(read('\n3\n\n4'), ['3', '']); A.deepEqual(read('\r5\r'), ['4', '5']);
  A.deepEqual(read('x'.repeat(900) + '\nok\n'), ['x'.repeat(500), 'ok']);
});
test('numbers in a serial line', () => {
  A.deepEqual(S.numbersIn('t=21.5C, h: -3 p .5 1e3'), [21.5, -3, 0.5, 1000]);
  A.deepEqual(S.numbersIn('T1: 40'), [40]); A.deepEqual(S.numbersIn('12,13,14'), [12, 13, 14]); A.deepEqual(S.numbersIn('hello'), []);
});
test('heart rate in 8 and 16 bit', () => {
  A.equal(S.heartRate([0, 72]), 72); A.equal(S.heartRate([0x16, 90, 1, 2]), 90);
  A.equal(S.heartRate([1, 0x2c, 0x01]), 300); A.equal(S.heartRate([0x11, 72, 0, 9, 9]), 72);
  A.equal(S.heartRate([1, 72]), null); A.equal(S.heartRate([0]), null);
});
