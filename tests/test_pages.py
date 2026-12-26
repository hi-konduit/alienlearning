"""The static copy for GitHub Pages: its build, the prompts, and the page in a real browser under a sub-folder.
The browser part is skipped where Playwright or its browser is not installed. Nothing here calls a real AI."""
import base64, functools, json, os, random, re, shutil, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import test_server  # sets the test folders (ALIEN_CONFIG, ALIEN_CACHE, ALIEN_ENGINE) before server is imported
from test_server import server, STEP as AI_STEP, LESSON as AI_LESSON, PIC
import coach, provider
from fake_ai import Fake, canned

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_pages  # noqa: E402

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

# Files named in index.html that other builders are making right now. A 404 for these is expected today: the
# captain empties this list once they are in app/. Do not add anything else to it.
PENDING = ["recipes/alien-gambit.js", "recipes/chords.js", "recipes/orbit.js", "sound.js", "tools/chess.js"]
IMG = "data:image/jpeg;base64,AAAA"


class Tripwire(BaseHTTPRequestHandler):
    """Another site. Nothing may ever reach it."""
    hits = []

    def do_GET(self):
        self.hits.append(self.path)
        self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Type", "text/javascript"); self.end_headers()
        self.wfile.write(b"self.GOT = 1")

    do_POST = do_GET
    do_OPTIONS = do_GET

    def log_message(self, *a):
        pass


class Silent(SimpleHTTPRequestHandler):
    """A plain static server (like python -m http.server) under a sub-folder, with no special headers."""
    def log_message(self, *a):
        pass


