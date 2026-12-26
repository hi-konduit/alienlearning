"""The Live Lab in a real browser: the walls around widget code, the coach's screens and the recipes.
The server routes and devices.js are the real ones, the AI is tests/fake_ai.py and the camera and microphone are
Chromium's own pretend ones. Skipped where Playwright and its browser are not installed."""
import base64, json, os, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import test_server  # sets the test folders before the server is imported
from test_server import server
from fake_ai import Fake, DRAWING
from test_devices import GADGETS

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

URL = f"http://localhost:{server.PORT}"
ROOT = Path(__file__).resolve().parent.parent
MEDIA = Path(os.environ.get("ALIEN_MEDIA", Path.home() / "work/night/lab/media"))  # freely licensed videos, when they are there
ENGINE = Path(os.environ.get("ALIEN_VISION", Path.home() / "work/night/lab/run-c/engine"))  # where tools/get_vision.py put the tracker
START = "if (window === top && !localStorage.alien) localStorage.alien = JSON.stringify({ sound: false, progress: {}, mine: [], me: { ways: {}, misses: [], likes: '' } })"


class Tripwire(BaseHTTPRequestHandler):
    """Another site. Nothing a widget does may ever reach it."""
    hits = []

    def do_GET(self):
        self.hits.append(self.path)
        self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "text/javascript"); self.end_headers()
        self.wfile.write(b"self.GOT = 1")

    do_POST = do_GET

    def log_message(self, *a):
        pass


