// The helpers space, paint and flow, and the moon recipe that plays with them.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const space = require('../app/tools/space.js'), paint = require('../app/tools/paint.js'), flow = require('../app/tools/flow.js');

// A pen that knows only what a real canvas knows, and refuses a place that is not a number.
const CALLS = ['beginPath', 'moveTo', 'lineTo', 'arcTo', 'closePath', 'arc', 'rect', 'clip', 'fill', 'stroke', 'fillRect', 'strokeText', 'fillText', 'setLineDash', 'save', 'restore', 'createRadialGradient'];
function pen() {
  const got = [], set = {};
  const g = new Proxy(set, {
    get: (_, k) => k === 'measureText' ? s => ({ width: String(s).length * 10 }) : !CALLS.includes(k) ? set[k] : (...a) => {
      for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k} got ${v}`); else assert.ok(v !== undefined, `${k} got undefined`);
      got.push([k, a, set.fillStyle, set.strokeStyle]);
      if (k === 'createRadialGradient') return { addColorStop() {} };
    },
  });
  const of = k => got.filter(c => c[0] === k), words = () => of('fillText').map(c => c[1][0]);
  return { g, got, of, words };
}

test('scene: y is up, x is right, nearer is bigger and lower', () => {
  const s = space.scene({ x: 100, y: 200, zoom: 50, turn: 0, tilt: 0.4 });
  assert.deepEqual(s.spot([0, 0, 0]), { x: 100, y: 200 });
  assert.ok(s.spot([0, 1, 0]).y < 200); assert.ok(s.spot([1, 0, 0]).x > 100);
  assert.ok(s.spot([0, 0, 2]).y > 200);  // towards the viewer, seen from above
  assert.ok(s.spot([1, 0, 2]).x > s.spot([1, 0, -2]).x);
  s.x = 300; assert.equal(s.spot([0, 0, 0]).x, 300);
});

test('scene: a box shows its three near faces, and the top is the brightest', () => {
  const s = space.scene({ turn: 0.6, tilt: 0.4 }), p = pen();
  s.box({ color: '#808080' }); s.draw(p.g);
  const faces = p.of('fill').map(c => Number(/rgba\((\d+)/.exec(c[2])[1]));
  assert.equal(faces.length, 3); assert.equal(new Set(faces).size, 3);
  // The top face is the one whose corners reach highest on the canvas.
  const tops = []; let now = [];
  for (const c of p.got) { if (c[0] === 'beginPath') now = []; if (c[0] === 'moveTo' || c[0] === 'lineTo') now.push(c[1][1]); if (c[0] === 'fill') tops.push(now.reduce((a, b) => a + b) / now.length); }
  assert.equal(tops.indexOf(Math.min(...tops)), faces.indexOf(Math.max(...faces)));
});

test('scene: every part is drawn, can change later, and labels come last', () => {
  const s = space.scene(), p = pen();
  s.floor(4); const box = s.box({ at: [0, .5, 0], label: 'Box' }), ball = s.ball({ at: [1, .5, 1], r: .4, label: 'Ball' });
  const line = s.line([0, 0, 0], [2, 0, 0], { label: 'Side' }); s.arrow([0, 0, 0], [0, 2, 0], { label: 'Force' });
  s.solid({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], faces: [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]], label: 'Pyramid' });
  s.draw(p.g);
  assert.deepEqual(p.words(), ['Box', 'Ball', 'Side', 'Force', 'Pyramid']);
  assert.ok(p.got.findIndex(c => c[0] === 'fillText') > p.got.findLastIndex(c => c[0] === 'fill'));
  assert.ok(p.of('moveTo').some(c => Math.abs(c[1][0] - s.spot([0, 0, 0]).x) < .01), 'the line starts at its place');
  box.at = [2, 1, 0]; box.size = 2; ball.hide = true; line.to = [0, 0, 3];
  const q = pen(); s.draw(q.g); assert.ok(!q.words().includes('Ball'));
  s.clear(); const e = pen(); s.draw(e.g); assert.equal(e.of('fill').length, 0);
  for (const bad of [undefined, null, 5, 'x']) { const z = space.scene(bad); z.box(bad); z.ball(bad); z.line(bad, bad, bad); z.arrow(bad, bad); z.solid(bad); z.floor(bad); z.draw(pen().g); }
});

const go = (w, s, from = 0, fps = 30) => { for (let i = 0; i <= s * fps; i++) w.step(from + i * 1000 / fps); return w; };

test('world: a falling ball obeys d = g t^2 / 2 and time stays true at 30 and 60 frames', () => {
  for (const fps of [30, 60]) {
    const w = space.world({ gravity: 800, box: [0, 0, 960, 5000] }), b = w.ball({ x: 100, y: 100, r: 10 });
    go(w, 1, 0, fps); assert.ok(Math.abs(b.y - 500) < 1, `${b.y}`); assert.ok(Math.abs(w.time - 1) < 1e-6);
  }
});

test('world: a swing keeps its energy, a stiff spring and a long pause do not explode', () => {
  const w = space.world({ gravity: 900, bounce: 1 }), pin = w.ball({ x: 480, y: 50, r: 5, fixed: true }), b = w.ball({ x: 680, y: 60, r: 10 });
  w.spring(pin, b, { stiff: 2000 }); w.step(0); const e = w.energy(); go(w, 20);
  assert.ok(Math.abs(w.energy() - e) / e < .02, `${w.energy() / e}`); assert.equal(pin.x, 480);
  w.step(1e6); assert.ok(b.x > 0 && b.x < 960 && b.y > 0 && b.y < 540);
});

test('world: a head-on bump of equal balls swaps their speeds, and a bounce loses what it should', () => {
  const w = space.world({ gravity: 0, bounce: 1 }), a = w.ball({ x: 100, y: 200, vx: 200, r: 20 }), b = w.ball({ x: 300, y: 200, r: 20 });
  go(w, 1.5); assert.ok(Math.abs(a.vx) < 1e-6 && Math.abs(b.vx - 200) < 1e-6);
  const v = space.world({ gravity: 0, bounce: .5 }), c = v.ball({ x: 900, y: 200, vx: 200, r: 20 });
  go(v, 1); assert.ok(Math.abs(c.vx + 100) < 1e-6);
  for (const bad of [undefined, null, 5]) { const z = space.world(bad); z.ball(bad); z.spring(bad, bad); z.step(bad); z.step(0); z.step(33); z.draw(pen().g); }
});

test('paint: words wrap inside their width and tell the height they took', () => {
  const p = pen(), h = paint.words(p.g, 'one two three four five six', 10, 20, { size: 20, width: 120 });
  assert.ok(p.words().every(t => t.length * 10 <= 120)); assert.equal(p.words().join(' '), 'one two three four five six');
  assert.equal(h, p.words().length * 26);
  const q = pen(); paint.words(q.g, 'x'.repeat(40), 0, 0, { width: 100 }); assert.equal(q.words().join(''), 'x'.repeat(40));
});

test('paint: a graph maps there and back, names its lines, and never joins the two sides of a leap', () => {
  const p = pen(), m = paint.graph(p.g, { x: 50, y: 40, w: 600, h: 400, xs: [-5, 5], ys: [-4, 4], lines: [{ f: x => x / 2, label: 'half' }], dots: [[2, 1]] });
  const a = m.to(2, 1), back = m.from(a.x, a.y); assert.ok(Math.abs(back.x - 2) < 1e-9 && Math.abs(back.y - 1) < 1e-9);
  assert.ok(p.words().includes('half')); assert.ok(p.of('clip').length === 1);
  const jumps = f => {
    const q = pen(); paint.graph(q.g, { x: 0, y: 0, w: 600, h: 400, xs: [-5, 5.1], ys: [-4, 4], lines: [{ f }] });
    const from = q.got.findIndex(c => c[0] === 'clip'), to = q.got.findIndex((c, i) => i > from && c[0] === 'stroke');
    return q.got.slice(from, to).filter(c => c[0] === 'moveTo').length;
  };
  assert.equal(jumps(x => x * x), 1); assert.equal(jumps(x => 1000 * x), 1);  // steep is not a leap
  assert.equal(jumps(x => 1 / x), 2); assert.equal(jumps(Math.tan), 5); assert.equal(jumps(x => Math.sqrt(x)), 1);
  assert.equal(jumps(() => NaN), 0);
});

test('paint: everything draws, and nonsense does not throw', () => {
  for (const pose of ['stand', 'squat', 'plank', 'lunge', 'reach', 'sit', ['stand', 'squat', .5], 'nothing', ['x', 'y']]) { const p = pen(); paint.figure(p.g, { x: 100, y: 400, pose }); assert.equal(p.of('stroke').length - (pose === 'sit'), 5); }
  const p = pen(); paint.meter(p.g, 0, 0, 200, 30, .5, { label: 'Wet', good: [.4, .6] }); paint.ring(p.g, 50, 50, 40, .3, { label: '3' }); paint.arrow(p.g, 0, 0, 50, 50, { label: 'push' }); paint.grid(p.g, 0, 0, 100, 100, { step: 20 });
  assert.deepEqual(p.words(), ['Wet', '3', 'push']);
  for (const bad of [undefined, null, NaN, 'x']) { const g = pen().g; paint.panel(g, bad, bad, bad, bad, bad); paint.words(g, bad, bad, bad, bad); paint.arrow(g, bad, bad, 5, 5, bad); paint.meter(g, bad, bad, bad, bad, bad, bad); paint.ring(g, bad, bad, bad, bad, bad); paint.grid(g, bad, bad, bad, bad, bad); paint.graph(g, bad); paint.figure(g, bad); }
});

test('paint: a stick figure stands on its feet, and bends the way a body does', () => {
  const at = pose => { const j = paint.joints(pose); return { ...j, hip: j.back[0][1], neck: j.back[1][1] }; };
  for (const pose of ['stand', 'squat', 'lunge', 'reach', 'sit', ['stand', 'squat', .5]]) { const j = at(pose); assert.ok(j.head[1] > j.neck && j.neck > j.hip && j.hip > j.legs[0][2][1], `${pose}`); assert.ok(j.legs[0][2][1] < .2, `${pose} foot`); }
  const stand = at('stand'), half = at(['stand', 'squat', .5]), squat = at('squat');
  assert.ok(stand.hip > half.hip && half.hip > squat.hip); assert.ok(squat.legs[0][1][0] > squat.back[0][0], 'knees go forward');
  assert.ok(at('reach').arms[0][2][1] > at('reach').head[1], 'the hand is over the head');
  const plank = at('plank'); assert.ok(plank.neck < 1 && plank.neck > plank.hip && plank.arms[0][1][1] < .1, 'the elbows are on the floor');
});

test('flow: steps follow each other and finish once', () => {
  const got = [], live = { step: (i, k) => got.push(`${i} ${k}`), finish: s => got.push(`end ${s}`) }; let n = 0;
  const f = flow.steps(live, [{ enter: () => got.push('in'), done: () => n > 0 }, { done: () => n > 1 }]); f.summary = 'ok';
  assert.equal(f.check(), false); n = 1; assert.equal(f.check(), true); assert.equal(f.at, 1); n = 2; f.check(); f.check(); f.next();
  assert.deepEqual(got, ['0 now', 'in', '0 done', '1 now', '1 done', 'end ok']); assert.ok(f.over);
  // A broken step is not hidden: the check before the learner sees it has to find it.
  assert.throws(() => flow.steps(live, [{ done: () => nope.x }]).check(), /nope/);
});

test('flow: the quiz says right, wrong and why, and shows the score at the end', () => {
  let end = null;
  const q = flow.quiz({ w: 960, h: 540 }, [{ q: '2 + 2?', options: ['3', '4', '5'], answer: 1, why: 'Count it.' }, { q: 'Next?', options: ['a', 'b'], answer: 'b' }], { onEnd: (r, t) => { end = [r, t]; }, seed: 4 });
  const press = right => { q.draw(pen().g); const i = q.current.order.findIndex(o => (o === q.current.answer) === right), b = q.boxes[i]; return q.tap(b.x + 5, b.y + 5); };
  assert.equal(q.tap(-5, -5), null); assert.equal(press(true), true);
  const p = pen(); q.draw(p.g); assert.match(p.words().join(' '), /Right! Count it\. Tap to go on\./);
  assert.equal(q.tap(1, 1), 'next'); assert.equal(press(false), false);
  const w = pen(); q.draw(w.g); assert.match(w.words().join(' '), /Not this one/);
  q.tap(1, 1); assert.deepEqual(end, [1, 2]); const z = pen(); q.draw(z.g); assert.deepEqual(z.words(), ['1 of 2 right']);
  assert.throws(() => flow.quiz({}, [{ q: 'x', options: ['a'], answer: 3 }]), /not the number/);
});

test('flow: the timer', () => {
  const c = flow.timer(10); assert.equal(c.left(5), 10000); c.start(1000); assert.equal(c.left(4000), 7000); assert.equal(c.part(6000), .5);
  assert.ok(!c.over(10999)); assert.ok(c.over(11000)); c.start(0); c.stop(4000); assert.equal(c.left(9000), 6000);
});

function moon() {
  const ctx = {}; ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/recipes/orbit.js'), 'utf8'), ctx);
  const got = { steps: [], said: [], stat: {}, done: null }, buttons = {}; let frame, drag, t = 0, last;
  const live = { w: 960, h: 540, lib: { paint }, draw: f => { frame = f; }, drag: f => { drag = f; }, button: (n, f) => { buttons[n] = f; }, step: (i, k) => got.steps.push(`${i} ${k}`), say: s => got.said.push(s), stat: (n, v) => { got.stat[n] = v; }, play() {}, finish: s => { got.done = s; } };
  vm.runInNewContext(ctx.Recipes[0].plan.code, { live });
  const run = s => { for (let i = 0; i < s * 30; i++) { t += 1000 / 30; last = pen(); frame(last.g, t); } return last.words().join(' '); };
  const push = (dx, dy = 0) => { drag({ x: 480, y: 148, state: 'down' }); if (dx || dy) drag({ x: 480 + dx, y: 148 + dy, state: 'move' }); drag({ x: 480 + dx, y: 148 + dy, state: 'up' }); return run(26); };
  return { got, buttons, run, push, drag };
}

test('moon: every step can be reached by hand, and each miss says what to change', () => {
  const m = moon(); assert.match(m.run(1), /Tap me/);
  assert.match(m.push(130), /First see it fall/); assert.deepEqual(m.got.steps, ['0 now']);
  assert.match(m.push(0), /Crash/); assert.equal(m.got.steps.at(-1), '1 now');
  assert.match(m.push(60), /too soft/); assert.match(m.push(60, 60), /Aim flatter/); assert.match(m.push(0), /Pull further/);
  assert.match(m.push(250), /too hard/);
  assert.match(m.push(-115), /One full lap/); assert.equal(m.got.steps.at(-1), '2 now');  // either way round counts
  assert.match(m.push(155), /softer/); assert.match(m.push(110), /harder/);
  assert.match(m.push(133), /round orbit/); assert.equal(m.got.steps.at(-1), '3 now');
  assert.match(m.push(160), /not enough/); assert.match(m.push(200), /got away/);
  assert.match(m.got.done, /10 launches|11 launches/); assert.equal(m.got.steps.at(-1), '3 done');
  assert.match(m.push(130), /Play on/);  // playing on after the end does not break it
});

test('moon: "Show me" shows each step but does not count, and a round orbit really is round', () => {
  const m = moon();
  for (const [push, want] of [[0, /Now you do it/], [-115, /Now you do it/], [130, /Now you do it/]]) { const was = m.got.steps.length; m.buttons['Show me'](); assert.match(m.run(26), want); assert.equal(m.got.steps.length, was); m.push(push); assert.ok(m.got.steps.length > was); }
  assert.equal(m.got.stat.Closest, 130); assert.equal(m.got.stat.Farthest, 130);
  m.buttons['Show me'](); m.run(1); m.buttons['New try'](); assert.match(m.run(1), /Pull me/);
  m.drag({ x: 20, y: 500, state: 'down' }); assert.match(m.run(.1), /Start on the pink moon/); m.drag(null); m.drag({});
});