# ---------- parity list: good and nasty inputs for the Python functions and the ported JavaScript ones ----------
def parity_cases():
    rnd = random.Random(7)
    step = {"title": "T", "say": "s", "do": "d", "tiny": "t", "nickname": "n", "story": "s", "draw": "x", "check": {"q": "q", "options": ["a", "b", "c", "d"], "answer": 2, "why": "w"}}
    lesson = {"title": "L", "can": ["a", "b", "c"], "steps": [step, step]}
    have = {k: {"streams": set(v), "options": {}} for k, v in coach.STREAMS.items()}
    plan = {"title": " T ", "why": "w", "needs": [{"kind": "mic", "streams": ["mic.pitch", "mic.level", "nope"]}, {"kind": "serial", "streams": {"serial.line": {}}}, {"kind": "camera", "streams": {}, "must": False}],
            "backdrop": "camera", "setup": "s", "steps": [{"title": "a", "say": "s", "do": "d"}, {"title": "b", "do": "e"}], "safety": "", "libs": ["music", "nope", 5], "code": "```js\nconst x = live.lib.music; if (0) live.lib?.paint.q;\n```"}
    grid = {"rows": 3.9, "cols": 99, "box": {"x": 0.2, "y": 0, "w": 0, "h": 1}}
    cases = [
        ("parse", ('<think>\nThe learner wants {something}.\n</think>\n\n{"a": 1}',)),
        ("parse", ('Here you go:\n```json\n{"a": {"b": "}"}}\n```',)),
        ("parse", ('x </think> {"a": [1, 2, true, null, -1.5e2]',)),
        ("parse", ('<think>cut off',)), ("parse", ('[1, 2]',)), ("parse", ('',)), ("parse", ('{"a": 1',)), ("parse", ('no json here',)),
        ("parse", ('{"a": 1} {"b": 2}',)), ("parse", ('{"s": "\\u00e9\\n\\"q" } tail',)),
        ("hide", ("sk-secret-123", "bad key sk-secret-123 here")), ("hide", ("abc", "abc")), ("hide", ("", "text")),
        ("pictures", ([IMG, "javascript:x", IMG, 5, "data:image/svg+xml;base64,AA", "data:image/png;base64,AAAA"], 2)),
        ("pictures", ("nope", 4)), ("pictures", ([], 4)),
        ("cleanTongue", ({"lang": "es_MX", "words": [" hola ", "hola", "", 5, "x" * 81, "adios"]},)),
        ("cleanTongue", ({"lang": "ES_419", "words": [" usted ", "usted", "", 3]},)),
        ("cleanTongue", ({"lang": "es", "words": []},)), ("cleanTongue", ({"lang": "en", "words": ["hi"]},)), ("cleanTongue", ("es",)),
        ("cleanTongue", ({"lang": "es", "words": ["a"] * 100},)), ("cleanTongue", ({"words": ["a"]},)),
        ("cleanMoves", (" R  U R' U' ",)), ("cleanMoves", ("Q",)), ("cleanMoves", (" ".join(["R"] * 17),)), ("cleanMoves", (["R"],)), ("cleanMoves", ("r'2 R''",)),
        ("cleanStep", (step,)), ("cleanStep", ({**step, "check": {**step["check"], "nope": ["not a", "not b", "c", "not d"]}},)),
        ("cleanStep", ({**step, "check": {**step["check"], "nope": "x"}},)), ("cleanStep", ({**step, "check": {**step["check"], "nope": ["only one"]}},)),
        ("cleanStep", ({**step, "check": {**step["check"], "nope": ["", "", "", ""]}},)), ("cleanStep", ({**step, "moves": "R U R' U'"},)),
        ("cleanStep", ({**step, "moves": "R Q"},)), ("cleanStep", ({**step, "moves": 5},)), ("cleanStep", ({"title": "x"},)),
        ("cleanStep", ({**step, "check": {**step["check"], "answer": True}},)), ("cleanStep", ({**step, "check": {**step["check"], "answer": 9}},)),
        ("cleanStep", ({**step, "check": {**step["check"], "options": ["a", "a", "b", "c"]}},)), ("cleanStep", ({**step, "check": {**step["check"], "options": ["a", "b", "c"]}},)),
        ("cleanStep", ({**step, "title": "  "},)), ("cleanStep", ({**step, "say": 5},)), ("cleanStep", ("nope",)),
        ("cleanLesson", (lesson,)), ("cleanLesson", ({**lesson, "tongue": {"lang": "fr", "words": ["bonjour"]}},)), ("cleanLesson", ({**lesson, "tongue": "bad"},)),
        ("cleanLesson", ({**lesson, "steps": [step]},)), ("cleanLesson", ({**lesson, "steps": [step] * 8},)), ("cleanLesson", ({**lesson, "can": "none"},)), ("cleanLesson", ("x",)),
        ("text", (" a\u0001b\u007f ", 10, False)), ("text", ("abcdef", 3, False)), ("text", (5, 3, False)), ("text", (" ", 3, True)), ("text", ("é" * 10, 5, False)),
        ("number", (True, 0, 1)), ("number", (5, 0, 1)), ("number", (-5, 0, 1)), ("number", (0.5, 0, 1)),
        ("options", ("camera.grid", grid)), ("options", ("camera.grid", {"rows": 0, "cols": 2.5, "box": {"x": 0, "y": 0, "w": 0.5, "h": 1, "z": 9}})),
        ("options", ("camera.grid", "x")), ("options", ("serial.line", {"baud": 7200})), ("options", ("serial.line", {"baud": 115200})),
        ("options", ("serial.line", {"baud": True})),
        ("options", ("ble.value", {"services": "heart_rate"})), ("options", ("mic.level", {"rows": 3})),
        ("devices", ([{"kind": "mic", "name": "Mic 1", "state": "ready", "streams": ["mic.onset"]}, {"kind": "gamepad", "state": "what"}, {"kind": "nope"}, 5, {"kind": "camera", "streams": []}, {"kind": "keys", "streams": "x"}],)),
        ("devices", ("nope",)), ("devices", ([{"kind": "mic"}] * 50,)),
        ("clean", (plan, have)), ("clean", ({**plan, "needs": [{"kind": "serial"}], "code": "live.look('x')"}, have)),
        ("clean", ({**plan, "needs": [], "code": "live.look('x')"}, have)), ("clean", ({**plan, "steps": [{"title": "a", "do": "d"}]}, have)),
        ("clean", ({**plan, "code": "  "}, have)), ("clean", ({**plan, "code": "x " * 13000}, have)), ("clean", ({**plan, "title": ""}, have)),
        ("clean", ({**plan, "needs": "x"}, have)), ("clean", ({**plan, "steps": "x"}, have)), ("clean", ("x", have)),
        ("clean", ({**plan, "needs": [{"kind": "mic", "streams": {"mic.pitch": {"x": 1}}, "why": "to hear", "must": False}], "backdrop": "camera"}, have)),
    ]
    clean_have = {k: {"streams": sorted(v["streams"]), "options": v["options"]} for k, v in have.items()}
    return [(fn, (args[0], clean_have) if fn == "clean" else args) for fn, args in cases]