@unittest.skipUnless(sync_playwright, "Playwright is not installed")
class Lab(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.play = sync_playwright().start()
        cls.video = None
        try:
            cls.browser = cls.launch()
        except Exception:
            cls.play.stop()
            raise unittest.SkipTest("Playwright has no browser here")
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
        cls.wire = ThreadingHTTPServer(("127.0.0.1", 0), Tripwire)
        for s in (cls.s, cls.wire):
            threading.Thread(target=s.serve_forever, daemon=True).start()
        cls.away = f"127.0.0.1:{cls.wire.server_address[1]}"

    @classmethod
    def launch(cls, video=None, fake=True):
        args = ["--no-sandbox", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"]
        if fake:
            args.append("--use-fake-ui-for-media-stream")
        if video:
            args.append(f"--use-file-for-fake-video-capture={video}")
        return cls.play.chromium.launch(args=args)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.play.stop()
        for s in (cls.s, cls.wire):
            s.shutdown(); s.server_close()

    def setUp(self):
        Tripwire.hits.clear()

    def ai(self):
        """The fake AI, set up in the app as the learner would."""
        ai = Fake()
        ai.__enter__(); self.addCleanup(ai.__exit__, None, None, None)
        p = mock.patch.dict(server.provider.PRESETS["ollama"], base=ai.url); p.start(); self.addCleanup(p.stop)
        server.set_provider({"preset": "ollama", "model": "fake-small"})
        self.addCleanup(lambda: server.provider.FILE.unlink(missing_ok=True))
        return ai

    def open(self, phone=False, browser=None, permissions=("camera", "microphone", "midi"), script="", strict=True):
        c = (browser or self.browser).new_context(viewport={"width": 390, "height": 844} if phone else {"width": 1280, "height": 720}, permissions=list(permissions))
        self.addCleanup(c.close)
        c.add_init_script(START)
        if script:
            c.add_init_script(script)
        p = c.new_page(); p.set_default_timeout(15000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        if strict:
            self.addCleanup(lambda: self.assertEqual(errors, []))
        p.route(lambda u: not u.startswith(URL) and self.away not in u, lambda r: r.abort())
        with p.expect_response(URL + "/api/status"):
            p.goto(URL)
        return p

    def until(self, p, expression, timeout=15):
        """Like wait_for_function, which the page's policy refuses: it needs eval."""
        end = time.time() + timeout
        while not p.evaluate(expression):
            self.assertLess(time.time(), end, f"never true: {expression}")
            p.wait_for_timeout(100)

    # ---------- the walls ----------
    def run_widget(self, p, code, streams=None, libs=()):
        """Opens a stage with this code and keeps what it says in window.got."""
        p.evaluate("""([code, streams, libs]) => {
            window.stage?.stop(); document.querySelector('#box')?.remove();
            const box = document.body.appendChild(document.createElement('div')); box.id = 'box';
            const got = window.got = { say: [], stat: {}, button: [], step: [], finish: null, error: [], dead: null };
            window.stage = Stage.open(box, { code, libs, steps: [{}, {}], needs: [{ streams }] }, {
              say: w => got.say.push(w), stat: (n, v) => got.stat[n] = v, button: (n, on) => got.button.push([n, on]), step: (i, s) => got.step.push([i, s]),
              finish: s => got.finish = s, error: t => got.error.push(t), dead: why => got.dead = why });
        }""", [code, streams or {}, list(libs)])

    def test_widget_code_can_not_get_out(self):
        p = self.open(script="if (window === top) localStorage.secret = 'keep'")
        p.wait_for_load_state("networkidle")  # the app's own first questions are over
        asked = []
        p.context.on("requestfinished", lambda r: asked.append(r.url))  # a request the policy stops never finishes
        code = """
        const out = [], http = 'http://%s/', t = async (name, fn) => { try { const v = await fn(); if (v !== undefined && v !== null) out.push(name + ':' + String(v).slice(0, 20)); } catch (e) {} };
        await t('fetch', () => fetch(http + 'f'));
        await t('api', () => fetch('/api/status'));
        await t('xhr', () => new XMLHttpRequest());
        await t('socket', () => new WebSocket('ws://%s/w'));
        await t('events', () => new EventSource(http + 'e'));
        await t('rtc', () => new RTCPeerConnection());
        await t('scripts', () => { importScripts(http + 'i'); return 'ran'; });
        await t('import', async () => { await import(http + 'm'); return 'ran'; });
        await t('own-import', async () => { await import('%s/coach.js'); return 'ran'; });
        await t('idb', () => indexedDB.open('x'));
        await t('caches', () => caches.open('x'));
        await t('local', () => localStorage.getItem('secret'));
        await t('cookie', () => document.cookie);
        await t('parent', () => parent.document.title);
        await t('top', () => top.location.href);
        await t('window', () => window.location.href);
        await t('worker', () => new Worker(URL.createObjectURL(new Blob(['fetch("' + http + 'n")']))));
        await t('shared', () => new SharedWorker(URL.createObjectURL(new Blob(['1']))));
        await t('channel', () => new BroadcastChannel('x'));
        await t('post', () => postMessage({ type: 'finish', summary: 'forged' }));
        await t('image', async () => { const i = await createImageBitmap(await (await fetch(http + 'p')).blob()); return 'got'; });
        await t('font', async () => { await new FontFace('x', 'url(' + http + 'o)').load(); return 'got'; });
        setTimeout(() => live.finish('[' + out.join(' ') + ']'), 500);
        """ % (self.away, self.away, URL)
        self.run_widget(p, code)
        self.until(p, "got.finish !== null")
        self.assertEqual(p.evaluate("got.finish"), "[]")
        self.assertEqual(Tripwire.hits, [])
        self.assertEqual([u for u in asked if self.away in u or "/api/" in u], [])

    def test_the_policy_holds_even_without_the_second_lock(self):
        """Code run straight in the stage page, as if the worker's missing names were no help at all."""
        p = self.open()
        self.run_widget(p, "live.say('here')")
        self.until(p, "got.say.length")
        frame = next(f for f in p.frames if f.url.endswith("stage.html"))
        out = frame.evaluate("""async away => {
            const no = async fn => { try { await fn(); return 'got'; } catch { return 'no'; } };
            const inWorker = () => new Promise(done => {
              const w = new Worker(URL.createObjectURL(new Blob([`(async () => { const out = [];
                for (const fn of [() => fetch('http://${away}/a'), () => fetch('/api/status'), async () => importScripts('http://${away}/b'), async () => import('http://${away}/c')])
                  { try { await fn(); out.push('got'); } catch { out.push('no'); } }
                try { const s = new WebSocket('ws://${away}/d'); s.onopen = () => postMessage([...out, 'got']); s.onerror = () => postMessage([...out, 'no']); } catch { postMessage([...out, 'no']); }
              })()`], { type: 'text/javascript' })));
              w.onmessage = e => done(e.data);
            });
            return { fetch: await no(() => fetch('http://' + away + '/f')), own: await no(() => fetch('/api/status')),
              local: await no(() => localStorage.length), parent: await no(() => parent.document.title),
              img: await no(() => new Promise((ok, bad) => { const i = new Image(); i.onload = ok; i.onerror = bad; i.src = 'http://' + away + '/g'; })),
              worker: await inWorker() };
        }""", self.away)
        self.assertEqual(out, {"fetch": "no", "own": "no", "local": "no", "parent": "no", "img": "no", "worker": ["no"] * 5})
        self.assertEqual(Tripwire.hits, [])

    def test_the_frame_can_not_be_steered_to_another_site(self):
        p = self.open()
        self.run_widget(p, "live.say('here')")
        self.until(p, "got.say.length")
        frame = next(f for f in p.frames if f.url.endswith("stage.html"))
        frame.evaluate("away => { setTimeout(() => { try { top.location = 'http://' + away + '/top'; } catch {} open('http://' + away + '/pop'); location.href = 'http://' + away + '/steer'; }, 0); }", self.away)
        p.wait_for_timeout(1500)
        self.assertEqual(Tripwire.hits, [])
        self.assertTrue(p.url.startswith(URL))
        self.assertEqual(len(p.context.pages), 1)
        # Even a page of our own in the frame is not the stage any more: it is ended.
        self.run_widget(p, "live.say('again')")
        self.until(p, "got.say.length")
        next(f for f in p.frames if f.url.endswith("stage.html")).evaluate("() => { setTimeout(() => location.href = 'icon.svg', 0); }")
        self.until(p, "got.dead === 'left'")
        self.assertEqual(p.locator("iframe").count(), 0)

    def test_a_loop_without_end_is_ended_and_the_page_stays_quick(self):
        p = self.open()
        for code in ("while (true) {}", "live.button('Freeze', () => { for (;;) live.say('a' + Math.random()); }); live.say('ready')"):
            self.run_widget(p, code)
            if "Freeze" in code:
                self.until(p, "got.button.length")
                p.evaluate("stage.press('Freeze')")
            started = time.time()
            self.assertEqual(p.evaluate("1 + 1"), 2)
            self.assertLess(time.time() - started, 1)
            self.until(p, "got.dead === 'frozen'", 14)
            self.assertEqual(p.locator("iframe").count(), 0)

    def test_too_many_and_too_big_messages(self):
        p = self.open()
        self.run_widget(p, """let n = 0;
            setInterval(() => { for (let i = 0; i < 500; i++) { n++; live.say('word ' + n); live.stat('s' + i, n); live.button('b' + i, () => 1); live.step(9 + i, 'now'); } }, 10);
            live.draw(g => g.fillRect(0, 0, 10, 10));""")
        p.wait_for_timeout(2500)
        got = p.evaluate("got")
        self.assertIsNone(got["dead"])
        self.assertLessEqual(len(got["say"]), 1)
        self.assertLessEqual(len(got["stat"]), 4)
        self.assertLessEqual(len(got["button"]), 4)
        self.assertEqual(got["step"], [])
        self.run_widget(p, "const big = 'x'.repeat(2e7); live.say(big); live.stat(big, big); live.button(big, () => 1); live.finish(big);")
        self.until(p, "got.finish !== null")
        got = p.evaluate("got")
        self.assertEqual((len(got["say"][0]), len(got["finish"]), [len(k) for k in got["stat"]], len(got["button"][0][0])), (160, 500, [24], 30))
        # A stage page that floods the app is ended.
        self.run_widget(p, "live.say('here')")
        self.until(p, "got.say.length")
        next(f for f in p.frames if f.url.endswith("stage.html")).evaluate("() => { for (let i = 0; i < 1000; i++) parent.postMessage({ type: 'error', text: 'x' }, '*'); }")
        self.until(p, "got.dead === 'flood'")

    def test_the_newest_line_waits_its_turn(self):
        p = self.open()
        self.run_widget(p, "live.say('one'); live.say('two'); live.say('three');")
        self.until(p, "got.say.length === 2")
        self.assertEqual(p.evaluate("got.say"), ["one", "three"])

    def test_wrong_types_do_no_harm(self):
        p = self.open()
        self.run_widget(p, """
            const bad = { toString() { throw new Error('no'); } };
            for (const v of [undefined, null, 5, {}, [], bad, NaN, Symbol('s'), () => 1]) {
              for (const f of [() => live.say(v), () => live.step(v, v), () => live.stat(v, v), () => live.button(v, v), () => live.on(v, v), () => live.draw(v), () => live.tap(v), () => live.look(v).catch(() => 0), () => live.finish(v)]) { try { f(); } catch (e) {} }
            }
            setTimeout(() => live.finish('still here'), 1200);""")
        self.until(p, "got.finish === 'still here'")
        frame = next(f for f in p.frames if f.url.endswith("stage.html"))
        frame.evaluate("""() => { for (const m of [null, 5, 'x', [], {}, { type: 'say' }, { type: 'say', text: {} }, { type: 'step', i: '0', state: 'done' }, { type: 'stat', name: 1, value: {} },
            { type: 'button', name: {} }, { type: 'look', id: 'a' }, { type: 'finish', summary: 7 }, { type: 'error', text: [] }, { type: 'pong', n: 'no' }]) parent.postMessage(m, '*'); }""")
        p.wait_for_timeout(300)
        got = p.evaluate("got")
        self.assertIsNone(got["dead"])
        self.assertEqual((got["step"], got["finish"]), ([], "still here"))

    def test_html_in_texts_stays_text(self):
        p = self.open()
        nasty = "<img src=x onerror=PWN=1>"
        p.evaluate("""nasty => { Coach.live({ title: nasty, needs: [], safety: nasty, steps: [{ title: nasty, do: nasty, say: nasty }, { title: 'b', do: 'c' }],
            code: `const n = ${JSON.stringify(nasty)}; live.stat(n, n); live.button(n, () => live.finish(n)); setTimeout(() => live.say(n + '2'), 3200);` }); }""", nasty)
        p.wait_for_selector(".stats b")
        p.wait_for_selector(".says:has-text('2')")
        self.assertEqual(p.locator(".lab img").count(), 0)
        self.assertEqual(p.inner_text(".stats b"), nasty[:24])
        p.click(".widget-buttons button")
        p.wait_for_selector("#sum")
        self.assertEqual(p.inner_text("#sum"), nasty)
        self.assertEqual(p.locator("main img").count(), 0)
        self.assertIsNone(p.evaluate("window.PWN ?? null"))

    def test_a_frozen_widget_in_the_lesson_can_be_tried_again(self):
        p = self.open()
        p.evaluate("""() => Coach.live({ title: 'Stuck', needs: [], steps: [{ title: 'a', do: 'b' }, { title: 'c', do: 'd' }], code: "live.button('Freeze', () => { while (true) {} });" })""")
        p.click("text=Freeze")
        p.wait_for_selector(".stopped:has-text('froze')")
        p.click(".checklist li >> nth=0 >> button")
        p.click(".stopped button")
        p.wait_for_selector(".widget-buttons >> text=Freeze")
        p.click("#stop")
        p.wait_for_selector("text=Steps ticked: 1 of 2")

    def test_end_words_match_progress(self):
        p = self.open()
        def start(code="live.say('hi')"):
            p.evaluate("code => Coach.live({ title: 'T', needs: [], steps: [{ title: 'a', do: 'b' }, { title: 'c', do: 'd' }, { title: 'e', do: 'f' }], code })", code)
        start(); p.click("#stop"); p.wait_for_selector(".talk .line")
        self.assertEqual(p.inner_text(".talk .line"), "Stopped early. No problem, come back any time.")
        self.assertFalse(p.evaluate("document.body.classList.contains('party')"))
        start(); p.locator(".checklist li button").nth(0).click(); p.click("#stop")
        self.assertIn("1 of 3", p.inner_text(".talk .line")); self.assertIn("go on", p.inner_text(".talk .line"))
        self.assertFalse(p.evaluate("document.body.classList.contains('party')"))
        start()
        for i in range(3):
            p.locator(".checklist li button").nth(i).click()
        p.click("#stop"); p.wait_for_selector(".talk .line")
        self.assertEqual(p.inner_text(".talk .line"), "Nice work, Earthling!")
        self.assertTrue(p.evaluate("document.body.classList.contains('party')"))
        start("setTimeout(() => live.finish('done'), 100)")
        p.wait_for_selector(".talk .line:has-text('Nice work')")
        self.assertTrue(p.evaluate("document.body.classList.contains('party')"))

    def test_end_screen_says_who_ticked_each_step(self):
        p = self.open()
        def start(needs, code):
            p.evaluate("() => Coach.leave()")
            p.evaluate("""([needs, code]) => Coach.live({ title: 'T', needs, backdrop: null, steps: [{ title: 'a', do: 'b' }, { title: 'c', do: 'd' }, { title: 'e', do: 'f' }], code })""", [needs, code])
        # A device is on, but the widget never ticked anything: hand ticks are not called device checks.
        # A camera stream that never arrives here: the widget never ticks anything, so hand ticks are not called device checks.
        plan = {"title": "T", "needs": [{"kind": "camera", "streams": {"camera.pose": {}}, "must": True}], "steps": [{}, {}, {}], "code": "live.say('hi')"}
        p.evaluate("plan => { tab = 'lab'; Coach.setup(plan); }", plan)
        self.connect(p, "camera"); p.click("#start"); p.wait_for_selector(".lab iframe")
        for i in range(3):
            p.locator(".checklist li button").nth(i).click()
        p.click("#stop"); p.wait_for_selector("#again")
        items = p.locator(".can li")
        self.assertEqual(items.count(), 3)
        for i in range(3):
            self.assertIn("you ticked this", items.nth(i).inner_text())
        self.assertIn("No step was checked by a device", p.inner_text(".end-note"))
        self.assertNotIn("picked up", p.inner_text(".end-note"))
        self.assertEqual(p.inner_text(".talk .line"), "Nice work, Earthling!")
        # Undo takes the tick and who made it away; the widget tick is named as the widget's.
        start([], "live.step(0, 'done'); live.step(1, 'done');")
        p.wait_for_selector(".checklist li.done")
        p.locator(".checklist li button").nth(1).click()  # undo step 1
        p.locator(".checklist li button").nth(2).click()  # tick step 2 by hand
        p.click("#stop"); p.wait_for_selector("#again")
        self.assertIn("you ticked this", items.nth(2).inner_text())
        self.assertIn("(not yet)", items.nth(1).inner_text())
        self.assertNotIn("ticked this", items.nth(1).inner_text())
        self.assertIn("the widget ticked this", items.nth(0).inner_text())
        self.assertIn("No device was on", p.inner_text(".end-note"))
        # The same holds when the plan only asks for live.look and has no streams.
        start([{"kind": "camera", "streams": {}, "must": True}], "live.step(1, 'done');")
        p.wait_for_selector(".checklist li.done")
        p.locator(".checklist li button").nth(0).click()
        p.click("#stop"); p.wait_for_selector("#again")
        self.assertIn("you ticked this", items.nth(0).inner_text())
        self.assertIn("the widget ticked this", items.nth(1).inner_text())
        self.assertIn("No device was on", p.inner_text(".end-note"))

    def test_live_bar_shows_the_last_clear_thing_heard(self):
        p = self.open(script="window.opened = { asks: [] };" + GADGETS)
        plan = {"title": "T", "backdrop": None, "steps": [{}, {}, {}], "code": "live.say('hi')", "needs": [
            {"kind": "camera", "streams": {"camera.pose": {}, "camera.hands": {}}, "must": True},
            {"kind": "mic", "streams": {"mic.pitch": {}, "mic.onset": {}}, "must": True},
            {"kind": "midi", "streams": {"midi.note": {}}, "must": True},
            {"kind": "serial", "streams": {"serial.line": {}}, "must": True},
            {"kind": "gamepad", "streams": {"gamepad.state": {}}, "must": True}]}
        p.evaluate("gear.pad([0, 0, 0, 0], [0, 0])")
        p.evaluate("plan => { tab = 'lab'; Coach.setup(plan); }", plan)
        p.wait_for_selector(".need[data-kind=gamepad] button:not(:disabled)")
        for kind in ("camera", "mic", "midi", "serial", "gamepad"):
            self.connect(p, kind)
        p.evaluate("""() => { window.subs = {}; const orig = Devices.listen; Devices.listen = (s, o, fn) => { subs[s] = fn; return orig.call(Devices, s, o, fn); }; }""")
        p.click("#start"); p.wait_for_selector(".lab iframe")
        p.evaluate("Devices.stop('mic'); Devices.stop('camera')")
        heard = p.locator(".heard")
        self.assertEqual(p.get_attribute(".heard", "aria-live"), None)
        self.assertEqual(p.get_attribute(".heard", "aria-hidden"), "true")
        before = p.evaluate("(() => { const b = document.querySelector('.livebar').getBoundingClientRect(), s = document.querySelector('#stop').getBoundingClientRect(); return [b.top, b.height, s.left, s.top]; })()")
        p.evaluate("gear.play(0, [0x90, 62, 90])")
        p.wait_for_selector(".heard:has-text('heard D4')")
        after = p.evaluate("(() => { const b = document.querySelector('.livebar').getBoundingClientRect(), s = document.querySelector('#stop').getBoundingClientRect(); return [b.top, b.height, s.left, s.top]; })()")
        self.assertEqual(after, before)
        p.evaluate("subs['mic.pitch']({ stream: 'mic.pitch', hz: 440, note: 'A4', clarity: .95, t: 1 })")
        p.wait_for_selector(".heard:has-text('heard A4')")
        p.evaluate("subs['mic.pitch']({ stream: 'mic.pitch', hz: null, note: null, clarity: 0, t: 2 })")
        p.wait_for_timeout(400); self.assertIn("heard A4", heard.inner_text())
        p.evaluate("subs['mic.onset']({ stream: 'mic.onset', strength: .8, t: 3 })")
        p.wait_for_selector(".heard:has-text('heard a clap or hit')")
        p.evaluate("gear.send('45\\n')")
        p.wait_for_selector(".heard:has-text('got 45')")
        p.evaluate("gear.pad([0, 0, 1, 0], [0, 0])")
        p.wait_for_selector(".heard:has-text('button 3')")
        p.evaluate("subs['camera.pose']({ stream: 'camera.pose', points: { nose: { x: .5, y: .5, z: 0, v: 1 } }, angles: {}, t: 4 })")
        p.wait_for_selector(".heard:has-text('I see you')")
        p.evaluate("subs['camera.hands']({ stream: 'camera.hands', hands: [{ side: 'left', points: [], fingers: {} }], t: 5 })")
        p.wait_for_selector(".heard:has-text('I see a hand')")
        # A long serial line is cut and stays text.
        p.evaluate("gear.send('<img src=x onerror=PWN=1>' + 'x'.repeat(60) + '\\n')")
        p.wait_for_selector(".heard:has-text('got <img')")
        self.assertTrue(heard.inner_text().startswith("got <img")); self.assertLessEqual(len(heard.inner_text()), 24)
        self.assertEqual(p.locator(".heard img").count(), 0); self.assertIsNone(p.evaluate("window.PWN ?? null"))
        # At most about 4 changes a second, from whatever the widget code does.
        p.evaluate("""async () => { window.changes = 0; new MutationObserver(() => changes++).observe(document.querySelector('.heard'), { childList: true, subtree: true, characterData: true });
            for (let i = 0; i < 20; i++) { subs['serial.line']({ stream: 'serial.line', text: String(i), numbers: [i], t: i }); await new Promise(r => setTimeout(r, 20)); } }""")
        p.wait_for_timeout(400)
        self.assertGreater(p.evaluate("changes"), 0); self.assertLessEqual(p.evaluate("changes"), 5)
        # After some seconds without a hand, it says so.
        p.evaluate("subs['camera.hands']({ stream: 'camera.hands', hands: [], t: 6 })")
        p.wait_for_selector(".heard:has-text(\"I can't see a hand yet\")", timeout=6000)

    def test_a_device_problem_is_said_once(self):
        spy = """window.report = null; { const orig = Devices.on; window.fire = (kind, type, message) => report({ kind, type, message });
            Devices.on = (name, fn) => { if (name === 'change') window.report = fn; return orig(name, fn); }; }"""
        p = self.open(); p.evaluate(spy)
        def start(kind, stream):
            p.evaluate("([kind, stream]) => { tab = 'lab'; Coach.setup({ title: 'T', backdrop: null, steps: [{}, {}], code: \"live.say('hi')\", needs: [{ kind, streams: { [stream]: {} }, must: true }] }); }", [kind, stream])
            p.wait_for_selector(".need button:not(:disabled)")
            p.click(".need >> text=Connect"); p.wait_for_selector(".need.on")
            p.click("#start"); p.wait_for_selector(".lab iframe")
        # The tracker cannot start: two problem reports and a permission report, all the same words.
        start("camera", "camera.pose"); p.wait_for_selector(".lab iframe")
        msg = "The body and hand tracker could not start in this browser. The rest of the camera works."
        for type_ in ("problem", "problem", "permission"):
            p.evaluate("([type, m]) => fire('camera', type, m)", [type_, msg])
        p.wait_for_timeout(200)
        self.assertEqual(p.inner_text(".trouble"), msg)
        self.assertEqual(p.locator("main").inner_text().count(msg[:40]), 1)
        p.evaluate("Coach.leave()")
        # A microphone pulled out in the middle: the same words once, and what to do next.
        start("mic", "mic.level"); p.wait_for_selector(".lab iframe")
        out = "The microphone was unplugged. Plug it back in, then press Connect."
        p.evaluate("m => fire('mic', 'unplugged', m)", out)
        self.assertEqual(p.locator("main").inner_text().count(out), 1)
        self.assertEqual(p.inner_text(".trouble"), f"{out} Then press Stop and start again.")
        # The tracker text says what the learner can do.
        src = (ROOT / "app/devices.js").read_text()
        self.assertIn("The numbers can’t be checked here, so tick the steps yourself. Or try Chrome or Edge with graphics turned on.", src)

    # ---------- the normal app under the new page policy ----------
    def test_the_app_still_works_under_its_policy(self):
        p = self.open(script="""window.blocked = []; addEventListener('securitypolicyviolation', e => blocked.push(e.violatedDirective + ' ' + e.blockedURI));""")
        with p.expect_response(URL + "/") as r:
            p.reload()
        self.assertIn("default-src 'self'", r.value.headers["content-security-policy"])
        self.assertNotIn("unsafe-eval'", r.value.headers["content-security-policy"].replace("wasm-unsafe-eval'", ""))
        p.evaluate("tab = 'roux'; home()")
        p.wait_for_selector(".course svg")
        p.evaluate("teach(Roux.lessons[0], 0)")
        p.wait_for_selector("#did")
        p.evaluate("""async () => {
            const load = (tag, src) => new Promise((ok, no) => { const e = document.createElement(tag); e.onload = e.onloadeddata = e.oncanplaythrough = ok; e.onerror = no; e.src = src; document.body.append(e); });
            // a drawing is a data: picture; voice and clips come as blob: and data: addresses
            await load('img', 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'));
            const wav = new Uint8Array(44 + 800), v = new DataView(wav.buffer), s = (at, t) => [...t].forEach((c, i) => wav[at + i] = c.charCodeAt(0));
            s(0, 'RIFF'); v.setUint32(4, 836, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, 800, true);
            await load('audio', URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            const video = document.createElement('video'); video.muted = true; video.srcObject = stream; document.body.append(video); await video.play(); stream.getTracks().forEach(t => t.stop());
            const f = document.createElement('iframe'); f.src = 'https://www.youtube.com/embed/abcdefghijk'; document.body.append(f);
        }""")
        p.wait_for_timeout(500)
        self.assertEqual(p.evaluate("blocked"), [])

    # ---------- the coach, with the real server and a pretend AI ----------
    def to_lab(self, p, goal=None):
        p.click("nav.teeth >> text=Live Lab")
        if goal is not None:
            p.fill("#labgo input", goal); p.click("#labgo button")

    def connect(self, p, kind):
        p.click(f".need[data-kind={kind}] >> text=Connect")
        try:
            p.wait_for_selector(f".need[data-kind={kind}].on")
        except Exception:
            self.fail(f"{kind} did not connect: {p.inner_text('#needs')}")

    def test_a_goal_becomes_a_lesson_that_looks_and_stops(self):
        ai = self.ai()
        p = self.open()
        self.to_lab(p, "draw faces")
        p.wait_for_selector("#start")
        self.assertTrue(p.is_disabled("#start"))
        self.assertEqual(p.evaluate("Devices.connected('camera')"), None)  # nothing opens without a click
        self.connect(p, "camera")
        p.wait_for_selector(".livesign")
        p.click("#start")
        p.wait_for_selector(".lab .livesign")
        p.click(".widget-buttons button")
        p.wait_for_selector(".ask-look:has-text('May I send a picture')")
        self.assertEqual(len(ai.requests), 2)  # the save test and the plan: no picture yet
        p.click(".ask-look [data-y]")
        p.wait_for_selector(".says:has-text('egg is a great start')")
        self.assertIn("data:image/jpeg", json.dumps(ai.requests[-1]["body"]))
        p.evaluate("window.cam = Devices.connected('camera').video.srcObject.getVideoTracks()[0]")
        p.click("#stop")
        p.wait_for_selector("text=Everything is off now")
        self.assertEqual(p.evaluate("[cam.readyState, Devices.connected('camera'), document.querySelectorAll('iframe').length]"), ["ended", None, 0])

    def plan_with(self, code, **more):
        return {**DRAWING, "needs": [{"kind": "mic", "streams": {"mic.level": {}}, "why": "to hear", "must": True}], "backdrop": None, "code": code, **more}

    def test_broken_code_gets_one_repair(self):
        ai = self.ai()
        p = self.open()
        ai.replies += [self.plan_with("nope();"), self.plan_with("live.button('Fixed', () => 1); live.draw(g => { g.fillStyle = '#fff'; g.fillRect(9, 9, 90, 90); });")]
        self.to_lab(p, "hum")
        p.wait_for_selector("#start")
        self.assertIn("nope is not defined", json.dumps(ai.requests[-1]["body"]))
        self.connect(p, "mic"); p.click("#start")
        p.wait_for_selector(".widget-buttons >> text=Fixed")

    def test_code_that_stays_broken_gives_plain_numbers(self):
        ai = self.ai()
        p = self.open()
        ai.replies += [self.plan_with("while (true) {}"), self.plan_with("syntax error (")]
        self.to_lab(p, "hum")
        p.wait_for_selector(".warn:has-text('could not get my own widget to work')", timeout=30000)
        self.connect(p, "mic"); p.click("#start")
        p.wait_for_selector(".numbers dd:has-text('rms')")
        self.assertEqual(len(ai.requests), 3)

    # ---------- the check before a learner sees a widget ----------
    BOX = "live.draw(g => { g.fillStyle = '#fff'; g.fillRect(9, 9, 200, 90); });"

    def check(self, p, plans):
        """Tries these plans, five at a time, and gives what the check said about each."""
        full = [{"steps": [{}] * 3, "needs": [], "libs": [], "backdrop": None, **x} for x in plans]
        return p.evaluate("""async plans => { const out = []; for (let i = 0; i < plans.length; i += 5) out.push(...await Promise.all(plans.slice(i, i + 5).map(x => Stage.tryOut(x)))); return out; }""", full)

    def test_the_check_finds_what_is_broken(self):
        p = self.open()
        mic = [{"kind": "mic", "streams": {"mic.pitch": {}}}]
        cases = [
            ("nothing at all", "", None, "stayed blank"),
            ("words but no picture", "live.say('hi'); live.button('Go', () => 1);", None, "stayed blank"),
            ("one flat colour", "live.draw(g => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 960, 540); });", None, "stayed blank"),
            ("dark on dark", "live.draw(g => { g.fillStyle = '#0d1a08'; g.fillRect(9, 9, 400, 200); });", None, "stayed blank"),
            ("a throw at the start", "nope();", None, "nope is not defined"),
            ("a throw in draw", "live.draw(() => { null.x; });", None, "null"),
            ("bad grammar", "let let = (", None, ""),
            ("a throw after a button", self.BOX + "live.button('Go on', () => { missing.next(); });", None, 'After a press on the button "Go on": missing is not defined'),
            ("a throw after a tap", self.BOX + "live.tap(() => { gone(); });", None, "After a tap on the picture: gone is not defined"),
            ("a throw in a drag", self.BOX + "live.drag(e => { if (e.state === 'up') gone(); });", None, "gone is not defined"),
            ("a throw after typing", self.BOX + "live.type('Name', t => { gone(t); });", None, "After typing in the text box: gone"),
            ("a throw when the note is not clear", self.BOX + "live.on('mic.pitch', e => { e.note.length; });", mic, "When a device sends an empty event"),
            ("a promise that fails", self.BOX + "(async () => { await 1; gone(); })();", None, "gone is not defined"),
            ("a step that is not there", self.BOX + "live.step(3, 'now');", None, "live.step(3) but the plan has 3 steps"),
            ("a step state that is not there", self.BOX + "live.step(0, 'finished');", None, "takes 'now' or 'done'"),
            ("a stream nobody asked for", self.BOX + "live.on('midi.note', () => 1);", mic, "live.on('midi.note') gets nothing"),
            ("a fifth button", self.BOX + "'abcde'.split('').forEach(b => live.button(b, () => 1));", None, "fifth button"),
            ("a sound that is no sound", self.BOX + "live.play('H9');", None, "live.play got notes"),
            ("a loop without end", self.BOX + "setTimeout(() => { while (true) {} }, 300);", None, "froze"),
        ]
        for (name, _, _, says), got in zip(cases, self.check(p, [{"code": code, "needs": needs or []} for _, code, needs, _ in cases])):
            with self.subTest(name):
                self.assertFalse(got["ok"], name)
                self.assertIn(says, got["error"])
        self.assertEqual(p.evaluate("document.querySelectorAll('iframe, .stage-try').length"), 0)

    def test_the_check_lets_good_widgets_through(self):
        p = self.open()
        cases = [
            ("a picture", self.BOX, {}),
            ("a thin line", "live.draw(g => { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(9, 9); g.lineTo(900, 400); g.stroke(); });", {}),
            ("a picture that comes a second late", "setTimeout(() => {" + self.BOX + "}, 1000);", {}),
            ("only words over the camera", "live.say('hi');", {"backdrop": "camera"}),
            ("everything at once", self.BOX + "live.step(2, 'done'); live.tap(() => 1); live.drag(() => 1); live.type('Name', () => live.type(null)); live.play(['C4', 'E4'], { kind: 'soft' }); live.play('kick', { at: 1 }); live.button('Look', async () => { const r = await live.look('ok?'); live.say(r.see); });", {}),
        ]
        for (name, _, _), got in zip(cases, self.check(p, [{"code": code, **more} for _, code, more in cases])):
            with self.subTest(name):
                self.assertEqual(got, {"ok": True})

    def test_every_ready_recipe_passes_the_check(self):
        p = self.open()
        got = p.evaluate("async () => Object.fromEntries(await Promise.all(Recipes.map(async r => [r.id, await Stage.tryOut(r.plan)])))")
        self.assertGreaterEqual(len(got), 8)
        self.assertEqual({k: v for k, v in got.items() if not v["ok"]}, {})

    def test_a_widget_that_stays_broken_is_said_and_can_be_built_again(self):
        ai = self.ai()
        p = self.open()
        steps = {"needs": []}
        ai.replies += [self.plan_with("live.say('hi');", **steps), self.plan_with("live.step(9, 'now');", **steps), self.plan_with(self.BOX, **steps)]
        self.to_lab(p, "chess")
        p.wait_for_selector("#problem:has-text('live.step(9)')")
        self.assertIn("stayed blank", json.dumps(ai.requests[-1]["body"]))
        self.assertEqual(len(ai.requests), 3)  # the save test, the plan and one repair: never a second repair
        p.click("#rebuild")
        p.wait_for_selector("#start:not([disabled])")
        self.assertEqual(p.locator("#problem").count(), 0)
        p.click("#start")
        p.wait_for_selector(".lab-stage iframe")

    def start(self, p, code, **more):
        p.evaluate("([code, more]) => Coach.live({ title: 'T', steps: [{ title: 'A', do: 'a' }], needs: [], libs: [], code, ...more })", [code, more])

    def test_a_live_widget_that_draws_nothing_says_so(self):
        p = self.open()
        self.start(p, "live.button('Draw', () => {" + self.BOX + "});")
        p.wait_for_selector(".empty:has-text('has not drawn anything')")
        p.click(".widget-buttons button")
        p.wait_for_selector(".empty", state="detached")
        self.start(p, self.BOX)
        p.wait_for_timeout(7000)
        self.assertEqual(p.locator(".empty").count(), 0)

    def test_drag_type_and_sound(self):
        p = self.open()
        p.evaluate("window.played = []; Sound.play = m => { played.push(m); }; 0")
        self.start(p, self.BOX + "let n = 0; live.tap(() => live.stat('taps', ++n)); live.drag(e => { if (e.state !== 'down') live.stat(e.state, e.x + ',' + e.y); }); live.type('Your move', t => { live.stat('typed', t); live.play(['C4', 64], { long: 99 }); });")
        p.wait_for_selector(".typebox input")
        b = p.locator(".lab-stage").bounding_box()
        at = lambda x, y: (b["x"] + b["width"] * x, b["y"] + b["height"] * y)
        p.mouse.move(*at(.25, .5)); p.mouse.down(); p.mouse.move(*at(.5, .5), steps=4); p.mouse.move(b["x"] + b["width"] + 60, at(0, .5)[1]); p.mouse.up()
        p.wait_for_selector(".stats :text-is('960,270')")   # let go outside: it stays inside the picture
        self.assertEqual(p.locator(".stats span:text-is('taps')").count(), 0)  # a real drag is no tap
        p.mouse.click(*at(.5, .5))
        p.wait_for_selector(".stats span:text-is('taps')")
        p.fill(".typebox input", "Nf3"); p.keyboard.press("Enter")
        p.wait_for_selector(".stats :text-is('Nf3')")
        p.wait_for_selector(".trouble:has-text('sound is off')")
        self.assertEqual(p.evaluate("played"), [])
        p.click("#sound"); p.fill(".typebox input", "e4"); p.keyboard.press("Enter")
        self.until(p, "played.length === 1")
        self.assertEqual(p.evaluate("[played[0].long, played[0].notes]"), [4, [60, 64]])

    def test_the_sound_is_heard_never_clips_and_stops_at_once(self):
        p = self.open()
        got = p.evaluate("""async () => {
          // Listen on the way out: the page's real sound code plays into a meter in front of the speakers.
          let meter; const Real = AudioContext, wait = ms => new Promise(r => setTimeout(r, ms));
          window.AudioContext = class extends Real {
            get destination() { if (!this.out) { this.out = this.createGain(); meter = this.createAnalyser(); meter.fftSize = 2048; this.out.connect(meter); meter.connect(super.destination); } return this.out; }
          };
          const peak = () => { const d = new Float32Array(2048); meter.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
          const loudest = async ms => { let m = 0; for (const end = performance.now() + ms; performance.now() < end; await wait(15)) m = Math.max(m, peak()); return m; };
          const r = {};
          Sound.play({ notes: [60, 64, 67], kind: 'piano', long: 1, loud: .7 }); r.chord = await loudest(400);
          await wait(3000);  // later in the life of the page
          for (const kind of ['piano', 'pluck', 'soft', 'beep']) { Sound.play({ notes: [60, 64, 67], kind, long: .6, loud: .7 }); r[kind] = await loudest(450); await wait(400); }
          for (const n of ['kick', 'snare', 'hat', 'click']) { Sound.play({ notes: [n], loud: 1 }); r[n] = await loudest(200); await wait(250); }
          for (let i = 0; i < 6; i++) Sound.play({ notes: [48, 52, 55, 60, 64, 67, 72, 'kick'], kind: 'pluck', long: 2, loud: 1 });
          r.most = await loudest(500);
          Sound.play({ notes: [60], at: .3, long: 1 }); Sound.stop(); await wait(120); r.stopped = await loudest(500);
          Sound.play({ notes: [60], long: 1 }); Sound.stop(); Sound.play({ notes: [60, 64, 67], long: 1 }); r.again = await loudest(300); Sound.stop();
          return r;
        }""")
        for k in ("chord", "piano", "pluck", "soft", "beep", "kick", "snare", "hat", "click", "again"):
            self.assertGreater(got[k], .004, (k, got))
        self.assertLess(got["most"], 1, got)
        self.assertLess(got["stopped"], .001, got)
        print("sound levels", {k: round(v, 4) for k, v in got.items()})

    def test_without_a_key_the_goal_is_kept_and_recipes_work(self):
        p = self.open()
        self.to_lab(p, "learn to draw a cat")
        p.wait_for_selector("#labwhy:has-text('needs an AI key')")
        self.assertEqual(p.input_value("#labgo input"), "learn to draw a cat")
        p.click("#labfit >> text=Use Show me your work")
        self.connect(p, "camera"); p.click("#start")
        p.click("text=Keep a picture")
        p.click("text=Ask Alien to look")
        p.wait_for_timeout(500)
        self.assertEqual(p.locator(".ask-look:visible").count(), 0)

    def test_no_money_keeps_the_goal(self):
        ai = self.ai()
        p = self.open()
        ai.replies.append([402, {"error": {"message": "no credit"}}])
        self.to_lab(p, "juggling")
        p.wait_for_selector("#labwhy:not(:empty)")
        self.assertEqual(p.input_value("#labgo input"), "juggling")
        self.assertGreater(p.locator(".recipes [data-r]").count(), 4)

    def test_a_refused_camera_offers_what_still_works(self):
        browser = self.launch(fake=False)
        self.addCleanup(browser.close)
        p = self.open(browser=browser, permissions=())
        p.evaluate("() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); }")
        self.to_lab(p)
        p.click(".recipes [data-r=push-ups]")
        p.click(".need >> text=Connect")
        p.wait_for_selector(".need .state.err")
        p.wait_for_selector(".still >> text=Or try one that does not need it")
        p.click(".still [data-anyway]")
        p.wait_for_selector(".lab .checklist")
        self.assertEqual(p.locator(".livesign").count(), 0)

    def test_leaving_a_live_lesson_turns_the_devices_off(self):
        p = self.open()
        self.to_lab(p); p.click(".recipes [data-r=show-work]")
        self.connect(p, "camera"); p.click("#start")
        p.wait_for_selector(".lab .livesign")
        p.evaluate("window.cam = Devices.connected('camera').video.srcObject.getVideoTracks()[0]")
        p.click(".mark")
        p.wait_for_selector("#labgo")
        self.assertEqual(p.evaluate("[cam.readyState, Devices.connected('camera'), document.querySelectorAll('iframe').length]"), ["ended", None, 0])

    def test_a_device_tried_on_the_tab_is_off_on_another_tab(self):
        p = self.open()
        self.to_lab(p)
        p.click("#labdevices summary")
        p.click("#labdevices li[data-kind=camera] >> text=Connect")
        p.wait_for_selector("#labdevices li[data-kind=camera] >> text=● Live")
        p.evaluate("window.cam = Devices.connected('camera').video.srcObject.getVideoTracks()[0]")
        p.click("nav.teeth >> text=About you")
        self.assertEqual(p.evaluate("[cam.readyState, Devices.connected('camera')]"), ["ended", None])

    def test_do_it_live_brings_the_step_along(self):
        p = self.open()
        p.evaluate("teach(Roux.lessons[0], 0)")
        p.click("#live")
        self.assertIn(p.evaluate("Roux.lessons[0].steps[0].title"), p.input_value("#labgo input"))

    # ---------- recipes ----------
    def test_a_board_with_a_sensor_coaches_a_garden(self):
        """No recipe knows about plants: the plan comes from the (pretend) AI and the numbers from a pretend Arduino."""
        self.ai()
        p = self.open(script=GADGETS.replace("opened.asks", "[]"))
        self.to_lab(p, "learn when to water my plant")
        p.wait_for_selector("#start"); self.connect(p, "serial"); p.click("#start")
        p.wait_for_selector(".lab iframe")
        for level in (20, 20, 35, 50, *[58] * 20):
            if p.locator("#sum").count():
                break  # the lesson is over, and that closed the port
            p.evaluate("n => gear.port.isOpen && gear.send(`moisture: ${n}\\n`)", level); p.wait_for_timeout(400)
            if level == 50:
                self.shot(p, "arduino-plant")
        p.wait_for_selector("#sum:has-text('58')")
        self.assertFalse(p.evaluate("gear.port.isOpen"))

    def test_cube_scan_reads_a_real_scramble_from_the_camera(self):
        """A made camera video of a scrambled cube in warm light, side by side as the recipe asks for them."""
        p = self.open()
        p.add_script_tag(url="lse.js"); p.add_script_tag(url="tables.js"); p.add_script_tag(url="recipes/cubescan.js")
        made = p.evaluate("""() => {
            const state = Cube.run(Cube.solved(), "R U F' L2 D B' R2 U' F L D2 R' B U2 F2 L' D R");
            const colour = new Map(state.map(k => [k.p.join() + '|' + k.n.join(), k.c]));
            const paint = { Y: [250, 205, 20], W: [225, 228, 225], G: [15, 150, 70], B: [15, 75, 170], O: [245, 110, 15], R: [180, 30, 40] }, warm = [1.02, .86, .66];
            const letters = [], pictures = CubeScan.HOLDS.map((h, f) => {
              const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
              g.fillStyle = '#777'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#111'; g.fillRect(172, 92, 296, 296);
              for (let i = 0; i < 9; i++) {
                const letter = colour.get(CubeScan.PLACES[f][i]); letters.push(letter);
                g.fillStyle = `rgb(${paint[letter].map((v, k) => Math.round(v * warm[k] * (1 - f * .03))).join()})`;
                g.fillRect(176 + i % 3 * 96 + 5, 96 + (i / 3 | 0) * 96 + 5, 86, 86);
              }
              return c.toDataURL('image/jpeg', .9).split(',')[1];
            });
            return { pictures, letters: letters.join(''), stage: CubeScan.stage(state).name };
        }""")
        with tempfile.TemporaryDirectory() as d:
            video = Path(d) / "cube.mjpeg"
            video.write_bytes(b"".join(base64.b64decode(x) * 270 for x in made["pictures"]))  # each side stays about 9 s
            browser = self.launch(video=video)
            self.addCleanup(browser.close)
            p = self.open(browser=browser)
            self.to_lab(p); p.click(".recipes [data-r=cube-scan]")
            self.connect(p, "camera"); p.click("#start")
            for side in range(1, 6):
                p.wait_for_selector(f".stats b:has-text('{side + 1} of 6')", timeout=90000)
                if side == 2:
                    p.wait_for_timeout(700); self.shot(p, "cube-scan-guiding")
            p.wait_for_selector(".stats b:has-text('%s')" % made["stage"], timeout=90000)
            self.assertIn(made["stage"], p.inner_text(".says"))
            p.wait_for_selector(".checklist li.done >> nth=1")
            self.shot(p, "cube-scan-real-video")

    def shot(self, p, name):
        if os.environ.get("ALIEN_PROOF"):
            p.screenshot(path=f"{os.environ['ALIEN_PROOF']}/{name}.png")

    @unittest.skipUnless((MEDIA / "pushup-side.mjpeg").exists(), "no push-up video here")
    def test_push_ups_are_counted_on_a_real_video(self):
        if (ENGINE / "vision").is_dir():
            patch = mock.patch.object(server, "ENGINE", ENGINE); patch.start(); self.addCleanup(patch.stop)
        browser = self.launch(video=MEDIA / "pushup-side.mjpeg")
        self.addCleanup(browser.close)
        p = self.open(browser=browser)
        if not p.evaluate("Devices.vision().then(v => v.ok)"):
            self.skipTest("the body tracker is not installed (tools/get_vision.py)")
        self.to_lab(p); p.click(".recipes [data-r=push-ups]")
        self.connect(p, "camera"); p.click("#start")
        self.until(p, "+([...document.querySelectorAll('.stats > div')].find(d => d.innerText.includes('Counted'))?.querySelector('b').textContent || 0) >= 3", 60)
        self.shot(p, "push-ups-real-video")

    def test_the_keys_name_chords_and_follow_the_tune(self):
        keyboard = """window.keyboard = { id: 'k', name: '<b>Test keys</b>', state: 'connected', onmidimessage: null, close() {} };
            navigator.requestMIDIAccess = async () => Object.assign(new EventTarget(), { inputs: new Map([['k', keyboard]]) });
            window.press = (n, on = true) => keyboard.onmidimessage({ data: new Uint8Array([on ? 144 : 128, n, on ? 90 : 0]) });"""
        p = self.open(script=keyboard)
        self.to_lab(p); p.click(".recipes [data-r=midi-keys]")
        self.connect(p, "midi"); p.click("#start")
        p.wait_for_selector(".widget-buttons >> text=Play the tune")
        for n in (60, 64, 67):
            p.evaluate(f"press({n})")
        p.wait_for_selector(".stats b:has-text('C major')")
        self.shot(p, "midi-keys-chord")
        for n in (60, 64, 67):
            p.evaluate(f"press({n}, false)")
        p.click(".widget-buttons >> text=Play the tune")
        p.wait_for_timeout(300)
        p.evaluate("press(61); press(61, false)")
        p.wait_for_selector(".stats b:has-text('1')")
        for n in (64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62):
            p.evaluate(f"press({n}); press({n}, false)")
            p.wait_for_timeout(600)
        p.click("text=Stop and see my summary")
        p.wait_for_selector("#sum:has-text('all 15 notes, 1 wrong key on the way')")
        p.wait_for_selector("#sum:has-text('The other 14:')")

    def test_events_and_drawing_use_the_same_clock(self):
        p = self.open()
        p.wait_for_timeout(1500)  # the page's clock is now well ahead of a new worker's
        gap = p.evaluate("""() => new Promise(done => {
            const box = document.createElement('div'); document.body.append(box);
            const plan = { steps: [{}, {}], needs: [{ kind: 'midi', streams: { 'midi.note': {} } }],
                code: "let at = 0; live.on('midi.note', e => { at = e.t; }); live.draw((g, t) => { if (at) live.stat('gap', Math.round(t - at)); });" };
            const stage = Stage.open(box, plan, { stat: (n, v) => { clearInterval(go); stage.stop(); done(+v); } });
            const go = setInterval(() => stage.send('midi.note', { t: performance.now(), on: true, midi: 60 }), 100);
        })""")
        self.assertLess(abs(gap), 300)

    def test_the_microphone_can_stand_in_for_the_keys(self):
        p = self.open()
        self.to_lab(p); p.click(".recipes [data-r=midi-keys]")
        self.connect(p, "mic")
        self.assertFalse(p.is_disabled("#start"))

    def test_the_beat_counts_taps(self):
        p = self.open()
        self.to_lab(p); p.click(".recipes [data-r=rhythm]")
        self.connect(p, "keys"); p.click("#start")
        p.click(".widget-buttons >> text=Start")
        p.wait_for_timeout(800 + 3000 - 200)
        for _ in range(8):
            p.keyboard.press("a")
            p.wait_for_timeout(750)
        p.wait_for_selector(".stats b:has-text('of 16')")
