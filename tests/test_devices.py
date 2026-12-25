"""Devices: the /vision/ files, tools/get_vision.py, and the real browser path.

The camera and microphone are Chromium's own fake devices reading files, so getUserMedia and everything after it is real.
MIDI, serial, HID, Bluetooth and game controllers have no such thing: these tests put stand-ins on `navigator`.
Pose tests need the tracker files and a video of a person. Set ALIEN_VISION (the ENGINE folder) and ALIEN_MEDIA to point at them.
"""
import hashlib, io, json, math, os, struct, subprocess, sys, tempfile, threading, unittest, wave
from pathlib import Path
from unittest import mock

import test_server  # sets the test folders before the server is imported
from test_server import server

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

ROOT = Path(__file__).resolve().parent.parent
URL = f"http://localhost:{server.PORT}"
ENGINE = next((p for p in [Path(os.environ.get("ALIEN_VISION", "-")), Path.home() / "work/night/lab/run-b/engine", Path.home() / ".local/share/alien-learning"]
               if all((p / "vision" / n).exists() for n in server.VISION)), None)
MEDIA = Path(os.environ.get("ALIEN_MEDIA", Path.home() / "work/night/lab/media"))
NO_VISION = "the pose tracker is not installed here (tools/get_vision.py), set ALIEN_VISION"

# 3 rows of 3 colours, as the camera sees them.
COLOURS = [[200, 30, 30], [30, 160, 40], [30, 60, 200], [220, 200, 30], [230, 120, 20], [230, 230, 230], [20, 20, 20], [150, 40, 160], [40, 180, 190]]
W, H, SIDE, LEFT, TOP = 640, 360, 216, 212, 72  # the default box: a centred square, 60% of the height


def grid_video(path):
    """A still picture of known colours, as a Y4M file."""
    def yuv(rgb):
        r, g, b = (v / 255 for v in rgb)
        return (round(16 + 65.481 * r + 128.553 * g + 24.966 * b), round(128 - 37.797 * r - 74.203 * g + 112 * b), round(128 + 112 * r - 93.786 * g - 18.214 * b))
    cells = [yuv(c) for c in COLOURS]
    planes = []
    for plane, step in ((0, 1), (1, 2), (2, 2)):
        out = bytearray()
        for y in range(0, H, step):
            for x in range(0, W, step):
                inside = LEFT <= x < LEFT + SIDE and TOP <= y < TOP + SIDE
                out.append(cells[(y - TOP) // 72 * 3 + (x - LEFT) // 72][plane] if inside else yuv((90, 90, 90))[plane])
        planes.append(bytes(out))
    path.write_bytes(b"YUV4MPEG2 W%d H%d F15:1 Ip A1:1 C420jpeg\n" % (W, H) + (b"FRAME\n" + b"".join(planes)) * 3)


def sound(path, samples, rate=48000):
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, rate, 0, "NONE", ""))
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32767)) for s in samples))


def tone(t):
    return 0.5 * math.sin(2 * math.pi * 440 * t)


def guitar(t):
    """A2 plucked twice a second, with a strong second harmonic, then a short quiet."""
    t %= 0.5
    if t > 0.35:
        return 0
    return sum(0.22 * a * math.sin(2 * math.pi * 110 * k * t) for k, a in ((1, 1), (2, 1), (3, .5), (4, .3))) * math.exp(-4 * t)