def py_call(fn, args):
    if fn == "hide":
        return provider.hide({"key": args[0]}, args[1])
    if fn == "parse":
        return provider.parse(args[0])
    if fn == "pictures":
        return provider.pictures(*args)
    if fn == "cleanTongue":
        return server.clean_tongue(args[0])
    if fn == "cleanMoves":
        return server.clean_moves(args[0])
    if fn == "cleanStep":
        return server.clean_step(args[0])
    if fn == "cleanLesson":
        return server.clean_lesson(args[0])
    if fn == "text":
        return coach.text(*args)
    if fn == "number":
        return coach.number(*args)
    if fn == "options":
        return coach.options(*args)
    if fn == "devices":
        return coach.devices(args[0])
    if fn == "clean":
        have = {k: {"streams": set(v["streams"]), "options": v["options"]} for k, v in args[1].items()}
        have = {k: {"streams": set(v["streams"]), "options": v["options"]} for k, v in have.items()}  # what usable() gives
        return coach.clean(args[0], have)
    raise KeyError(fn)


def js_values(cases):
    """Run the JavaScript side once for a list of cases. Gives [(ok, value_or_None)]."""
    run = subprocess.run(["node", "tests/pages.test.js", "jsonl"], input="\n".join(json.dumps(c) for c in cases) + "\n", capture_output=True, text=True, cwd=ROOT, check=True)
    return [(g["ok"], g.get("value")) for g in map(json.loads, run.stdout.splitlines())]


def mixed_out(v):
    """A cleaned step, lesson or plan with the right answer first and the other options sorted: the shuffle picked another order."""
    if not isinstance(v, dict): return v
    if "check" in v: v = {"steps": [v]}
    if "steps" not in v: return v
    steps = []
    for st in v["steps"]:
        if not isinstance(st, dict) or not isinstance(st.get("check"), dict): steps.append(st); continue
        c = st["check"]; r = c["answer"]; rest = sorted(c["options"][:r] + c["options"][r + 1:])
        nc = {**c, "options": [c["options"][r]] + rest, "answer": 0}
        if "nope" in c: nc["nope"] = [c["nope"][r], *sorted(c["nope"][:r] + c["nope"][r + 1:])]
        steps.append({**st, "check": nc})
    return {**v, "steps": steps}


def same(a, b):
    """Equal as JSON. Only the order the shuffle picked is ignored."""
    return json.loads(json.dumps(a)) == json.loads(json.dumps(b))


