"""The copy for GitHub Pages: how it is built, that app/pages.js sends and accepts the same things as the Python side,
and the copy itself in a real browser, in a folder below another site's name as GitHub does it. Every AI is a pretend one.
The browser part is skipped where Playwright and its browser are not installed."""
import copy, functools, json, re, subprocess, sys, tempfile, threading, unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import test_lab, test_server
from test_styles import everything, full
from test_server import LESSON, PIC, STEP, brains, server
import coach, fake_ai, lesson, provider

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_pages  # noqa: E402

SECRET = re.compile(rb"\bsk-[A-Za-z0-9]{6}|/home/(?!web_user\b)[a-z]|\.config/alien")


def node(what, cases):
    """What tests/pages.test.js says about these cases."""
    out = subprocess.run(["node", "tests/pages.test.js", what], input=json.dumps({"P": build_pages.prompts(), "cases": cases}), capture_output=True, text=True, cwd=ROOT, check=True)
    return json.loads(out.stdout)


class Build(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup)
        self.out = Path(t.name) / "copy"

    def test_the_copy_in_the_repository_is_up_to_date(self):
        names = build_pages.build(self.out)
        read = lambda at: {f.relative_to(at).as_posix(): f.read_bytes() for f in at.rglob("*") if f.is_file()}
        made, kept = read(self.out), read(ROOT / "docs")
        self.assertEqual(sorted(made), names)
        self.assertEqual(sorted(n for n in made.keys() | kept.keys() if made.get(n) != kept.get(n)), [], "run python3 tools/build_pages.py")
        self.assertEqual([n for n, raw in made.items() if SECRET.search(raw)], [])
        for name in ("index.html", "stage.js", "tools/chess.js", "recipes/alien-gambit.js", "practice/code.js", "practice/runner.html", "practice/python/micropython.wasm", "practice/python/micropython.mjs", "pages.js", "prompts.js", ".nojekyll"):
            self.assertIn(name, made)
        build_pages.build(self.out)  # over its own folder, nothing old stays
        self.assertEqual(read(self.out), made)

    def test_a_folder_it_did_not_make_is_left_alone(self):
        self.out.mkdir(); (self.out / "mine.txt").write_text("mine")
        with self.assertRaises(SystemExit):
            build_pages.build(self.out)
        self.assertEqual([f.name for f in self.out.iterdir()], ["mine.txt"])

    def test_every_marker_is_whole_and_no_hack_club_choice(self):
        P = build_pages.prompts()
        self.assertEqual(sorted(P["PRESETS"]), ["openai", "openrouter", "other"])
        for name, words in P.items():
            for text in [words] if isinstance(words, str) else words.values() if isinstance(words, dict) else words if isinstance(words, (list, tuple)) else []:
                if isinstance(text, str):
                    self.assertEqual(re.sub(r"@@\w+@@", "", text).count("@@"), 0, name)