class Vision(unittest.TestCase):
    """The route and the installer. No browser."""
    @classmethod
    def setUpClass(cls):
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown(); cls.s.server_close()

    def get(self, path, method="GET", host=None):
        import http.client
        c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=10)
        c.request(method, path, headers={"Host": host or f"localhost:{server.PORT}"})
        r = c.getresponse(); body = r.read(); c.close()
        return r.status, r.getheader("Content-Type"), body

    def test_only_the_known_names_with_their_types(self):
        engine = Path(tempfile.mkdtemp()); (engine / "vision").mkdir()
        for n in (*server.VISION, "secret.txt"):
            (engine / "vision" / n).write_bytes(n.encode())
        (engine / "key").write_text("no")
        with mock.patch.object(server, "ENGINE", engine):
            for name, kind in zip(server.VISION, ("text/javascript", "text/javascript", "application/wasm", "application/octet-stream", "application/octet-stream")):
                self.assertEqual(self.get("/vision/" + name), (200, kind, name.encode()))
                self.assertEqual(self.get("/vision/" + name, "HEAD")[:2], (200, kind))
            for path in ("/vision/secret.txt", "/vision/", "/vision/../key", "/vision/%2e%2e/key", "/vision/..%2fkey", "/vision/x/../vision_bundle.mjs"):
                self.assertEqual(self.get(path)[0], 404, path)
            self.assertEqual(self.get("/vision/vision_bundle.mjs", host="evil.example")[0], 403)
            self.assertEqual(self.get("/vision/vision_bundle.mjs", "HEAD", "evil.example")[0], 403)

    def test_the_installer_refuses_a_file_that_is_not_the_expected_one(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import get_vision
        engine = Path(tempfile.mkdtemp())
        with mock.patch.object(get_vision, "ENGINE", engine), mock.patch.object(get_vision.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(b"something else")):
            with self.assertRaisesRegex(SystemExit, "sha256"), mock.patch("sys.stdout", io.StringIO()):
                get_vision.main()
        self.assertEqual(list((engine / "vision").iterdir()), [])
        self.assertEqual({*get_vision.FROM_PACKAGE, *get_vision.FROM_MODELS}, set(server.VISION))
        for url in (get_vision.PACKAGE[0], get_vision.MODELS):
            self.assertTrue(url.startswith(("https://registry.npmjs.org/", "https://storage.googleapis.com/mediapipe-models/")))
        self.assertIn("0.10.21", get_vision.PACKAGE[0])

    @unittest.skipUnless(ENGINE, NO_VISION)
    def test_the_installed_files_are_the_pinned_ones(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import get_vision
        for name, (_, sha) in {**get_vision.FROM_PACKAGE, **get_vision.FROM_MODELS}.items():
            self.assertEqual(hashlib.sha256((ENGINE / "vision" / name).read_bytes()).hexdigest(), sha, name)


# Counts every way of opening something, and keeps what was opened so a test can see it was closed.
SPY = """
window.opened = { tracks: [], audio: [], asks: [] };
const md = navigator.mediaDevices;
if (md) { const real = md.getUserMedia.bind(md); md.getUserMedia = async c => { opened.asks.push('media'); const s = await real(c); opened.tracks.push(...s.getTracks()); return s; }; }
const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); opened.audio.push(this); } };
"""
# Stand-ins for the hardware nobody can plug into a test machine.
GADGETS = """
const put = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
const target = extra => Object.assign(new EventTarget(), { count: {} , ...extra });
const counted = t => { const add = t.addEventListener.bind(t), drop = t.removeEventListener.bind(t), live = new Set();
  t.addEventListener = (k, f) => { live.add(f); add(k, f); }; t.removeEventListener = (k, f) => { live.delete(f); drop(k, f); }; t.live = live; return t; };
window.gear = {};
// MIDI: two keyboards.
const key = (id, name) => ({ id, name, state: 'connected', onmidimessage: null, close: async () => {} });
gear.keys = [key('k1', 'Keystation 49'), key('k2', 'nanoKEY')];
gear.midi = counted(target({ inputs: new Map(gear.keys.map(k => [k.id, k])) }));
put('requestMIDIAccess', async o => { opened.asks.push('midi'); gear.sysex = o.sysex; return gear.midi; });
gear.play = (n, bytes) => gear.keys[n].onmidimessage?.({ data: new Uint8Array(bytes) });
gear.unplug = n => { gear.keys[n].state = 'disconnected'; gear.midi.dispatchEvent(new Event('statechange')); };
// Serial: an Arduino that sends what the test writes.
gear.port = counted(target({ isOpen: false, getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x43 }),
  async open(o) { this.isOpen = true; this.baud = o.baudRate; this.readable = new ReadableStream({ start: c => { gear.send = s => c.enqueue(new TextEncoder().encode(s)); }, cancel: () => { gear.cancelled = true; } }); },
  async close() { if (this.readable.locked) throw new Error('still locked'); this.isOpen = false; } }));
gear.granted = [];
put('serial', counted(target({ getPorts: async () => gear.granted, requestPort: async () => { opened.asks.push('serial'); if (gear.cancel) throw new DOMException('No port selected by the user.', 'NotFoundError'); gear.granted = [gear.port]; return gear.port; } })));
// HID: a foot pedal.
gear.pedal = counted(target({ productName: 'Foot <b>pedal</b>', opened: false, async open() { this.opened = true; }, async close() { this.opened = false; } }));
put('hid', counted(target({ getDevices: async () => [], requestDevice: async () => { opened.asks.push('hid'); return gear.cancel ? [] : [gear.pedal]; } })));
// Bluetooth: a heart rate strap.
const pulse = counted(target({ uuid: '00002a37-0000-1000-8000-00805f9b34fb', properties: { notify: true }, startNotifications: async () => {}, stopNotifications: async () => {} }));
gear.pulse = bytes => { pulse.value = new DataView(new Uint8Array(bytes).buffer); pulse.dispatchEvent(new Event('characteristicvaluechanged')); };
gear.pulseChar = pulse;
gear.strap = counted(target({ id: 'abc', name: 'HR strap', gatt: { connected: false, async connect() { this.connected = true; return { getPrimaryServices: async () => [{ uuid: '0000180d-0000-1000-8000-00805f9b34fb', getCharacteristics: async () => [pulse] }] }; }, disconnect() { this.connected = false; } } }));
put('bluetooth', { getAvailability: async () => true, requestDevice: async o => { opened.asks.push('ble'); gear.filters = o; if (gear.cancel) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'); return gear.strap; } });
// A game controller.
gear.pads = [];
put('getGamepads', () => gear.pads);
gear.pad = (buttons, axes) => { gear.pads = [{ index: 0, id: 'Test pad', buttons: buttons.map(value => ({ value })), axes }]; };
"""


@unittest.skipUnless(sync_playwright, "Playwright is not installed")
class Browser(unittest.TestCase):
    flags = []

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        cls.play = sync_playwright().start()
        cls.s = None
        try:
            # The full Chromium, not the headless shell: only it handles permissions like the browser people have.
            cls.browser = cls.play.chromium.launch(channel="chromium", args=["--no-sandbox", "--use-fake-device-for-media-stream", *cls.files()])
        except unittest.SkipTest:
            cls.play.stop()
            raise
        except Exception:
            cls.play.stop()
            raise unittest.SkipTest("Playwright has no browser here")
        cls.engine = mock.patch.object(server, "ENGINE", ENGINE or cls.tmp)
        cls.engine.start()
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def files(cls):
        return cls.flags

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.play.stop(); cls.engine.stop(); cls.s.shutdown(); cls.s.server_close()

    def open(self, script="", allow=("camera", "microphone", "midi"), click=True, **context):
        c = self.browser.new_context(**context)
        self.addCleanup(c.close)
        if allow:
            c.grant_permissions(list(allow), origin=URL)
        c.add_init_script(SPY + script)
        self.asked = []
        c.on("request", lambda r: self.asked.append(r.url))
        c.route(URL + "/_test.html", lambda r: r.fulfill(path=str(ROOT / "tests/devices_page.html"), content_type="text/html"))
        p = c.new_page(); p.set_default_timeout(30000)
        errors = []; p.on("pageerror", lambda e: errors.append(str(e)))
        self.addCleanup(lambda: self.assertEqual(errors, []))
        p.goto(URL + "/_test.html")
        if click:
            p.click("#click", force=True)
        return p

    def hear(self, p, stream, options=None):
        """Collects events of a stream in window.got[stream]."""
        p.evaluate("([s, o]) => { window.got ??= {}; got[s] = []; Devices.listen(s, o || {}, e => got[s].push(e)); }", [stream, options])

    def wait(self, p, js, **k):
        p.wait_for_function(js, **k)


class Gadgets(Browser):
    def test_nothing_opens_until_a_click(self):
        # The page's own script tries to open things. A test call would count as a click, so it must come from the page.
        early = """window.addEventListener('load', async () => {
          window.early = await Promise.all(['camera', 'serial', 'midi'].map(k => Devices.connect(k).then(() => 'opened', e => e.message))); });"""
        p = self.open(GADGETS + early, click=False)
        self.wait(p, "window.early")
        self.assertEqual(p.evaluate("early"), ["Press Connect first."] * 3)
        rows = p.evaluate("Devices.scan()")
        p.evaluate("Devices.panel(document.querySelector('#box')).ready")
        self.assertEqual(p.evaluate("[opened.asks, opened.audio.length]"), [[], 0])
        self.assertEqual({r["kind"] for r in rows}, set(p.evaluate("Object.keys(Devices.KINDS)")))

    def test_midi_two_keyboards_and_unplugging(self):
        p = self.open(GADGETS); self.hear(p, "midi.note"); self.hear(p, "midi.control")
        p.evaluate("window.changes = []; Devices.on('change', e => changes.push(e.type + ' ' + e.kind)); 0")
        self.assertEqual(p.evaluate("Devices.connect('midi').then(c => c.name)"), "2 MIDI keyboards")
        self.assertEqual([r["name"] for r in p.evaluate("Devices.scan()") if r["kind"] == "midi"], ["Keystation 49", "nanoKEY"])
        p.evaluate("gear.play(0, [0x90, 60, 80]); gear.play(1, [0x90, 67, 50]); gear.play(0, [0xb0, 64, 127]); gear.play(0, [0x90, 60, 0])")
        self.assertEqual(p.evaluate("got['midi.note'].map(e => [e.on, e.note, e.velocity])"), [[True, "C4", 80], [True, "G4", 50], [False, "C4", 0]])
        self.assertEqual(p.evaluate("got['midi.control'][0].pedal"), True)
        self.assertEqual(p.evaluate("gear.sysex"), False)
        p.evaluate("Devices.panel(document.querySelector('#box')).ready")
        self.assertEqual(p.eval_on_selector("[data-kind=midi] select", "s => s.selectedOptions[0].textContent"), "All of them")
        p.evaluate("Devices.stop('midi')")
        self.assertEqual(p.evaluate("[gear.keys.map(k => k.onmidimessage), gear.midi.live.size]"), [[None, None], 0])
        # Only the second keyboard, then it is pulled out.
        self.assertEqual(p.evaluate("Devices.connect('midi', { id: 'k2' }).then(c => c.name)"), "nanoKEY")
        self.assertEqual(p.evaluate("gear.keys[0].onmidimessage"), None)
        p.evaluate("gear.unplug(1)")
        self.assertEqual(p.evaluate("Devices.connected('midi')"), None)
        self.assertIn("unplugged midi", p.evaluate("changes"))

    def test_serial_lines_and_closing(self):
        p = self.open(GADGETS); self.hear(p, "serial.line", {"baud": 115200})
        self.assertEqual(p.evaluate("Devices.connect('serial').then(c => c.name)"), "Serial device (2341:0043)")
        self.assertEqual(p.evaluate("gear.port.baud"), 115200)
        p.evaluate("gear.send('temp 2'); gear.send('1.5\\r\\nhum: 40\\n' + 'x'.repeat(600) + '\\n')")
        self.wait(p, "got['serial.line'].length === 3")
        self.assertEqual(p.evaluate("got['serial.line'].map(e => [e.text.slice(0, 9), e.text.length, e.numbers])"), [["temp 21.5", 9, [21.5]], ["hum: 40", 7, [40]], ["x" * 9, 500, []]])
        p.evaluate("Devices.stop('serial')")
        self.wait(p, "!gear.port.isOpen")
        self.assertEqual(p.evaluate("[gear.cancelled, gear.port.live.size]"), [True, 0])
        # Pulled out in the middle.
        p.evaluate("Devices.connect('serial', { id: 'serial:1' })")
        p.evaluate("gear.port.dispatchEvent(new Event('disconnect'))")
        self.assertEqual(p.evaluate("Devices.connected('serial')"), None)
        self.wait(p, "!gear.port.isOpen")

    def test_a_closed_picker_is_not_an_error(self):
        p = self.open(GADGETS)
        p.evaluate("gear.cancel = true")
        for kind in ("serial", "hid", "ble"):
            self.assertIsNone(p.evaluate("k => Devices.connect(k)", kind), kind)
            self.assertEqual([(r["state"], r["connected"]) for r in p.evaluate("Devices.scan()") if r["kind"] == kind], [("ask", False)])

    def test_hid_bluetooth_controller_and_keyboard(self):
        p = self.open(GADGETS)
        for s in ("hid.report", "ble.value", "gamepad.state", "keys.press"):
            self.hear(p, s)
        self.assertEqual(p.evaluate("Devices.connect('hid').then(c => c.name)"), "Foot <b>pedal</b>")
        p.evaluate("gear.pedal.dispatchEvent(Object.assign(new Event('inputreport'), { reportId: 3, data: new DataView(new Uint8Array([9, 0, 255]).buffer) }))")
        self.assertEqual(p.evaluate("[got['hid.report'][0].reportId, got['hid.report'][0].bytes]"), [3, [9, 0, 255]])
        self.assertEqual(p.evaluate("Devices.connect('ble', { services: ['heart_rate'] }).then(c => c.name)"), "HR strap")
        self.assertEqual(p.evaluate("gear.filters.filters"), [{"services": ["heart_rate"]}])
        p.evaluate("gear.pulse([0, 72]); gear.pulse([1, 44, 1])")
        self.assertEqual(p.evaluate("got['ble.value'].map(e => e.heartRate)"), [72, 300])
        self.assertIn("press one of its buttons", p.evaluate("Devices.connect('gamepad').catch(e => e.message)"))
        p.evaluate("gear.pad([0, 0], [0, 0])")
        p.evaluate("Devices.connect('gamepad')")
        self.wait(p, "got['gamepad.state'].length === 1")
        p.evaluate("gear.pad([0, 1], [0, -0.5])")
        self.wait(p, "got['gamepad.state'].length === 2")
        self.assertEqual(p.evaluate("[got['gamepad.state'][1].pressed, got['gamepad.state'][1].axes]"), [[1], [0, -0.5]])
        p.evaluate("Devices.connect('keys')")
        p.keyboard.press("a")
        p.evaluate("document.body.append(Object.assign(document.createElement('input'), { id: 'typing' }))")
        p.fill("#typing", ""); p.press("#typing", "b")
        self.assertEqual(p.evaluate("got['keys.press'].map(e => [e.key, e.down])"), [["a", True], ["a", False]])
        # Leaving the page closes all of it.
        p.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
        self.assertEqual(p.evaluate("Object.keys(Devices.KINDS).filter(Devices.connected)"), [])
        self.assertEqual(p.evaluate("[gear.pedal.opened, gear.pedal.live.size, gear.strap.gatt.connected, gear.strap.live.size, gear.pulseChar.live.size]"), [False, 0, False, 0, 0])
        p.evaluate("gear.pad([1, 1], [1, 1])"); p.evaluate("document.activeElement.blur()"); p.keyboard.press("c")
        p.wait_for_timeout(100)
        self.assertEqual(p.evaluate("[got['gamepad.state'].length, got['keys.press'].length]"), [2, 2])

    def test_every_blocked_and_missing_state_says_what_to_do(self):
        why = lambda p: {r["kind"]: (r["state"], r["why"]) for r in p.evaluate("Devices.scan()")}
        ff = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"
        gone = "for (const k of ['serial', 'hid', 'bluetooth', 'requestMIDIAccess']) Object.defineProperty(navigator, k, { configurable: true, value: undefined });"
        rows = why(self.open(gone, user_agent=ff))
        for kind in ("serial", "hid", "ble", "midi"):
            self.assertEqual(rows[kind][0], "unsupported"); self.assertIn("Firefox can’t", rows[kind][1]); self.assertIn("Use Chrome", rows[kind][1])
        safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15"
        self.assertIn("Safari can’t read MIDI", why(self.open(gone, user_agent=safari))["midi"][1])
        rows = why(self.open("Object.defineProperty(window, 'isSecureContext', { value: false });"))
        for kind in ("camera", "mic", "motion", "serial"):
            self.assertEqual(rows[kind][0], "unsupported"); self.assertIn("secure (https)", rows[kind][1])
        self.assertEqual(rows["keys"][0], "ready")
        # Blocked: the browser's own permission switch, not a stand-in.
        p = self.open(allow=())
        cdp = self.browser.new_browser_cdp_session()
        cdp.send("Browser.setPermission", {"permission": {"name": "camera"}, "setting": "denied", "origin": URL, "browserContextId": p.context.new_cdp_session(p).send("Target.getTargetInfo")["targetInfo"]["browserContextId"]})
        self.assertIn("allow it", p.evaluate("Devices.connect('camera').catch(e => e.message)"))
        self.assertEqual(why(p)["camera"][0], "blocked")
        # Busy, and not there at all.
        for name, words, state in (("NotReadableError", "Another program is using the camera", "busy"), ("NotFoundError", "Plug it in", "none")):
            p = self.open(f"navigator.mediaDevices.getUserMedia = async () => {{ throw new DOMException('x', '{name}'); }};", allow=())
            self.assertIn(words, p.evaluate("Devices.connect('camera').catch(e => e.message)"))
        p = self.open("navigator.mediaDevices.enumerateDevices = async () => [];")
        self.assertEqual(why(p)["mic"][0], "none")

    def test_two_cameras_and_one_comes_back(self):
        fake = """window.cams = ['a', 'b'];
        navigator.mediaDevices.enumerateDevices = async () => cams.map(id => ({ kind: 'videoinput', deviceId: id, label: 'Cam ' + id }));"""
        p = self.open(fake)
        self.assertEqual([r["name"] for r in p.evaluate("Devices.scan()") if r["kind"] == "camera"], ["Cam a", "Cam b"])
        p.evaluate("Devices.panel(document.querySelector('#box')).ready")
        self.assertEqual(p.eval_on_selector_all("[data-kind=camera] option", "o => o.map(x => x.textContent)"), ["Cam a", "Cam b"])
        p.evaluate("window.changes = []; Devices.on('change', e => changes.push(e.type + ' ' + e.message)); 0")
        p.wait_for_timeout(300)
        p.evaluate("cams = ['a']; navigator.mediaDevices.dispatchEvent(new Event('devicechange'))")
        self.wait(p, "changes.some(c => c.startsWith('unplugged A camera was unplugged'))")

    def test_iphone_motion_asks_inside_the_tap(self):
        p = self.open("""window.DeviceOrientationEvent.requestPermission = async () => { window.inTap = navigator.userActivation.isActive; return 'granted'; };
          window.DeviceMotionEvent.requestPermission = async () => 'granted';""", has_touch=True, is_mobile=True)
        self.hear(p, "motion.tilt")
        p.evaluate("Devices.panel(document.querySelector('#box')).ready")
        p.click("[data-kind=motion] button")
        p.wait_for_timeout(100)
        p.evaluate("window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 10, beta: 20, gamma: -5 }))")
        self.wait(p, "got['motion.tilt'].length")
        self.assertEqual(p.evaluate("[inTap, got['motion.tilt'][0].beta, got['motion.tilt'][0].gamma]"), [True, 20, -5])
        p.click("[data-kind=motion] button")
        p.evaluate("window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 1, beta: 2, gamma: 3 }))")
        p.wait_for_timeout(100)
        self.assertEqual(p.evaluate("got['motion.tilt'].length"), 1)


class Picture(Browser):
    """A camera that shows known colours, and a microphone that hears a 440 Hz tone."""
    @classmethod
    def files(cls):
        grid_video(cls.tmp / "grid.y4m"); sound(cls.tmp / "a.wav", (tone(i / 48000) for i in range(48000)))
        return [f"--use-file-for-fake-video-capture={cls.tmp / 'grid.y4m'}", f"--use-file-for-fake-audio-capture={cls.tmp / 'a.wav'}"]

    def near(self, got, want):
        self.assertEqual(len(got), len(want))
        for a, b in zip(got, want):
            self.assertLessEqual(max(abs(x - y) for x, y in zip(a, b)), 14, f"{got}")

    def test_grid_colours_as_shown_and_steady(self):
        p = self.open(); self.hear(p, "camera.grid"); self.hear(p, "camera.pixels"); self.hear(p, "camera.motion")
        self.assertTrue(p.evaluate("Devices.connect('camera').then(c => c.mirror)"))
        self.wait(p, "got['camera.grid'].at(-1)?.steady > 800")
        e = p.evaluate("got['camera.grid'].at(-1)")
        # A front camera is shown like a mirror, so each row reads right to left.
        self.near(e["cells"], [COLOURS[r * 3 + 2 - c] for r in range(3) for c in range(3)])
        self.assertEqual((e["rows"], e["cols"]), (3, 3))
        self.assertAlmostEqual(e["box"]["h"], 0.6); self.assertAlmostEqual(e["box"]["x"], LEFT / W)
        pix = p.evaluate("(({ w, h, data }) => ({ w, h, n: data.length }))(got['camera.pixels'].at(-1))")
        self.assertEqual(pix, {"w": 160, "h": 90, "n": 160 * 90 * 4})
        self.assertEqual(p.evaluate("got['camera.motion'].at(-1).level"), 0)
        rate = p.evaluate("got['camera.pixels'].length / (got['camera.pixels'].at(-1).t - got['camera.pixels'][0].t) * 1000")
        self.assertLessEqual(rate, 10.5)
        p.evaluate("Devices.stop('camera')")
        self.assertEqual(p.evaluate("opened.tracks.map(t => t.readyState)"), ["ended"])

    def test_not_mirrored_and_a_custom_box(self):
        p = self.open(); self.hear(p, "camera.grid", {"rows": 1, "cols": 3, "box": {"x": LEFT / W, "y": TOP / H, "w": SIDE / W, "h": 72 / H}})
        p.evaluate("Devices.connect('camera', { mirror: false })")
        self.wait(p, "got['camera.grid'].length")
        self.near(p.evaluate("got['camera.grid'][0].cells"), COLOURS[:3])

    def test_snapshots(self):
        p = self.open()
        self.assertIn("camera on first", p.evaluate("Devices.snapshot().catch(e => e.message)"))
        p.evaluate("Devices.connect('camera')")
        shots = p.evaluate("Devices.snapshot({ max: 320, frames: 9, every: 100 })")
        self.assertEqual(len(shots), 4)
        self.assertTrue(shots[0].startswith("data:image/jpeg;base64,"))
        self.assertEqual(p.evaluate("s => new Promise(ok => { const i = new Image(); i.onload = () => ok([i.width, i.height]); i.src = s; })", shots[0]), [320, 180])

    def test_a_tone_is_heard_and_everything_closes(self):
        p = self.open(); self.hear(p, "mic.pitch"); self.hear(p, "mic.level")
        p.evaluate("Devices.connect('mic')")
        self.wait(p, "got['mic.pitch'].filter(e => e.note).length > 3")
        e = p.evaluate("got['mic.pitch'].filter(e => e.note).at(-1)")
        self.assertEqual((e["note"], e["midi"]), ("A4", 69)); self.assertAlmostEqual(e["hz"], 440, delta=1.5); self.assertGreater(e["clarity"], 0.9)
        self.assertAlmostEqual(p.evaluate("got['mic.level'].at(-1).rms"), 0.354, delta=0.05)
        p.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
        self.wait(p, "opened.audio[0].state === 'closed'")
        self.assertEqual(p.evaluate("[opened.tracks.map(t => t.readyState), Devices.connected('mic')]"), [["ended"], None])
        n = p.evaluate("got['mic.level'].length"); p.wait_for_timeout(200)
        self.assertEqual(p.evaluate("got['mic.level'].length"), n)

    def test_unplugged_in_the_middle(self):
        p = self.open()
        p.evaluate("Devices.on('change', e => e.type === 'unplugged' && (window.said = e.message)); 0")
        p.evaluate("Devices.connect('camera')")
        p.evaluate("opened.tracks[0].dispatchEvent(new Event('ended'))")
        self.assertEqual(p.evaluate("[Devices.connected('camera'), opened.tracks[0].readyState]"), [None, "ended"])
        self.assertIn("Plug it back in", p.evaluate("said"))
        self.assertIsNotNone(p.evaluate("Devices.connect('camera').then(c => c.id)"))

    def test_stopping_while_the_browser_is_still_asking(self):
        p = self.open()
        self.assertEqual(p.evaluate("(async () => { const c = Devices.connect('camera'); Devices.stopAll(); return [await c, Devices.connected('camera')]; })()"), [None, None])
        self.wait(p, "opened.tracks.length && opened.tracks.every(t => t.readyState === 'ended')")

    def test_a_missing_tracker_leaves_the_rest_of_the_camera(self):
        with mock.patch.object(server, "ENGINE", self.tmp / "nothing"):
            p = self.open(); self.hear(p, "camera.grid")
            p.evaluate("Devices.on('change', e => e.type === 'problem' && (window.said = e.message)); 0")
            self.hear(p, "camera.pose")
            self.wait(p, "window.said")
            self.assertIn("get_vision.py", p.evaluate("said"))
            p.evaluate("Devices.connect('camera')")
            self.wait(p, "got['camera.grid'].length > 1")
            before = sum("/vision/" in u for u in self.asked)
            p.wait_for_timeout(1000)
            self.assertLessEqual(sum("/vision/" in u for u in self.asked) - before, 5)  # it does not keep asking
            row = next(r for r in p.evaluate("Devices.scan()") if r["kind"] == "camera")
            self.assertNotIn("camera.pose", row["streams"]); self.assertIn("camera.grid", row["streams"])


class Guitar(Browser):
    @classmethod
    def files(cls):
        sound(cls.tmp / "g.wav", (guitar(i / 48000) for i in range(48000 * 2)))
        return [f"--use-file-for-fake-audio-capture={cls.tmp / 'g.wav'}"]

    def test_plucked_string(self):
        p = self.open(); self.hear(p, "mic.pitch"); self.hear(p, "mic.onset")
        p.evaluate("Devices.connect('mic')")
        p.wait_for_timeout(3000)
        notes = [e for e in p.evaluate("got['mic.pitch']") if e["note"]]
        self.assertGreater(len(notes), 8)
        self.assertGreater(sum(e["note"] == "A2" for e in notes) / len(notes), 0.9, [e["note"] for e in notes])
        starts = p.evaluate("got['mic.onset'].map(e => e.t)")
        self.assertTrue(4 <= len(starts) <= 8, starts)  # two a second for three seconds
        gaps = sorted(b - a for a, b in zip(starts, starts[1:]))
        self.assertAlmostEqual(gaps[len(gaps) // 2], 500, delta=80)


class Person(Browser):
    """Real footage through the real tracker. See SOURCE.txt next to the videos."""
    video = "pushup-side.mjpeg"

    @classmethod
    def files(cls):
        if not ENGINE:
            raise unittest.SkipTest(NO_VISION)
        if not (MEDIA / cls.video).exists():
            raise unittest.SkipTest(f"{MEDIA / cls.video} is not here (a video of a person, not in git), set ALIEN_MEDIA")
        return [f"--use-file-for-fake-video-capture={MEDIA / cls.video}"]

    def test_a_push_up_from_the_side(self):
        p = self.open(); self.hear(p, "camera.pose")
        p.evaluate("Devices.connect('camera', { mirror: false })")
        self.wait(p, "got['camera.pose'].length > 1", timeout=90000)
        p.wait_for_timeout(8000)
        seen = [e for e in p.evaluate("got['camera.pose']") if e["points"]["leftShoulder"]["v"] > 0.5]
        self.assertGreater(len(seen), 8)
        self.assertEqual(len(seen[0]["points"]), 33)
        elbows = [e["angles"]["leftElbow"] for e in seen if e["angles"]["leftElbow"] is not None]
        self.assertLess(min(elbows), 100, elbows); self.assertGreater(max(elbows), 140, elbows)  # down and up
        body = sorted(e["angles"]["leftBody"] for e in seen if e["angles"]["leftBody"] is not None)
        self.assertGreater(body[len(body) // 2], 155)  # a straight back
        self.assertLess(seen[-1]["points"]["nose"]["x"], seen[-1]["points"]["leftAnkle"]["x"])  # head on the left
        stats = p.evaluate("Devices.stats()")
        self.assertEqual(stats["thread"], "worker"); self.assertGreater(stats["visionFps"], 1)
        print(f"\n  pose: {stats['visionFps']:.1f} frames a second, {stats['visionMs']:.0f} ms each", end=" ")
        p.evaluate("Devices.stop('camera')")
        n = p.evaluate("got['camera.pose'].length"); p.wait_for_timeout(500)
        self.assertEqual((p.evaluate("got['camera.pose'].length"), len(p.workers)), (n, 0))
        self.assertEqual([u for u in self.asked if not u.startswith((URL, "data:", "blob:"))], [])

    def test_without_a_worker_it_still_runs_on_the_page(self):
        p = self.open("window.Worker = class { constructor() { setTimeout(() => this.onerror?.({ message: 'no' })); } terminate() {} postMessage() {} };")
        self.hear(p, "camera.pose"); p.evaluate("Devices.connect('camera')")
        self.wait(p, "got['camera.pose'].some(e => e.points.leftShoulder.v > 0.5)", timeout=90000)
        self.assertEqual(p.evaluate("Devices.stats().thread"), "page")


class Hands(Person):
    video = "hands-front.mjpeg"

    def test_the_hands_are_the_learners_left_and_right(self):
        p = self.open(); self.hear(p, "camera.pose"); self.hear(p, "camera.hands")
        p.evaluate("Devices.connect('camera')")
        self.wait(p, "got['camera.hands']?.some(e => e.hands.length === 2) && got['camera.pose'].length", timeout=90000)
        pose, hands = p.evaluate("[got['camera.pose'].at(-1).points, got['camera.hands'].filter(e => e.hands.length === 2).at(-1).hands]")
        self.assertEqual(sorted(h["side"] for h in hands), ["left", "right"])
        for h in hands:
            wrist = h["points"][0]
            near = min(("left", "right"), key=lambda s: math.dist((wrist["x"], wrist["y"]), (pose[s + "Wrist"]["x"], pose[s + "Wrist"]["y"])))
            self.assertEqual(h["side"], near)
            self.assertEqual(len(h["points"]), 21); self.assertEqual(set(h["fingers"]), {"thumb", "index", "middle", "ring", "pinky"})
        # Mirrored, the learner's left hand is on the left of the picture.
        x = {h["side"]: h["points"][0]["x"] for h in hands}
        self.assertLess(x["left"], x["right"])

    test_a_push_up_from_the_side = test_without_a_worker_it_still_runs_on_the_page = None