class Build(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.out = self.tmp / "out"

    def build(self, out=None):
        build_pages.build(out or self.out, quiet=True)
        return out or self.out

    def test_building_twice_gives_the_same_bytes(self):
        a, b = self.build(self.tmp / "a"), self.build(self.tmp / "b")
        self.build(a)  # over a folder it made itself: emptied and made again
        files = lambda d: {f.relative_to(d).as_posix(): f.read_bytes() for f in d.rglob("*") if f.is_file()}
        self.assertEqual(files(a), files(b))
        self.assertTrue((a / ".nojekyll").exists() and (a / ".static-copy").exists())
        # build() again over the same folder gives the same bytes too
        first = files(a); self.build(a); self.assertEqual(files(a), first)

    def test_it_refuses_a_folder_it_did_not_make(self):
        other = self.tmp / "mine"; other.mkdir(); (other / "keep.txt").write_text("my file")
        with self.assertRaises(SystemExit): build_pages.build(other, quiet=True)
        self.assertEqual((other / "keep.txt").read_text(), "my file")
        empty = self.tmp / "empty"; empty.mkdir(); build_pages.build(empty, quiet=True)  # an empty folder is fine
        self.assertTrue((empty / ".static-copy").exists())

    def test_the_copy_has_only_page_files(self):
        out = self.build()
        names = sorted(f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file())
        self.assertEqual([n for n in names if Path(n).suffix and Path(n).suffix.lower() not in build_pages.KINDS], [])
        self.assertFalse([n for n in names if n.endswith((".key", ".wav", ".mp3", ".pdf", ".py", ".md", ".json", ".zip"))], names)
        self.assertIn("pages.js", names); self.assertIn("prompts.js", names); self.assertNotIn("stage.js", names)
        for n in names:
            raw = (out / n).read_bytes()
            self.assertNotIn(b"/home/", raw, n)
            self.assertIsNone(re.search(rb"\bsk-[A-Za-z]", raw), n)
            if n.endswith((".js", ".html", ".css")): self.assertNotIn(b"../", raw, n)  # nothing points out of the copy
        # no source folder names from this computer
        home = str(Path.home())
        for n in names: self.assertNotIn(home.encode(), (out / n).read_bytes(), n)

    def test_index_and_stage_carry_the_server_policies(self):
        out = self.build()
        main, stage = build_pages.csp(server)
        index = (out / "index.html").read_text(); page = (out / "stage.html").read_text()
        for text, policy in ((index, main), (page, stage)):
            line = text.split("\n")[3]
            self.assertEqual(line, f'<meta http-equiv="Content-Security-Policy" content="{build_pages.html.escape(policy, quote=True)}">')
        self.assertIn("connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*", main)
        self.assertNotIn("sandbox", stage)
        order = [index.index(f'<script src="{s}">') for s in ("prompts.js", "pages.js", "app.js")]
        self.assertEqual(order, sorted(order))
        for gone in build_pages.SKIP:
            if gone.startswith(("recipes/", "sound")): self.assertNotIn(f'src="{gone}"', index)

    def test_the_prompts_are_the_real_ones_with_markers(self):
        out = self.build()
        P = json.loads((out / "prompts.js").read_text().split("=", 1)[1].rstrip().rstrip(";"))
        self.assertEqual(P["COACH"], server.COACH); self.assertEqual(P["CODE"], coach.CODE); self.assertEqual(P["LIBS"], list(coach.LIBS))
        self.assertEqual(P["STREAMS"], {k: list(v) for k, v in coach.STREAMS.items()})
        self.assertEqual(sorted(P["PRESETS"]), ["openai", "openrouter", "other"])
        self.assertNotIn("hackclub", json.dumps(P["PRESETS"]))
        for k, v in P.items():
            if isinstance(v, str): self.assertEqual(v.count("@@") % 2, 0, k)  # every marker is closed
        for k in ("LESSON_HEAD", "LESSON_LEARNER", "LESSON_MATERIAL", "LESSON_FILE", "CTX", "ASK", "FIX", "TEACH", "LOOK", "PLAN_TOP",
                  "PLAN_REST", "PLAN_LEARNER", "PLAN_BROKEN", "COACH_LOOK"):
            self.assertRegex(P[k], r"@@[a-z_]+@@", k)
        # The JS makes the same words as server.make_lesson for a given input.
        body = {"topic": "Fractions", "level": "A little bit", "notes": "half of a half", "learner": "Learns fast", "images": []}
        got = []
        with mock.patch.object(server, "ask", side_effect=lambda c, **k: (got.append(c), AI_LESSON)[1]):
            server.make_lesson(body)
        js = subprocess.run(["node", "-e", JS_PROMPT], input=json.dumps({"P": P, "fn": "lesson", "body": body}), capture_output=True, text=True, cwd=ROOT, check=True).stdout
        self.assertEqual(json.loads(js), got[0])
        body2 = {"question": "why?", "lesson": "L", "step": {"title": "t", "say": "s"}, "extra": "x"}
        with mock.patch.object(server, "ask", side_effect=lambda c, **k: (got.clear(), got.append(c), {})[2]):
            server.answer(body2)
        js = subprocess.run(["node", "-e", JS_PROMPT], input=json.dumps({"P": P, "fn": "ask", "body": body2}), capture_output=True, text=True, cwd=ROOT, check=True).stdout
        self.assertEqual(json.loads(js), got[0])


def fake_lesson(content, got):
    got.append(content)
    return AI_LESSON  # the second try also sends, so keep only the first


JS_PROMPT = r"""
const { makePages } = require('./app/pages.js');
const { P, fn, body } = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const sent = [];
const message = text => ({ choices: [{ message: { content: text } }] });
global.fetch = async (url, o) => {
  const m = JSON.parse(o.body).messages[1].content;
  if (typeof m === 'string' && m.length < 80) return new Response(JSON.stringify(message('{"ok": true}')), { status: 200 });  // the probe
  sent.push(m);
  const step = { title: 'T', say: 's', do: 'd', tiny: 't', nickname: 'n', story: 's', draw: 'x', check: { q: 'q', options: ['a', 'b', 'c'], answer: 1, why: 'w' } };
  return new Response(JSON.stringify(message(JSON.stringify({ title: 'L', can: ['a', 'b', 'c'], steps: [step, step] }))), { status: 200 });
};
global.localStorage = {}; global.window = {};
const pages = makePages(P, {});
(async () => {
  const st = await pages.api('provider', { preset: 'other', base: 'https://example.test/v1', model: 'm', key: 'sk-test-1234', remember: false });
  if (!st.ready) throw new Error('not ready');
  if (fn === 'lesson') await pages.api('lesson', body);
  else await pages.api('ask', body);
  console.log(JSON.stringify(sent[0]));
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
"""


class Parity(unittest.TestCase):
    def test_the_same_inputs_give_the_same_result_or_both_refuse(self):
        cases = parity_cases()
        self.assertGreaterEqual(len(cases), 40)
        self.assertEqual(len({fn for fn, _ in cases}), 12)
        got = js_values([{"fn": fn, "args": args} for fn, args in cases])
        refused = 0
        for (fn, args), (ok, value) in zip(cases, got):
            try:
                want = py_call(fn, args)
            except Exception:
                self.assertFalse(ok, f"{fn} {args!r:.120}: Python refused, JavaScript did not")
                refused += 1
                continue
            self.assertTrue(ok, f"{fn} {args!r:.120}: Python said {want!r:.120}, JavaScript refused")
            self.assertTrue(same(mixed_out(want), mixed_out(value)), f"{fn} {args!r:.120}: {want!r:.200} != {value!r:.200}")
        self.assertGreaterEqual(refused, 20)  # nasty inputs really are refused, not quietly dropped

    def test_shuffle_moves_the_answer_and_keeps_it_right(self):
        cases = [{"fn": "cleanStep", "args": [{"title": "T", "say": "s", "do": "d", "tiny": "t", "nickname": "n", "story": "s", "draw": "x",
                  "check": {"q": "q", "options": ["a", "b", "c", "d"], "answer": 2, "why": "w", "nope": ["n1", "n2", "n3", "n4"]}}]} for _ in range(30)]
        got = js_values(cases)
        spots = set()
        for _, step in got:
            c = step["check"]; self.assertEqual(c["options"][c["answer"]], "c"); spots.add(c["answer"])
            self.assertEqual(dict(zip(c["options"], c["nope"])), {"a": "n1", "b": "n2", "c": "", "d": "n4"})
        self.assertGreater(len(spots), 1)


if __name__ == "__main__":
    unittest.main()