class SameAsPython(unittest.TestCase):
    def test_the_same_words_go_to_the_ai(self):
        step = {**STEP, "title": "Ünï “quotes” 🎹", "say": "two\nlines \"here\"", "do": "@@level@@ $& \\ x" * 90, "pic": {"svg": "<svg/>"}}
        here = {"lesson": "Piano " * 40, "step": step, "extra": "The cube: R U"}
        text = "data:text/plain;base64,aMOpbGxvIPCfjrk="
        keys, mic = {"kind": "keys", "state": "ready"}, {"kind": "mic", "name": 'My "mic" é\u0001', "state": "ask", "streams": ["mic.pitch"]}
        cases = [
            ["lesson", {"topic": " Piano "}], ["lesson", {"topic": "Piano", "level": "Quite a lot", "learner": "Likes frogs"}],
            ["lesson", {"topic": "Old mistakes", "mode": "practice", "learner": "x" * 3000}],
            ["lesson", {"notes": " My notes @@topic@@ $1 "}], ["lesson", {"topic": "", "images": [PIC, PIC]}],
            ["lesson", {"topic": "T", "notes": "n", "images": [PIC], "files": [{"name": "a.txt", "data": text}, {"name": "b.md", "data": text}]}],
            ["lesson", {"topic": "🎹" * 200, "level": "é" * 300, "files": [{"data": text}]}],
            ["ask", {**here, "question": " why? "}], ["ask", {"question": "why?"}],
            ["fix", {**here, "picked": "a", "right": "c", "learner": "Likes frogs"}], ["fix", {"step": step}],
            ["teach", {**here, "text": "it goes up"}],
            ["look", {**here, "images": [PIC]}], ["look", {**here, "images": [PIC, PIC, "http://x/y.png"]}],
            ["coach/plan", {"goal": "Chess"}], ["coach/plan", {"goal": "Piano", "devices": [keys, mic, {"kind": "nope"}, 5], "learner": "Likes frogs"}],
            ["coach/plan", {"goal": "Piano", "devices": [mic], "broken": {"code": "live.x();\n// @@goal@@", "error": "live.x is not a function"}}],
            ["coach/look", {"goal": "Draw", "step": {"title": "a é", "do": "b"}, "question": "Is it round?", "images": [PIC], "facts": {"n": 1.5, "list": [1, None, True]}}],
            ["coach/look", {"goal": "Draw", "step": "just words", "question": "x" * 900, "images": [PIC, PIC]}],
        ]
        opening = {**test_server.ROUTE, "kind": "strategy", "hobby": "chess", "named": "Alien Gambit", "level": "advanced", "knows": ["win"]}
        super_ = {**test_server.ROUTE, "kind": "physical", "hobby": "kendama", "named": "Superman", "level": "intermediate", "knows": ["play kendama", "spike"], "goal": "Superman, clean", "notes_are": "about_me"}
        cases += [["lesson", {"topic": "Alien Gambit", "_route": opening}], ["lesson", {"topic": "Kendama", "notes": "I can play. I want Superman $& @@goal@@", "_route": super_}],
                  ["lesson", {"topic": "Kendama", "how": "Swing @@named@@ $1", "_route": super_}], ["lesson", {"notes": "Study this. " * 90, "_route": {**test_server.ROUTE, "notes_are": "material"}}],
                  ["lesson", {"topic": "The Lucena position", "_route": {**opening, "named": "Lucena"}}], ["lesson", {"topic": "Guitar", "_route": {**test_server.ROUTE, "kind": "music", "hobby": "guitar", "goal": "Change chords."}}],
                  *(["lesson", {"topic": "T", "_route": {**test_server.ROUTE, "kind": k, "level": v}}] for k in lesson.KINDS for v in lesson.LEVELS)]
        cases += [["lesson", {"topic": "T", "style": style, "_lesson": full(style), "_route": {**test_server.ROUTE, "kind": k}}] for style in lesson.STYLES for k in lesson.KINDS]
        cases += [["fix", {**here, "step": {**step, "kind": k, "style": style}, "picked": "a"}] for style in lesson.STYLES for k in ("music", "nope")]
        sent = copy.deepcopy(cases)
        want = []
        for path, body in cases:
            if path == "lesson":  # what is asked to sort the wish, to write the lesson and to check the first step
                with brains(body.pop("_lesson", LESSON), route=body.pop("_route", test_server.ROUTE)) as said, mock.patch.object(server.lesson, "find_videos", return_value={"state": "unsure"}):
                    list(server.lesson_parts(copy.deepcopy(body)))
                want.append([said["route"][0], said["lesson"][0], said["lesson"][1], next(c for c in said["check"] if "Steps before it: []" in c)])
                continue
            got = []
            with mock.patch.object(server, "ask", side_effect=lambda content, **k: got.append(content) or {}):
                try:
                    server.ROUTES["/api/" + path](copy.deepcopy(body))
                except provider.Oops:
                    pass
            want.append(got[:1])
        for (path, body), ours, theirs in zip(cases, want, node("prompts", sent)):
            with self.subTest(path, body=str(body)[:60]):
                calm = lambda t: re.sub(r'"options": \[[^\]]*\], "answer": \d', '"options": ANY', t) if isinstance(t, str) else [calm(x) for x in t] if isinstance(t, list) else {k: calm(x) for k, x in t.items()} if isinstance(t, dict) else t  # the order is shuffled
                self.assertEqual([calm(t) for t in theirs], [calm(t) for t in ours])

    def test_the_same_answers_are_taken_and_refused(self):
        c, have = STEP["check"], {k: list(v) for k, v in coach.STREAMS.items() if k != "serial"}
        plan = {"title": " T ", "why": "w", "needs": [{"kind": "mic", "streams": ["mic.pitch", "nope"]}, {"kind": "serial", "streams": {"serial.line": {}}}], "backdrop": "camera",
                "steps": [{"title": "a", "say": "s", "do": "d"}, {"title": "b", "do": "e"}], "libs": ["music", "nope", 5], "code": "```js\nconst x = live.lib?.paint;\n```"}
        quiz = lambda **more: {**STEP, "check": {**c, **more}}
        cases = [["parse", t] for t in (
            '{"a": 1}', '<think>\nIt wants {something}.\n</think>\n{"a": 1}', 'x </think> {"a": [1, 2]}', '<think>cut off {"a": 1}', 'Here:\n```json\n{"a": {"b": "}"}}\n```', 'Okay {"a": "\\"}"} done',
            '{"a": "two\nlines\tand a tab"}', '{"a": 1} {"b": 2}', '{"a": 1', "[1, 2]", "", "no", '{"a": nope}', '{"code": "a\\\\"}')]
        cases += [["cleanTongue", t] for t in ({"lang": "es_MX", "words": [" hola ", "hola", "", 5, "x" * 81, "adios"]}, {"lang": "en", "words": ["hi"]}, {"lang": "es", "words": []}, {"words": ["a"]}, "es", None, {"lang": "es", "words": ["a"] * 99})]
        cases += [["cleanMoves", m] for m in (" R  U R' U' ", "Q", " ".join("R" * 17), ["R"], "r'2 R''", "", None)]
        cases += [["cleanStep", s] for s in (STEP, *({**STEP, "title": t} for t in ("Step 2: the compressor", "step 3 - Go", "Step 4:", "Step 5 is hard", "Em: middle finger on string 5 at fret 2, ring finger on string 4 at fret 2")), quiz(nope=["r turns it", "e4 is it", "the cat", "Ja!"]), quiz(nope=["not a", "not b", "c", "not d"]), quiz(nope="x"), quiz(nope=["one"]), quiz(nope=[None, "", "", ""]), {**STEP, "moves": "R U"}, {**STEP, "moves": 5}, quiz(options=[1, 2, 3], answer=0),
                  quiz(answer=True), quiz(answer=9), quiz(answer=-1), quiz(answer="2"), quiz(options=["a", "a", "b"]), quiz(options=["a", "b"]), {**STEP, "title": " "}, {**STEP, "say": 5}, {"title": "x"}, "nope", None)]
        plainer = {k: v for k, v in STEP.items() if k != "draw"}
        cases += [["cleanStep", s] for s in (plainer, {**plainer, "tool": {"type": "form", "cues": ["a"]}}, {**plainer, "tool": "form"}, {**STEP, "draw": 5}, {**STEP, "tool": {"type": 5}})]
        cases += [["cleanRoute", r, "Topic"] for r in ({}, test_server.ROUTE, {"kind": "nope", "level": "pro", "knows": "x"}, {"kind": "music", "level": "advanced", "knows": [" a  b ", "", 5, "c", "d", "e"], "named": "n" * 99, "goal": 5, "notes_are": "x", "hello": "Hi\nyou"})]
        code = {**plainer, "tool": {"type": "code", "lang": "python", "starter": "def f():\n    pass", "tests": [{"call": "f()", "want": "1"}]}}
        cases += [["problem", s, k] for s, k in ((plainer, "knowledge"), (plainer, "physical"), (plainer, "code"), (code, "code"), ({**plainer, "say": "It is 5? No, it is 6."}, "knowledge"), ({**plainer, "tool": {"type": "chess"}}, "physical"))]
        chess = lambda **t: {**plainer, "tool": {"type": "chess", **t}}
        cases += [["board", s] for s in (plainer, chess(before=["e4", "e5"], line=[{"move": "Nf3", "why": "w"}, {"move": "Nc6"}]), chess(moves=["e4", "c5"], **{"from": 1}), chess(fen="1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", line=[{"move": "Rd1+"}]),
                  chess(fen="4k3/8/8/8/8/8/8/4K2R b - - 0 1", line=[{"move": "Ke7"}, {"move": "Rh7+"}]), chess(line=[{"move": "Ke2"}]), chess())]
        cases += [["problem", chess(line=[{"move": "e4"}]), "strategy"]]
        said = lambda **more: {**chess(before=["e4", "e5"], line=[{"move": "Nf3"}, {"move": "d6"}, {"move": "Bb5+"}]), **more}
        ask = lambda *options: {"check": {**c, "options": list(options)}}
        cases += [["board", s] for s in (said(), said(say="Bb5+ hurts, Nxe5+ does not"), said(do="Play Ng5+!"), said(**ask("Nc3", "2.Bc4", "f7", "Ke2")), said(**ask("Nh7", "a", "b", "c")), said(**ask("O-O", "a", "b", "c")))]
        ends = lambda why, n=4: chess(fen="1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", line=[{"move": m, "why": why} for m in "Rd1+ Ke7 Rd4 Ra1".split()[:n]])
        cases += [["board", ends(w)] for w in ("Black checks from behind", "another check", "waits, then checks", "checks if it can", "a check")]
        cases += [["repeated", ends("a"), b] for b in ([], [ends("b")], [plainer, ends("b", 3), ends("c")], [chess(moves=["e4"])])] + [["repeated", plainer, [plainer]]]
        rows = [{"step": n, "teach": f"idea  {n}", "do": "try it", **({"facts": "E is right"} if n == 3 else {})} for n in (2, 3, 4)]
        cases += [["planned", d] for d in ({"plan": rows}, {"plan": rows[:2]}, {"plan": [*rows[:2], {"teach": "x"}]}, {"plan": [5, *rows, rows[0]]}, {"plan": "x"}, {})]
        codes = lambda *calls: {**plainer, "tool": {"type": "code", "tests": [{"call": c, "want": "1"} for c in calls]}}
        cases += [["repeated", codes("a(1)", "a(2)"), b] for b in ([codes("a(2)", "a(1)")], [plainer, codes("a(1)")], [codes()])] + [["repeated", codes(), [codes()]]]
        cases += [["found", d] for d in ({"mistakes": [{"quote": "a  b", "truth": "c."}, {"truth": "d"}, {"quote": "x"}, 5, {"quote": 3, "truth": "e"}, {"truth": "sixth"}]}, {"mistakes": "x"}, {"mistakes": None}, {})]
        found_in = lesson.clean_route({"kind": "strategy", "level": "advanced", "goal": "g", "hobby": "chess", "knows": ["a", "b"]}, "t")
        cases += [["findPrompt", found_in, {}, [plainer, ends("b")], n] for n in (0, 1)]
        cases += [["planPrompt", found_in, {}, notes, plainer] for notes in ("", "I can  \n juggle")]
        cut = lambda task, n, total: {**plainer, "tool": {"type": "timeline", "task": task, "total": total, "shots": [{"name": "a", "secs": 5}] * n}}
        cases += [["problem", cut(*x), "creative"] for x in (("Trim every shot to 2 seconds or less.", 4, 20), ("No shot longer than 2.5 seconds.", 8, 30), ("no shot longer than 2.5 s", 8, 20), ("Make it 12 seconds long.", 4, 60), ("Cut", 4, None))]
        cases += [["cleanLesson", {**LESSON, "kind": k}] for k in ("physical", "nope", 5)]
        cases += [["cleanLesson", d] for d in (LESSON, {**LESSON, "tongue": {"lang": "fr", "words": ["bonjour"]}}, {**LESSON, "tongue": "x"}, {**LESSON, "can": ["a"] * 5}, {**LESSON, "steps": [STEP]}, {**LESSON, "steps": [STEP] * 8}, {**LESSON, "title": ""}, "x")]
        cases += [["options", s, o] for s, o in (("camera.grid", {"rows": 3.9, "cols": 99, "box": {"x": .2, "y": 0, "w": 0, "h": 1}}), ("camera.grid", {"rows": True, "box": {"x": 0, "y": 0, "w": .5, "h": 1, "z": 9}}), ("camera.grid", "x"),
                  ("serial.line", {"baud": 7200}), ("serial.line", {"baud": 9600}), ("ble.value", {"services": ["heart_rate", "x" * 41, 7, -1, 65536, "a b"]}), ("mic.level", {"rows": 3}))]
        cases += [["devices", d] for d in ([{"kind": "mic", "name": "Mic", "state": "ready", "streams": ["mic.onset"]}, {"kind": "gamepad", "state": "what"}, {"kind": "nope"}, 5, {"kind": "camera", "streams": []}], "x", [{"kind": "mic"}] * 50)]
        cases += [["cleanPlan", {**plan, **more}, have] for more in ({}, {"needs": []}, {"needs": [], "code": "live.look('x')"}, {"needs": [{"kind": "serial"}]}, {"needs": [{"kind": "camera", "must": False}]}, {"needs": "x"}, {"steps": "x"},
                  {"steps": [{"title": "a", "do": "d"}]}, {"steps": [{"title": "a", "do": "d"}] * 12}, {"code": " "}, {"code": "x" * 25000}, {"title": 5}, {"libs": None}, {"setup": "a\u0000b", "safety": "s" * 999})]
        for style in lesson.STYLES:
            good = everything(style)
            cases += [["cleanStep", s, style] for s in (good, *({k: v for k, v in good.items() if k != less} for less in good), {**good, "tool": {"type": "chess"}}, {**good, "lines": "x"}, {**good, "lines": ["a"] * 13}, {**good, "talk": "x"}, {**good, "say": "x" * 400}, {**good, "moves": "R U"})]
            cases += [["problem", s, k, style] for s in (good, {"title": "x"}, {"title": "x", "moves": "R"}) for k in lesson.KINDS]
            cases += [["planPrompt", {**found_in, "kind": k, "style": style}, {}, "", good] for k in lesson.KINDS] + [["findPrompt", {**found_in, "style": style}, {}, [server.clean_step(good, style)] * 2, 1]]
        cases += [["planned", {"plan": rows}, 2], ["cleanRoute", {"style": "audio"}, "T"], ["cleanRoute", {"style": ["audio"]}, "T"]]
        for tool in ({"chords": [["C3", "E4", "G4"], ["F3", "A4", "C5"]]}, {"how": "together", "notes": ["Bb2", "D4", "F4"], "fingers": [1, 3, 5]}, {"how": "together", "notes": ["C2", "C4", "E4", "G4"]}, {"chords": "x"}, {"how": "together", "notes": 5}):
            cases += [["cleanStep", {**everything("hands"), "do": "Play C3, E4, G4 and Bb2, D4, F4 with fingers 1 3 5.", "tool": {"type": "piano", **tool}}, "hands"]]
        for say in ("One. " + "a" * 400, "Set it down - " + "b " * 200, "é" * 400, "Is it? Yes! " + "c, " * 150, "x" * 299 + ". y"):
            cases += [["cleanStep", {**everything("hands"), "say": say}, "hands"]]
        # How long a lesson gets, and the things that projects.py knows.
        wants = [({"kind": "physical", "hobby": "origami", "goal": "Fold an origami crane"}, "crane"), ({"kind": "strategy", "hobby": "cube", "goal": "Roux first block"}, "Roux"), ({"kind": "strategy", "hobby": "cube", "goal": "learn"}, "Roux second block"),
                 ({"kind": "strategy", "hobby": "chess", "goal": "find tactics", "parts": ["a", "b", "c", "d", "e"]}, "tactics"), ({"kind": "music", "hobby": "piano", "goal": "play chords", "parts": list("abcdefghij")}, "piano"), ({"kind": "music", "hobby": "guitar", "goal": "play chords"}, "guitar"), ({"kind": "knowledge", "goal": "g", "parts": "x"}, "t")]
        for raw, topic in wants:
            for level in lesson.LEVELS:
                cases += [["cleanRoute", {**raw, "level": level}, topic, "Quite a lot"]]
                for style in ("", *lesson.STYLES):
                    r = {**lesson.clean_route({**raw, "level": level}, topic), "style": style}
                    p = lesson.project_of(r, topic); long = lesson.settle(r, p, topic); facts = {"state": "project", "project": p} if p else {}
                    cases += [["projectOf", r, topic], ["settle", r, p, topic], ["settle", r, p, topic, True], ["countWords", long], ["planPrompt", long, facts, "", plainer], ["findPrompt", long, facts, [plainer, plainer], 1]]
                    cases += [["readyPlan", long]] if long["shows"] else []
        sure = {"state": "project", "project": next(p for p in lesson.projects.PROJECTS if p.get("asks"))}
        cases += [["stranger", s, f] for s in (plainer, chess(fen="8/8/8/8/8/8/8/8 w - - 0 1"), chess(), chess(fen=lesson.projects.TACTIC_ROWS[-1][2])) for f in (sure, {})]
        cases += [["setBoard", {"tool": {"type": "chess", "before": ["e4"], "line": [{"move": m, "why": "w"} for m in moves.split()]}}, f] for moves in (lesson.projects.TACTIC_ROWS[-1][3], lesson.projects.TACTIC_ROWS[-4][3], "e4 e5") for f in (sure, {})]
        cases += [["cleanStep", everything(style), style, show] for style in lesson.STYLES for show in ({"fold": "crane-1"}, {"cube": {"keep": "left"}}, next(p for p in lesson.projects.PROJECTS if p["name"] == "Roux first block")["show"][0], {})] + [["problem", {"title": "x", "cube": {"keep": "left"}}, "strategy", "hands"], ["problem", {"title": "x", "fold": "a"}, "physical", "visual"], ["problem", {"title": "x", "fold": "a"}, "physical", "hands"]]
        ours = {"projectOf": lesson.project_of, "settle": lesson.settle, "countWords": lesson.count_words, "readyPlan": lesson.ready_plan, "setBoard": lesson.set_board, "stranger": lesson.stranger, "parse": provider.parse, "cleanRoute": lesson.clean_route, "problem": lesson.problem, "board": lambda s: list(lesson.board(s)), "repeated": lesson.repeated, "found": lesson.found, "findPrompt": lesson.find_prompt, "planned": lesson.planned, "planPrompt": lesson.plan_prompt, "cleanTongue": server.clean_tongue, "cleanMoves": server.clean_moves, "cleanStep": server.clean_step, "cleanLesson": server.clean_lesson, "options": coach.options,
                "devices": coach.devices, "cleanPlan": lambda d, have: coach.clean(d, {k: set(v) for k, v in have.items()})}

        def plain(v):
            """Without the order the shuffle picked."""
            if isinstance(v, dict) and "options" in v and "answer" in v:
                nope = v.get("nope") or [""] * len(v["options"])
                return {**v, "options": sorted(zip(v["options"], nope)), "answer": v["options"][v["answer"]], "nope": None}
            return {k: plain(x) for k, x in v.items()} if isinstance(v, dict) else [plain(x) for x in v] if isinstance(v, list) else v
        for (fn, *inputs), theirs in zip(cases, node("answers", cases)):
            with self.subTest(fn, inputs=str(inputs)[:100]):
                try:
                    want = {"value": ours[fn](*copy.deepcopy(inputs))}
                except (KeyError, TypeError, ValueError, AttributeError):
                    want = None
                self.assertEqual(plain(theirs), plain(want))


class Static(SimpleHTTPRequestHandler):
    """GitHub Pages in short: files only, below /alien, and no safety headers."""
    asked = []

    def do_GET(self):
        self.asked.append(self.path)
        if not self.path.startswith("/alien/"):
            return self.send_error(404)
        self.path = self.path.removeprefix("/alien")
        super().do_GET()

    def do_POST(self):
        self.asked.append("POST " + self.path); self.send_error(405)

    def log_message(self, *a):
        pass


class OpenAI(fake_ai.Handler):
    """The pretend AI, but it answers web pages, as OpenRouter and OpenAI do."""
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Access-Control-Allow-Headers", "authorization, content-type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204); self.send_header("Content-Length", "0"); self.end_headers()


@unittest.skipUnless(test_lab.sync_playwright, "Playwright is not installed")
class InTheBrowser(unittest.TestCase):
    launch = classmethod(test_lab.Lab.launch.__func__)
    until, run_widget, to_lab, connect = (getattr(test_lab.Lab, n) for n in ("until", "run_widget", "to_lab", "connect"))
    # The walls around AI code hold here too, where a meta tag has to do the work of the server's headers.
    for name in ("test_widget_code_can_not_get_out", "test_the_policy_holds_even_without_the_second_lock", "test_the_frame_can_not_be_steered_to_another_site", "test_every_ready_recipe_passes_the_check"):
        locals()[name] = getattr(test_lab.Lab, name)
    del name

    @classmethod
    def setUpClass(cls):
        cls.play = test_lab.sync_playwright().start(); cls.addClassCleanup(cls.play.stop)
        try:
            cls.browser = cls.launch()
        except Exception:
            raise unittest.SkipTest("Playwright has no browser here")
        cls.addClassCleanup(cls.browser.close)
        t = tempfile.TemporaryDirectory(); cls.addClassCleanup(t.cleanup)
        build_pages.build(Path(t.name) / "copy")
        s, wire = (ThreadingHTTPServer(("127.0.0.1", 0), h) for h in (functools.partial(Static, directory=t.name + "/copy"), test_lab.Tripwire))
        for x in (s, wire):
            threading.Thread(target=x.serve_forever, daemon=True).start()
            cls.addClassCleanup(x.server_close); cls.addClassCleanup(x.shutdown)
        cls.url, cls.away = f"http://localhost:{s.server_address[1]}/alien", f"127.0.0.1:{wire.server_address[1]}"

    def setUp(self):
        test_lab.Tripwire.hits.clear(); Static.asked.clear()
        p = mock.patch.object(test_lab, "URL", self.url); p.start(); self.addCleanup(p.stop)

    def ai(self):
        ai = fake_ai.Fake(key="sk-pretend-1"); ai.server.RequestHandlerClass = type("H", (OpenAI,), {"ai": ai})
        ai.start(); self.addCleanup(ai.stop)
        return ai

    def open(self, script="", also=""):
        c = self.browser.new_context(viewport={"width": 1280, "height": 720}, permissions=["camera", "microphone", "midi"]); self.addCleanup(c.close)
        c.add_init_script(test_lab.START)
        if script:
            c.add_init_script(script)
        p = c.new_page(); p.set_default_timeout(15000)
        errors, self.other = [], []
        p.on("pageerror", lambda e: errors.append(str(e))); self.addCleanup(lambda: self.assertEqual(errors, []))

        def stop(r):
            self.other.append(r.request.url); r.abort()
        p.route(lambda u: not u.startswith(self.url) and self.away not in u and not (also and u.startswith(also)), stop)
        p.goto(self.url + "/")
        p.wait_for_selector("nav.teeth")
        return p

    def set_up_ai(self, p, ai, remember=False):
        p.click("#settings"); p.wait_for_selector("#aiform")
        if p.input_value("[name=preset]") != "other":  # else it is the saved one, and this changes it
            p.select_option("[name=preset]", "other")
        p.fill("[name=base]", ai.url); p.fill("[name=key]", "sk-pretend-1"); p.fill("[name=model]", "fake-small")
        p.set_checked("[name=remember]", remember)
        p.click("#aiform .btn.go"); p.wait_for_selector("#ainote:has-text('It works')")
        p.click("[data-x]")

    def test_it_works_at_once_without_a_key(self):
        p = self.open()
        p.click("[data-now=thermodynamics]"); p.click("[data-style=visual]"); p.wait_for_selector(".see .pt canvas")  # it asks once how you learn best
        for style, part in (("hands", ".todo"), ("audio", "#pod"), ("memorize", ".pt-flash")):
            p.click("#home"); p.click(f"[data-once={style}]"); p.click("[data-now=thermodynamics]"); p.wait_for_selector(part)
        p.click("#home")
        p.evaluate("tab = 'roux'; home()"); p.wait_for_selector(".course svg")
        p.evaluate("teach(Roux.lessons[0], 0)"); p.wait_for_selector("#did"); p.click("#home")
        p.evaluate("tab = 'learn'; home()"); p.click("[data-ready]:has-text('The Alien Gambit')"); p.wait_for_selector("#start"); p.click("#start"); p.wait_for_selector(".lab-stage iframe")
        p.wait_for_timeout(1000); p.click("#stop"); p.wait_for_selector("#again")
        self.assertEqual([a for a in Static.asked if not a.startswith("/alien/") or "/api/" in a or "/vision/" in a], [])  # nothing asks for a server
        self.assertEqual([u for u in self.other if "youtube" not in u and "ytimg" not in u], [])
        p.click("#home"); self.to_lab(p, "underwater basket weaving")
        self.assertIn("needs an AI key", p.inner_text("#labwhy"))

    def test_hack_club_is_named_and_sends_nothing(self):
        p = self.open()
        p.click("#settings"); p.wait_for_selector("#aiform")
        self.assertEqual(p.input_value("[name=preset]"), "openrouter"); self.assertFalse(p.is_visible("#nope"))
        self.assertIn("voice of your browser", p.inner_text("#voice"))
        p.select_option("[name=preset]", "hackclub")
        self.assertIn("does not work on this web page", p.inner_text("#nope")); self.assertFalse(p.is_visible("[name=key]")); self.assertFalse(p.is_visible("#aiform .btn.go"))
        p.select_option("[name=preset]", "openrouter"); self.assertTrue(p.is_visible("[name=key]"))
        self.assertEqual(self.other, [])

    def test_a_key_of_your_own_makes_lessons_and_labs(self):
        ai = self.ai(); p = self.open(also=ai.url)
        self.set_up_ai(p, ai)
        ai.replies.append(LESSON)
        p.evaluate("cook({ topic: 'Knots', level: 'Nothing yet' })"); p.wait_for_selector("#did")
        self.assertTrue(any("Topic: Knots" in r["body"]["messages"][1]["content"] for r in ai.requests))
        # A broken widget is caught by the check and repaired once.
        plan = {**fake_ai.DRAWING, "needs": [], "backdrop": None}
        ai.replies += [{**plan, "code": "nope();"}, {**plan, "code": "live.button('Fixed', () => 1); live.draw(g => { g.fillStyle = '#fff'; g.fillRect(9, 9, 90, 90); });"}]
        p.click("#home"); self.to_lab(p, "knots"); p.wait_for_selector("#start:not([disabled])")
        self.assertIn("nope is not defined", ai.requests[-1]["body"]["messages"][1]["content"])
        p.click("#start"); p.wait_for_selector(".widget-buttons >> text=Fixed"); p.click("#stop")
        self.assertEqual({r["auth"] for r in ai.requests}, {"Bearer sk-pretend-1"})
        # The key is in this tab only. Then it is remembered, and then removed.
        self.assertNotIn("sk-pretend", p.evaluate("JSON.stringify(localStorage)"))
        p.reload(); self.until(p, "hasKey")
        self.set_up_ai(p, ai, remember=True); self.assertIn("sk-pretend", p.evaluate("JSON.stringify(localStorage)"))
        p.click("#settings"); p.click("[data-rm]"); p.click("[data-rm]"); p.wait_for_selector("text=No AI is set up yet")
        self.assertNotIn("sk-pretend", p.evaluate("JSON.stringify([localStorage, sessionStorage])")); self.assertFalse(p.evaluate("hasKey"))

    def test_an_ai_that_does_not_answer_web_pages_is_said_plainly(self):
        ai = fake_ai.Fake().start(); self.addCleanup(ai.stop); p = self.open(also=ai.url)
        p.click("#settings"); p.select_option("[name=preset]", "other"); p.fill("[name=base]", ai.url); p.fill("[name=model]", "m"); p.click("#aiform .btn.go")
        p.wait_for_selector("#ainote:has-text('allows web pages to use it')")
        self.assertEqual(p.locator(".brains li").count(), 0)


if __name__ == "__main__":
    unittest.main()
