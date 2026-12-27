"""python -m unittest tests/test_server.py  (no internet and no key needed)"""
import base64, contextlib, hashlib, http.client, io, json, math, os, re, subprocess, sys, tempfile, threading, unittest, wave
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest import mock
TMP = tempfile.mkdtemp()
os.environ.update(ALIEN_PORT=os.environ.get("ALIEN_TEST_PORT", "8429"), ALIEN_CONFIG=TMP + "/c", ALIEN_CACHE=TMP + "/v", ALIEN_ENGINE=TMP + "/e", ALIEN_FACTS=TMP + "/f")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server

# These tests write and delete keys, voices and models. Someone imported the server too early: stop before anything real is touched.
if any(not str(d).startswith(tempfile.gettempdir()) for d in (server.CONFIG, server.CACHE, server.ENGINE, server.lesson.CACHE)):
    raise SystemExit("The tests would use your real settings folder, so nothing was run. Import test_server before server or lesson.")

STEP = {"title": "T", "say": "s", "do": "d", "tiny": "t", "nickname": "n", "story": "s", "draw": "x", "check": {"q": "q", "options": ["a", "b", "c", "d"], "answer": 2, "why": "w"}}
LESSON = {"title": "L", "can": ["a", "b", "c"], "steps": [STEP, STEP]}
GOOD = "<svg><sticker e='\N{MOUTH}' x='60' y='200' size='200'/><arrow points='300,300 500,300' color='#2f9bff'/><rect x='520' y='200' width='100' height='90' fill='#ffc21a'/><circle cx='700' cy='300' r='40'/><text x='60' y='500' font-size='30'>Lips</text><text x='520' y='500' font-size='30'>Mouthpiece</text></svg>"
PIC = "data:image/jpeg;base64,AAAA"


def wav(seconds, rate=24000):
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setparams((1, 2, rate, 0, "NONE", ""))
        w.writeframes(b"\0\0" * int(rate * seconds))
    return base64.b64encode(out.getvalue()).decode()


ROUTE = {"kind": "knowledge", "hobby": "x", "level": "beginner", "goal": "Know x.", "notes_are": "none"}


@contextlib.contextmanager
def brains(*lessons, route=ROUTE, check=None):
    """A pretend AI for whole lessons: it sorts the wish, writes these lessons one after the other in small pieces, and checks each step."""
    left, said = list(lessons), {"route": [], "lesson": [], "check": []}

    def ask(content, **k):
        first = "route" if content.startswith("Sort this") else "check"
        said[first].append(content)
        return route if first == "route" else check(content) if check else {"wrong": False}

    def live(content, *a, **k):
        said["lesson"].append(content)
        text = json.dumps(left.pop(0) if len(left) > 1 else left[0])
        return (text[i:i + 17] for i in range(0, len(text), 17))
    with mock.patch.object(server, "ask", side_effect=ask), mock.patch.object(server, "ask_live", side_effect=live):
        yield said


YELL = "MY GAMBIT!\n MY LEGACY!  Let's go!"

class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown(); cls.s.server_close()

    def call(self, method, path, body=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=10)
        h = {"Host": f"localhost:{server.PORT}", **({"Content-Type": "application/json"} if body is not None else {}), **headers}
        c.request(method, path, json.dumps(body) if body is not None else None, h)
        r = c.getresponse(); raw = r.read(); c.close()
        return r.status, raw

    def test_page_and_status(self):
        self.assertEqual(self.call("GET", "/")[0], 200)
        self.assertFalse(json.loads(self.call("GET", "/api/status")[1])["key"])

    def test_other_sites_are_blocked(self):
        self.assertEqual(self.call("GET", "/api/status", Host="evil.test")[0], 403)
        self.assertEqual(self.call("POST", "/api/ask", {"question": "x"}, Origin="https://evil.test")[0], 403)
        self.assertEqual(self.call("POST", "/api/ask", {"question": "x"}, **{"Content-Type": "text/plain"})[0], 403)

    def test_source_files_are_not_served(self):
        for p in ("/../server.py", "/server.py", "/%2e%2e/server.py"):
            self.assertEqual(self.call("GET", p)[0], 404)

    def test_no_key_gives_plain_words(self):
        code, raw = self.call("POST", "/api/lesson", {"topic": "x"})
        self.assertEqual(code, 401); self.assertIn("Settings", json.loads(raw)["error"])

    def test_no_money_says_when_it_comes_back(self):
        server.CONFIG.mkdir(parents=True, exist_ok=True); server.KEY_FILE.write_text("sk-test-test-test"); self.addCleanup(server.KEY_FILE.unlink)
        broke = server.urllib.error.HTTPError("u", 402, "no", {}, None)
        with mock.patch.object(server.urllib.request, "urlopen", side_effect=broke):
            code, raw = self.call("POST", "/api/ask", {"question": "x"})
        d = json.loads(raw); back = server.datetime.fromisoformat(d["back"])
        self.assertEqual((code, back.hour, back.minute, back.utcoffset().total_seconds()), (402, 0, 0, 0))
        self.assertTrue(0 < (back - server.datetime.now(server.timezone.utc)).total_seconds() <= 86400)
        self.assertNotIn("UTC", d["error"])

    def test_a_bad_link_is_marked_as_the_link(self):
        code, raw = self.call("POST", "/api/lesson", {"topic": "x", "link": "not a real link"})
        self.assertEqual((code, json.loads(raw)["field"]), (400, "link"))

    def test_a_topic_has_a_length_limit(self):
        with brains(LESSON) as said:
            server.make_lesson({"topic": "q" * 400})
        for words in (said["route"][0], said["lesson"][0]):
            self.assertIn("q" * 100, words); self.assertNotIn("q" * 101, words)

    def test_every_cube_move_mark_is_said_tick(self):
        server.PIPER.parent.mkdir(parents=True, exist_ok=True); server.PIPER.touch()
        self.addCleanup(server.PIPER.unlink)
        with mock.patch.object(server.alien_voice, "say", return_value=b"RIFF") as say:
            server.speech("Bite one: R U R', F'. Then M' U'. l'eau, f'instance.")
        self.assertEqual(say.call_args[0][1], "Bite one: R U R tick, F tick. Then M tick U tick. l'eau, f'instance.")

    def test_bad_answer_is_retried_then_ok(self):
        bad = {**LESSON, "steps": [{**STEP, "check": {**STEP["check"], "answer": 9}}] * 2}
        with brains(bad, LESSON) as said:
            self.assertEqual(server.make_lesson({"topic": "x"})["title"], "L"); self.assertEqual(len(said["lesson"]), 4)  # step 1 twice, then the others twice, because one was missing
        with brains(bad) as said, self.assertRaises(server.Oops):
            server.make_lesson({"topic": "x"})

    def live(self, body):
        """The parts as the page gets them, one per line."""
        code, raw = self.call("POST", "/api/lesson", {**body, "live": True})
        self.assertEqual(code, 200)
        return [json.loads(line) for line in raw.decode().splitlines()]

    def test_a_lesson_arrives_part_by_part(self):
        with brains(LESSON):
            parts = self.live({"topic": "x"})
        self.assertEqual([p["part"] for p in parts], ["stage", "plan", "stage", "title", "step", "step", "step", "step", "done"])
        self.assertEqual((parts[3]["title"], [p["i"] for p in parts[4:8]], parts[8]["can"]), ("L", [0, 1, 2, 3], ["a", "b", "c"]))

    def test_step_1_comes_first_and_the_others_are_written_with_it_in_view(self):
        one = {"title": "L", "tongue": {"lang": "es", "words": ["hola"]}, "steps": [{**STEP, "title": "One"}, {**STEP, "title": "Too many"}], "plan": ["say hola", "ask back"]}
        rest = {"tongue": {"lang": "es", "words": ["adios"]}, "steps": [{**STEP, "title": t} for t in ("Two", "Three", "Four", "Five")], "can": ["a"]}
        with brains(one, rest) as said:
            parts = self.live({"topic": "x"})
        self.assertEqual([p["step"]["title"] for p in parts if p["part"] == "step"], ["One", "Two", "Three", "Four"])
        self.assertEqual([p["tongue"]["words"] for p in parts if p.get("tongue")], [["hola"], ["hola", "adios"]])  # known before step 1 is on the screen
        self.assertIn("ONLY step 1", said["lesson"][0]); self.assertIn("say hola / ask back", said["lesson"][1]); self.assertIn('"title": "One"', said["lesson"][1])

    def test_a_garbled_plan_is_asked_for_once_more(self):
        """Seen on December 26: a chess wish came back without a kind, and got word cards in place of a board."""
        answers = [{"kind": "strat", "goal": "Win/deal"}, {**ROUTE, "kind": "strategy", "goal": "Win a game."}]
        with brains(LESSON) as said:
            real = server.ask
            with mock.patch.object(server, "ask", side_effect=lambda c, **k: answers.pop(0) if c.startswith("Sort this") else real(c, **k)):
                parts = self.live({"topic": "chess"})
        self.assertEqual(([p["kind"] for p in parts if p["part"] == "plan"], answers), (["strategy"], []))

    def test_steps_that_are_missing_are_asked_for_once_more(self):
        one, two, rest = ({"title": "L", "steps": [{**STEP, "title": t} for t in names]} for names in (["One"], ["Two"], ["Three", "Four"]))
        with brains(one, two, rest) as said:
            parts = self.live({"topic": "x"})
        self.assertEqual([p["step"]["title"] for p in parts if p["part"] == "step"], ["One", "Two", "Three", "Four"])
        self.assertIn("ONLY steps 2, 3 and 4.", said["lesson"][1]); self.assertIn("ONLY steps 3 and 4.", said["lesson"][2]); self.assertIn('"title": "Two"', said["lesson"][2])

    def test_a_check_that_can_not_be_read_is_asked_again_without_thinking(self):
        asked = []

        def ask(content, think=True, **k):
            asked.append(think)
            if think:
                raise server.Oops("scrambled", 502)
            return {"wrong": False}
        with mock.patch.object(server, "ask", side_effect=ask):
            self.assertEqual(server.look_again("x"), {"wrong": False})
            self.assertEqual(asked, [server.THINK, False]); asked.clear()
            self.assertEqual(server.mistakes("x"), ""); self.assertEqual(asked, [server.THINK, False])

    def test_a_tool_that_failed_in_the_page_is_repaired(self):
        chess = lambda *line: {**STEP, "tool": {"type": "chess", "before": ["e4"], "line": [{"move": m, "why": "w"} for m in line], "side": "black"}}
        body = {"step": chess("Nf3"), "why": "move 2, Nf3, is not allowed", "plan": {"kind": "strategy", "goal": "chess"}}
        with mock.patch.object(server, "ask", side_effect=lambda c, **k: self.assertIn("move 2, Nf3, is not allowed", c) or {"wrong": True, "why": "w", "new": chess("e5", "Nf3")}):
            code, raw = self.call("POST", "/api/mend", body)
        self.assertEqual((code, json.loads(raw)["step"]["tool"]["line"][0]["move"]), (200, "e5"))
        with mock.patch.object(server, "ask", side_effect=lambda c, **k: {"wrong": True, "why": "w", "new": chess("Ke4")}):
            self.assertEqual(self.call("POST", "/api/mend", body)[0], 502)  # still not legal: it is not handed out
        self.assertEqual(self.call("POST", "/api/mend", {"step": {"title": "x"}})[0], 400)

    def test_the_code_runner_page_is_a_cage(self):
        c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=10)
        for path, caged in (("/practice/runner.html", True), ("/stage.html", True), ("/", False)):
            c.request("GET", path, headers={"Host": f"localhost:{server.PORT}"}); r = c.getresponse(); r.read()
            rule = r.getheader("Content-Security-Policy")
            self.assertEqual(rule.startswith("sandbox allow-scripts; default-src 'none'"), caged, path)
            if caged:
                self.assertIn("connect-src 'none'", rule); self.assertNotIn("allow-same-origin", rule)

    def test_a_mistake_found_later_is_sent_as_a_repaired_step(self):
        find = lambda words: {"mistakes": [{"quote": "It is 5", "truth": "It is 4."}, {"quote": "x"}, 7]} if words.startswith("You are the strict") else {"wrong": True, "why": "It was 4.", "new": {**STEP, "title": "Right"}} if "Steps before it: []" in words else {"wrong": True, "why": "bad repair", "new": {"title": "no"}}
        with brains(LESSON, check=find) as said:
            fixes = [p for p in self.live({"topic": "x"}) if p["part"] == "fix"]
        self.assertTrue(any('Surely wrong: "It is 5": It is 4. Repair that.' in c for c in said["check"]), "the one who repairs gets what was found")
        self.assertEqual([(f["i"], f["why"], f["step"]["title"]) for f in fixes], [(0, "It was 4.", "Right")])

    def test_a_named_trick_nobody_explains_is_said_and_never_made_up(self):
        route = {**ROUTE, "kind": "physical", "named": "Superman", "level": "intermediate", "knows": ["play kendama"]}
        with brains(LESSON, route=route) as said, mock.patch.object(server.lesson, "find_videos", return_value={"state": "none"}):
            parts = self.live({"topic": "Kendama", "notes": "I can play. I want Superman."})
        self.assertEqual([p["state"] for p in parts if p["part"] == "facts"], ["none"])
        self.assertIn("never teach it: play kendama", said["lesson"][0])
        with brains(LESSON, route=route) as said, mock.patch.object(server.lesson, "find_videos", side_effect=AssertionError("it was told already")):
            self.live({"topic": "Kendama", "how": "Swing the ken like a cape. @@goal@@"})
        self.assertIn("Swing the ken like a cape. @@goal@@", said["lesson"][0])

    def test_the_trick_trained_instead_comes_from_a_real_tutorial(self):
        """Seen on the evening of December 25: the AI taught Airplane from memory, with the wrong thing held and the wrong thing caught."""
        route = server.lesson.clean_route({**ROUTE, "kind": "physical", "hobby": "kendama", "named": "Superman", "level": "intermediate", "search": "kendama superman"})
        rows = [["aaaaaaaaaaa", "97", "Sweets", "How to Airplane - Kendama Trick Tutorial"], ["bbbbbbbbbbb", "120", "Sweets", "How to Bird - Kendama Trick Tutorial"], ["ccccccccccc", "9000", "Sweets", "Kendama contest"], ["ddddddddddd", "90", "X", "Superman film"]]
        said = {"aaaaaaaaaaa": "", "bbbbbbbbbbb": "Hold the ken, bird balances on the edge. @@goal@@ " * 20}
        with mock.patch.object(server.lesson, "search", return_value=rows), mock.patch.object(server.lesson, "captions", side_effect=lambda v, s: said[v]):
            facts = server.lesson.find_videos(route)
            self.assertEqual([r[0] for r in facts["maybe"]], ["aaaaaaaaaaa", "bbbbbbbbbbb"])  # no film, no contest of hours
            self.assertIn("1. How to Bird", server.lesson.choose_prompt(route, facts))
            for bad in ({}, {"pick": -1, "skill": "x"}, {"pick": 99, "skill": "x"}, {"pick": "0", "skill": "x"}, {"pick": 1, "skill": 7}):
                self.assertEqual(server.lesson.chosen(route, facts, bad), {"state": "none"})
            facts = server.lesson.chosen(route, facts, {"pick": 0, "skill": "Airplane", "second": 1, "second_skill": "Bird"})
            self.assertEqual((facts["state"], facts["skill"], facts["video"]["id"]), ("none", "Bird", "bbbbbbbbbbb"))  # the first has no words
            self.assertEqual(server.lesson.find_videos(route), facts)  # kept
        told = server.lesson.facts_part(route, facts)
        self.assertIn('teaches "Bird"', told); self.assertIn("balances on the edge", told); self.assertIn('do not guess its moves', told); self.assertNotIn("that you know exactly", told)
        with brains(LESSON, route={**route}) as said, mock.patch.object(server.lesson, "find_videos", return_value=facts):
            parts = self.live({"topic": "Kendama"})
        got = next(p for p in parts if p["part"] == "facts")
        self.assertEqual((got["state"], got["named"], got["skill"], got["video"]["id"], got["used"]), ("none", "Superman", "Bird", "bbbbbbbbbbb", True))

    def test_small_moves_sent_as_a_list_do_not_cost_the_step(self):
        self.assertEqual(server.clean_step({**STEP, "tiny": ["Lift it.", "Drop it."]})["tiny"], "Lift it. Drop it.")
        for bad in ([], [""], [1], None, 3):
            with self.assertRaises(ValueError):
                server.clean_step({**STEP, "tiny": bad})

    def test_an_opening_comes_with_its_real_moves(self):
        with brains(LESSON, route={**ROUTE, "kind": "strategy", "hobby": "chess", "named": "Alien Gambit"}) as said:
            server.make_lesson({"topic": "Alien Gambit"})
        o = next(o for o in server.OPENINGS if "Alien" in o["name"])
        moves = o["moves"].split() if isinstance(o["moves"], str) else o["moves"]
        for move in moves[:6]:
            self.assertIn(move, said["lesson"][0])

    def test_no_drawing_is_needed_and_the_tool_is_kept(self):
        plain = {k: v for k, v in STEP.items() if k != "draw"}
        s = server.clean_step({**plain, "tool": {"type": "form", "cues": ["a"]}})
        self.assertNotIn("draw", {k for k, v in s.items() if v}); self.assertEqual(s["tool"]["type"], "form")

    def test_a_native_speaker_says_the_line(self):
        said = []

        class Talk:
            def __init__(self, text, voice, **k): said.append((text, voice))
            async def save(self, path): Path(path).write_bytes(b"mp3")
        with mock.patch.dict(sys.modules, {"edge_tts": mock.Mock(Communicate=Talk)}):
            self.assertEqual(self.call("POST", "/api/say", {"text": "Hola", "lang": "es_MX"}), (200, b"mp3"))
            self.assertEqual(self.call("POST", "/api/say", {"text": "Hola", "lang": "xx"})[0], 400)
            self.assertEqual(self.call("POST", "/api/say", {"text": "Adiós", "lang": "es-AR"})[0], 200)
        self.assertEqual(said[0], ("Hola", "es-MX-JorgeNeural")); self.assertIn("es-", said[1][1])

    def test_answers_move_but_stay_right(self):
        spots = set()
        for _ in range(60):
            c = server.clean_step(STEP)["check"]
            self.assertEqual(c["options"][c["answer"]], "c"); spots.add(c["answer"])
        self.assertEqual(spots, {0, 1, 2, 3})

    def test_a_title_is_the_name_of_its_stage(self):
        for title, want in (("Em: middle finger on string 5 at fret 2, ring finger on string 4 at fret 2", "Em"), ("The loop: G, D, Em, C", "The loop: G, D, Em, C"), ("Step 2: Fold it", "Fold it")):
            self.assertEqual(server.clean_step({**STEP, "title": title})["title"], want)

    def test_a_long_text_ends_after_a_whole_part(self):
        for say, want in (("Short one", "Short one"), ("Take it. Turn it. " + "word " * 80, "Take it. Turn it."), ("Join the pair - then put it in, " + "where U means " * 30, "Join the pair - then put it in.")):
            self.assertEqual(server.clean_step({**STEP, "say": say}, "hands")["say"], want)

    def test_a_chord_for_one_hand_can_be_reached(self):
        base = {**STEP, "do": "Play C3, E4, G4 with fingers 1 3 5, then F3, A4, C5."}
        made = server.clean_step({**base, "tool": {"type": "piano", "chords": [["C3", "E4", "G4"], ["F3", "A4", "C5"]]}}, "hands")
        self.assertEqual((made["tool"]["chords"], made["do"]), ([["C4", "E4", "G4"], ["F4", "A4", "C5"]], "Play C4, E4, G4 with fingers 1 3 5, then F4, A4, C5."))
        for notes, do in ((["C2", "C4", "E4", "G4"], base["do"]), (["C3", "E4", "G4"], "The left hand plays C3."), (["C4", "E4", "G4"], base["do"])):  # two hands, or fine already
            made = server.clean_step({**base, "do": do, "tool": {"type": "piano", "how": "together", "notes": list(notes)}}, "hands")
            self.assertEqual((made["tool"]["notes"], made["do"]), (notes, do))

    def test_a_title_does_not_say_its_number_again(self):
        for a, b in (("Step 2: the compressor", "the compressor"), ("Step 5 is hard", "Step 5 is hard"), ("Step 4:", "Step 4:")):
            self.assertEqual(server.clean_step({**STEP, "title": a})["title"], b)

    def test_wrong_options_keep_their_reason_after_the_mix(self):
        check = {**STEP["check"], "nope": ["not a", "not b", "should be dropped", "not d"]}
        for _ in range(20):
            c = server.clean_step({**STEP, "check": check})["check"]
            self.assertEqual(dict(zip(c["options"], c["nope"])), {"a": "Not a.", "b": "Not b.", "c": "", "d": "Not d."})
        for bad in (None, "x", ["only one"], [""] * 4):
            self.assertNotIn("nope", server.clean_step({**STEP, "check": {**STEP["check"], "nope": bad}})["check"])

    def test_cube_moves_are_kept_only_when_they_are_real_moves(self):
        self.assertEqual(server.clean_step({**STEP, "moves": " R  U R' U' "})["moves"], "R U R' U'")
        self.assertEqual(server.clean_step({**STEP, "moves": " ".join(["R"] * 16)})["moves"], " ".join(["R"] * 16))
        for bad in (None, 5, ["R"], "", "  ", "R Q", "r3", "X2", "R_U", "R U.", "R-", " ".join(["R"] * 17)):
            out = server.clean_step({**STEP, "moves": bad})
            self.assertNotIn("moves", out, bad)
            self.assertEqual(out["title"], "T")
        self.assertNotIn("moves", server.clean_step(STEP))

    def test_python_and_the_page_cube_read_the_same_move_tokens(self):
        base = [f + s for f in "RLUDFBrlufMxyz" for s in ("", "'", "2")]
        self.assertTrue(all(server.clean_moves(t) == t for t in base))  # every real token is kept
        # Each token alone, one line out each: what Cube.parse and Cube.move take.
        node = 'const C = require("./app/cube.js"); for (const t of require("fs").readFileSync(0, "utf8").split("\\n")) { try { C.run(C.solved(), t); console.log("ok"); } catch { console.log("no"); } }'
        ok = lambda ts: subprocess.run(["node", "-e", node], input="\n".join(ts), capture_output=True, text=True, cwd=str(server.ROOT)).stdout.split()  # one line out per token
        self.assertEqual(ok(base), ["ok"] * len(base))
        odd = ("r'", "l'", "u'", "f'", "R'2", "R2'", "R''", "R22", "r2'", "x'", "y2", "z'", "M'")  # marks the page reads
        self.assertEqual(ok(odd), ["ok"] * len(odd))
        self.assertTrue(all(server.clean_moves(t) == t for t in odd))
        self.assertEqual(ok(("X", "Rw", "3Rw")), ["no", "ok", "no"])  # the page takes Rw loosely; the server does not
        self.assertIsNone(server.clean_moves("Rw"))

    def test_the_lesson_keeps_its_foreign_words(self):
        t = {"lang": "ES_419", "words": [" usted ", "usted", "", 3]}
        self.assertEqual(server.clean_lesson({**LESSON, "tongue": t})["tongue"], {"lang": "es-419", "words": ["usted"]})
        for bad in (None, "es", {"lang": "es"}, {"lang": "en-us", "words": ["hi"]}, {"lang": "../x", "words": ["hi"]}, {"lang": "es", "words": []}):
            self.assertNotIn("tongue", server.clean_lesson({**LESSON, "tongue": bad}))

    def test_say_passes_the_tongue_on(self):
        server.PIPER.parent.mkdir(parents=True, exist_ok=True); server.PIPER.touch()
        self.addCleanup(server.PIPER.unlink)
        with mock.patch.object(server.alien_voice, "say", return_value=b"RIFF") as say:
            self.call("POST", "/api/say", {"text": "Say usted", "tongue": {"lang": "es", "words": ["usted"]}})
            self.assertEqual(say.call_args.kwargs["tongue"], {"lang": "es", "words": ["usted"]})
            self.call("POST", "/api/say", {"text": "Say usted"})
            self.assertIsNone(say.call_args.kwargs["tongue"])

    def test_foreign_words_get_their_own_sounds(self):
        try:
            import piper_tts
        except ImportError:
            self.skipTest("Piper is not installed")
        v = server.alien_voice
        other = v.foreign({"lang": "es", "words": ["¿Cómo está usted?", "usted"]})
        line = "Ask: ¿Cómo está usted? Or usted, my friend."
        said = v.mix(line, *other)
        self.assertTrue(said.startswith("[[") and said.endswith(".]]"))
        self.assertIn(": " + v.spell("es", "Cómo está usted") + "?", said)
        self.assertIn(", " + v.spell("es", "usted") + ",", said)
        sounds = v.spell("es", "Buenos días") + v.spell("fr", "Bonjour") + v.spell("de", "Ich über")
        self.assertFalse(set("βʝʁʀyøœçʲ\u0303") & set(sounds), sounds)
        self.assertEqual(v.mix("A plain line.", *other), "A plain line.")
        self.assertEqual(v.mix("My cousted.", *other), "My cousted.")  # only whole words
        for plain in (None, {"lang": "xx", "words": ["hi"]}, {"lang": "es", "words": ["?!"]}):
            self.assertIsNone(v.foreign(plain))

    def test_material_reaches_the_ai(self):
        txt = base64.b64encode(b"The mitochondria note").decode()
        with brains(LESSON) as said:
            server.make_lesson({"files": [{"name": "n.txt", "data": "data:text/plain;base64," + txt}], "images": [PIC, "http://evil.test/x.png"]})
        parts = said["lesson"][0]
        self.assertIn("mitochondria", parts[0]["text"]); self.assertEqual(len(parts), 2)

    def test_camera_verdict(self):
        with mock.patch.object(server, "ask", return_value={"see": "a cube", "verdict": "cant_tell", "say": "closer"}):
            self.assertEqual(server.look({"images": [PIC]})["verdict"], "cant_tell")
        with mock.patch.object(server, "ask", return_value={"see": "x", "verdict": "maybe", "say": "x"}), self.assertRaises(server.Oops):
            server.look({"images": [PIC]})
        with self.assertRaises(server.Oops):
            server.look({"images": []})

    def test_key_is_saved_private_only_if_it_works(self):
        with mock.patch.object(server, "ask", side_effect=server.Oops("no", 401)), self.assertRaises(server.Oops):
            server.set_key({"key": "sk-badbadbadbad"})
        self.assertEqual(server.read_key(), "")
        with mock.patch.object(server, "ask", return_value={"ok": True}):
            server.set_key({"key": "sk-goodgoodgood"})
        self.assertEqual(server.KEY_FILE.stat().st_mode & 0o777, 0o600); server.KEY_FILE.unlink()

    def test_own_voice_is_saved_used_and_deleted(self):
        self.assertEqual(self.call("POST", "/api/voice", {"wav": wav(2), "text": YELL})[0], 400)
        self.assertEqual(self.call("POST", "/api/voice", {"wav": wav(10, 8000), "text": YELL})[0], 400)
        self.assertEqual(self.call("POST", "/api/voice", {"wav": "nope", "text": YELL})[0], 400)
        self.assertEqual(self.call("POST", "/api/voice", {"wav": wav(10), "text": "too short"})[0], 400)
        self.assertFalse(server.MINE.exists())
        self.assertEqual(self.call("POST", "/api/voice", {"wav": "x"}, Origin="https://evil.test")[0], 403)
        tool = server.QWEN["tool"]
        for p in server.QWEN.values():
            p.parent.mkdir(parents=True, exist_ok=True); p.touch()
        tool.write_text('#!/bin/sh\nfor o; do :; done\ncat > "$o"\n'); tool.chmod(0o755)
        state = json.loads(self.call("POST", "/api/voice", {"wav": wav(10), "text": YELL})[1])
        self.assertTrue(state["mine"] and state["engine"])
        self.assertEqual((server.MINE / "me.txt").read_text(), "MY GAMBIT! MY LEGACY! Let's go!")
        first = (server.MINE / "me.wav").read_bytes()
        self.call("POST", "/api/voice", {"wav": wav(12), "text": "a whole new yell right here"})
        self.assertTrue([p.read_bytes() for p in server.MINE.glob("old-*.wav")] == [first])
        self.assertEqual((server.MINE / "me.txt").read_text(), "a whole new yell right here")
        self.assertEqual((server.MINE / "me.wav").stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.call("POST", "/api/say", {"text": "hello there", "mine": True}), (200, b"hello there"))
        tool.write_text("#!/bin/sh\nexit 1\n")
        self.assertEqual(server.my_speech("hello there"), b"hello there")
        self.assertIsNone(server.my_speech("a new line"))
        self.assertFalse(json.loads(self.call("POST", "/api/voice", {"delete": True})[1])["mine"])
        self.assertFalse(server.MINE.exists() or (server.CACHE / "mine").exists())

    def test_wrong_answer_makes_a_new_step(self):
        with mock.patch.object(server, "ask", return_value=STEP) as a:
            code, raw = self.call("POST", "/api/fix", {"lesson": "L", "step": STEP, "picked": "zebra", "right": "c", "learner": "They like: pigs"})
        d = json.loads(raw)
        self.assertEqual((code, d["check"]["options"][d["check"]["answer"]]), (200, "c"))
        self.assertTrue("zebra" in a.call_args[0][0] and "They like: pigs" in a.call_args[0][0])

    def test_teach_alien(self):
        self.assertEqual(self.call("POST", "/api/teach", {"step": STEP, "text": " "})[0], 400)
        with mock.patch.object(server, "ask", return_value={"verdict": "yes", "say": "Wow"}):
            self.assertEqual(json.loads(self.call("POST", "/api/teach", {"step": STEP, "text": "like this"})[1])["verdict"], "yes")
        with mock.patch.object(server, "ask", return_value={"verdict": "maybe", "say": "Wow"}):
            self.assertEqual(self.call("POST", "/api/teach", {"step": STEP, "text": "like this"})[0], 502)

    def test_lesson_knows_the_learner(self):
        with brains(LESSON) as said:
            self.call("POST", "/api/lesson", {"topic": "x", "learner": "They like: pigs", "mode": "practice"})
        self.assertTrue("They like: pigs" in said["lesson"][0] and "PRACTICE" in said["lesson"][0])

    def test_drawings_are_cleaned(self):
        root = server.drawing.clean(GOOD.replace("<rect", "<script>alert(1)</script><image href='http://evil.test/x'/><rect onclick='x()' style='a:b'", 1))
        t = server.drawing.text(root)
        for bad in ("script", "evil", "onclick", "style"):
            self.assertNotIn(bad, t)
        self.assertIn("scale(", t)  # the sticker became a picture
        self.assertEqual(server.drawing.problems(root), [])
        self.assertTrue(server.drawing.picture(t).startswith(b"\x89PNG"))
        for bad in ("hello", "<svg><g></svg>", "<svg><!-- x --></svg>", "<svg><sticker e='zz'/></svg>", "<svg><arrow points='1,1'/></svg>"):
            with self.assertRaises(ValueError):
                server.drawing.clean(bad)

    def test_drawing_problems_are_found(self):
        def say(extra):
            return " ".join(server.drawing.problems(server.drawing.clean(GOOD.replace("</svg>", extra + "</svg>"))))
        self.assertIn("runs off", say("<text x='700' y='300' font-size='30'>Way too long label</text>"))
        self.assertIn("on top of each other", say("<text x='60' y='504' font-size='30'>Lipz</text>"))
        self.assertIn("size 12", say("<text x='300' y='40' font-size='12'>Tiny</text>"))
        self.assertIn("rotated", say("<text transform='rotate(20)' x='300' y='40' font-size='30'>Turn</text>"))
        self.assertIn("Only 0 shapes", " ".join(server.drawing.problems(server.drawing.clean("<svg><text x='50' y='50' font-size='30'>lips ~~</text></svg>"))))

    def test_facts_list_every_part_name(self):
        d = server.drawing
        text = d.facts()
        for char, parts in d.PARTS.items():
            self.assertIn(char, text)
            for name in parts:
                self.assertIn(name, text)

    def test_every_part_name_with_and_without_flip(self):
        d = server.drawing
        for char, parts in d.PARTS.items():
            for name, (px, py, _, _) in parts.items():
                for flip in (False, True):
                    svg = (f"<svg><sticker id='s' e='{char}' x='100' y='100' size='200'" + (" flip='1'" if flip else "") +
                           f"/><label to='s.{name}' x='620' y='500' size='28'>{name}</label></svg>")
                    root = d.clean(svg)
                    line = next(root.iter("line"))
                    if flip:
                        px = 1 - px
                    self.assertAlmostEqual(float(line.get("x2")), 100 + px * 200, delta=.6, msg=f"{char}.{name} flip={flip}")
                    self.assertAlmostEqual(float(line.get("y2")), 100 + py * 200, delta=.6, msg=f"{char}.{name} flip={flip}")

    def test_touch_leaves_no_gap_and_no_big_overlap(self):
        d = server.drawing
        for char in ("trombone-side", "🎺", "🎷", "🪊"):
            for flip in (False, True):
                svg = (f"<svg><sticker id='h' e='{char}' x='300' y='150' size='220'" + (" flip='1'" if flip else "") +
                       "/><sticker e='closed-lips' size='90' touch='h.mouthpiece'/></svg>")
                root = d.clean(svg)
                moves = []
                for g in root.iter("g"):
                    m = re.fullmatch(r"translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)(?: ([-\d.]+))?\)", g.get("transform", ""))
                    if m:
                        moves.append((float(m[1]), float(m[2]), float(m[3]), float(m[4] or m[3])))
                hx, hy, _, _ = moves[0]
                lx, ly, sx, sy = moves[1]
                px, py, ox, oy = d.PARTS[char]["mouthpiece"]
                if flip:
                    px, ox = 1 - px, -ox
                part = (300 + px * 220, 150 + py * 220)
                pts = [(lx + x * sx, ly + y * sy) for x, y in d.ink_points("closed-lips")]
                self.assertLess(min(math.dist(p, part) for p in pts), .5, f"{char} flip={flip} has a gap")
                # no ink of the lips goes deeper toward the part than the part itself
                self.assertLess(max((p[0] - part[0]) * -ox + (p[1] - part[1]) * -oy for p in pts), .5, f"{char} flip={flip} overlaps too much")

    def test_arrow_point_is_moved_out_from_the_part(self):
        d = server.drawing
        root = d.clean("<svg><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/><arrow points='horn.bell 720,300' color='#2f9bff' width='12'/></svg>")
        path = next(p for p in root.iter("path") if p.get("stroke") == "#2f9bff")
        xs = re.findall(r"-?[\d.]+", path.get("d"))
        self.assertAlmostEqual(float(xs[0]), 300 + .755 * 240 + 14, delta=.5)
        self.assertAlmostEqual(float(xs[1]), 200 + .36 * 240, delta=.5)

    def test_label_may_come_before_its_sticker(self):
        d = server.drawing
        before = "<svg><label to='horn.bell' x='620' y='120' size='28'>Bell</label><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/><label to='horn.slide' x='620' y='500' size='28'>Slide</label></svg>"
        after = "<svg><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/><label to='horn.bell' x='620' y='120' size='28'>Bell</label><label to='horn.slide' x='620' y='500' size='28'>Slide</label></svg>"
        self.assertEqual(d.text(d.clean(before)), d.text(d.clean(after)))
        arrow = d.clean("<svg><arrow points='horn.bell 740,300' color='#2f9bff'/><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/></svg>")
        path = next(p for p in arrow.iter("path") if p.get("stroke") == "#2f9bff")
        self.assertAlmostEqual(float(re.findall(r"-?[\d.]+", path.get("d"))[0]), 300 + .755 * 240 + 14, delta=.5)

    def test_unknown_id_or_part_says_what_exists(self):
        d = server.drawing
        svg = "<svg><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/><label to='{}' x='600' y='80' size='28'>X</label></svg>"
        with self.assertRaises(ValueError) as e:
            d.clean(svg.format("nope.bell"))
        self.assertIn("horn", str(e.exception))
        with self.assertRaises(ValueError) as e:
            d.clean(svg.format("horn.nope"))
        for name in ("mouthpiece", "bell", "slide"):
            self.assertIn(name, str(e.exception))
        with self.assertRaises(ValueError) as e:
            d.clean(svg.format("nope"))
        self.assertIn("horn", str(e.exception))
        with self.assertRaises(ValueError):
            d.clean("<svg><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/><arrow points='horn.nope 700,300'/></svg>")

    def test_label_text_is_escaped(self):
        d = server.drawing
        root = d.clean("<svg><sticker id='h' e='trombone-side' x='300' y='200' size='240'/><label to='h' x='600' y='80' size='28'>A &lt; B &amp; C &lt;script&gt;x&lt;/script&gt;</label></svg>")
        t = d.text(root)
        self.assertIn("A &lt; B &amp; C &lt;script&gt;x&lt;/script&gt;", t)
        self.assertNotIn("<script", t)
        self.assertEqual(next(root.iter("text")).text, "A < B & C <script>x</script>")

    def test_label_size_comes_from_its_size_attribute(self):
        d = server.drawing
        root = d.clean("<svg><sticker id='h' e='trombone-side' x='300' y='200' size='240'/><label to='h.bell' x='620' y='120' size='40'>Bell</label></svg>")
        text = next(root.iter("text"))
        self.assertEqual(text.get("font-size"), "40")
        self.assertEqual(text.get("font-weight"), "bold")
        root = d.clean("<svg><sticker id='h' e='trombone-side' x='300' y='200' size='240'/><label to='h.bell' x='620' y='120'>Bell</label></svg>")
        self.assertEqual(next(root.iter("text")).get("font-size"), "28")

    def test_old_drawings_are_unchanged(self):
        got = hashlib.sha256(server.drawing.text(server.drawing.clean(GOOD)).encode()).hexdigest()
        self.assertEqual(got, "6f378ec5649854a771896b37bdfb25f9e5b9034dd6d8ae07e6fac40b446b3eab")

    def test_label_text_is_moved_inside_the_canvas(self):
        d = server.drawing
        root = d.clean("<svg><sticker id='h' e='trombone-side' x='300' y='200' size='240'/><label to='h.bell' x='790' y='10' size='28'>Bell</label><label to='h.slide' x='120' y='530' size='28'>Slide</label></svg>")
        texts, _ = d.labels(root)
        self.assertEqual(len(texts), 2)
        for words, x1, y1, x2, y2, size in texts:
            self.assertTrue(x1 >= 4 and y1 >= 4 and x2 <= d.W - 4 and y2 <= d.H - 4, words)
        self.assertEqual(d.problems(root), [])

    def test_a_label_line_moves_off_another_label(self):
        d = server.drawing
        svg = ("<svg><sticker id='horn' e='trombone-side' x='300' y='200' size='240'/>"
               "<text x='480' y='225' font-size='28'>Blocker</text>"
               "<label to='horn.bell' x='620' y='120' size='28'>Bell</label></svg>")
        root = d.clean(svg)
        self.assertEqual(d.problems(root), [])
        box = (480, 225 - 28 * .8, 480 + 7 * 28 * .53, 225 + 28 * .22)
        for line in root.iter("line"):
            self.assertIsNone(d.clip(float(line.get("x1")), float(line.get("y1")), float(line.get("x2")), float(line.get("y2")), box))

    def test_a_label_with_no_free_spot_is_reported(self):
        d = server.drawing
        words = "word " * 45
        root = d.clean(f"<svg><sticker id='h' e='trombone-side' x='300' y='200' size='240'/><label to='h.bell' size='40'>{words}</label></svg>")
        self.assertIn("no free spot", " ".join(d.problems(root)))

    def test_box_sides_work_and_named_parts_win(self):
        d = server.drawing
        root = d.clean("<svg><sticker id='b' e='🧠' x='100' y='100' size='120'/><label to='b.left' x='600' y='200' size='28'>Left</label></svg>")
        line = next(root.iter("line"))
        ed = d.real_edge("🧠")
        self.assertAlmostEqual(float(line.get("x2")), 100 + ed[0] * 120 / 36, delta=.6)
        self.assertAlmostEqual(float(line.get("y2")), 100 + (ed[1] + ed[3]) / 2 * 120 / 36, delta=.6)
        root = d.clean("<svg><sticker id='m' e='closed-lips' x='100' y='100' size='120'/><label to='m.left' x='600' y='200' size='28'>Left</label></svg>")
        line = next(root.iter("line"))
        self.assertAlmostEqual(float(line.get("x2")), 100 + .05 * 120, delta=.2)
        self.assertAlmostEqual(float(line.get("y2")), 100 + .5 * 120, delta=.2)

    def test_labels_can_point_at_plain_shapes(self):
        d = server.drawing
        shapes = ["<rect x='100' y='100' width='80' height='60' fill='#ffc21a'/>",
                  "<circle cx='140' cy='130' r='40' fill='#ffc21a'/>",
                  "<ellipse cx='140' cy='130' rx='50' ry='30' fill='#ffc21a'/>",
                  "<line x1='100' y1='100' x2='180' y2='160' stroke='#0a2100'/>",
                  "<polygon points='100,100 180,100 140,160' fill='#ffc21a'/>",
                  "<polyline points='100,100 180,100 140,160' fill='none' stroke='#0a2100'/>",
                  "<path d='M100 100 L180 100 L140 160 Z' fill='#ffc21a'/>"]
        for shape in shapes:
            shape = shape.replace("/>", " id='r'/>")
            root = d.clean(f"<svg>{shape}<label to='r' x='600' y='300' size='28'>Shape</label></svg>")
            line = next(root.iter("line"))
            self.assertTrue(90 <= float(line.get("x2")) <= 190 and 80 <= float(line.get("y2")) <= 180, shape)
        with self.assertRaises(ValueError) as e:
            d.clean("<svg><text id='t' x='100' y='100'>hi</text><label to='t' x='600' y='300' size='28'>T</label></svg>")
        self.assertIn("no edge to point at", str(e.exception))

    def test_labels_and_arrows_meet_curves_and_groups(self):
        """The first real drawings with labels lost most tries: every heart chamber is a curved path."""
        d = server.drawing
        ring = "M100 200 A60 60 0 0 1 220 200 A60 60 0 0 1 100 200 Z"  # a circle round 160,200
        for shape in (f"<path id='r' d='{ring}'/>", f"<g id='r'><path d='{ring}'/></g>", f"<g transform='translate(50 20)'><path id='r' d='{ring.replace('100 200', '50 180').replace('220 200', '170 180')}'/></g>",
                      "<path id='r' d='M100 200 C100 120 220 120 220 200 C220 280 100 280 100 200 Z'/>"):
            root = d.clean(f"<svg>{shape}<label to='r' x='600' y='200' size='28'>Ring</label><arrow points='600,400 160,400 r' color='#2f9bff'/></svg>")
            line = next(root.iter("line"))
            self.assertAlmostEqual(float(line.get("x2")), 220, delta=1, msg=shape); self.assertAlmostEqual(float(line.get("y2")), 200, delta=8, msg=shape)
            tip = [float(v) for v in root.findall(".//polygon")[-1].get("points").split()[0].split(",")]
            self.assertAlmostEqual(tip[0], 160, delta=5, msg=shape); self.assertTrue(265 <= tip[1] <= 275, (shape, tip))  # under the ring, not in its middle
        root = d.clean("<svg><rect id='a' x='100' y='100' width='100' height='100'/><rect id='b' x='500' y='100' width='100' height='100'/><arrow points='a b' color='#2f9bff'/><label to='a' x='150' y='150' size='24'>In</label></svg>")
        self.assertEqual(list(root.iter("line")), [])  # words inside a shape need no line
        self.assertAlmostEqual(float(root.findall(".//path")[-1].get("d")[1:].split()[0]), 214, delta=.1)
        self.assertAlmostEqual(float(root.findall(".//polygon")[-1].get("points").split(",")[0]), 486, delta=.1)
        with self.assertRaises(ValueError) as e:
            d.clean("<svg><g transform='rotate(20)'><rect id='a' x='1' y='1' width='90' height='90'/></g><label to='a' x='500' y='300'>A</label></svg>")
        self.assertIn("turned or scaled", str(e.exception))

    def test_a_label_moves_off_the_picture(self):
        """Seen for real: the word Bell sat on top of the trombone's slide."""
        root = server.drawing.clean("<svg><sticker id='h' e='trombone-side' x='380' y='180' size='390'/><label to='h.bell' x='694' y='413' size='28'>Bell</label></svg>")
        words = next(t for t in root.iter("text") if t.text == "Bell")
        x, y = float(words.get("x")), float(words.get("y"))
        self.assertFalse(380 < x < 768 and 350 < y < 475, (x, y))

    def test_an_arrow_can_have_a_label(self):
        root = server.drawing.clean("<svg><arrow id='air' points='100,200 300,200' color='#2f9bff'/><label to='air' x='200' y='100' size='28'>Air</label></svg>")
        line = next(root.iter("line"))
        self.assertEqual((float(line.get("x2")), float(line.get("y2"))), (200, 200))
        with self.assertRaises(ValueError):
            server.drawing.clean("<svg><arrow id='a' points='b 300,200' color='#2f9bff'/><arrow id='b' points='a 9,9' color='#2f9bff'/></svg>")

    def test_one_refused_artist_does_not_stop_the_others(self):
        """Seen for real: refused at 54 s, while another artist's drawing passed at 62 s and was thrown away."""
        gate, first = threading.Event(), threading.Lock()
        good = {"svg": "<svg/>", "alt": "a", "wrong": [], "clear": 9, "source": "<svg/>"}
        def draws(*a):
            if first.acquire(blocking=False):
                threading.Timer(.2, gate.set).start()
                raise server.Oops("Today's AI money is used up.", 402)
            gate.wait(5)
            return dict(good)
        body = {"lesson": "L", "step": {"title": "t", "say": "words"}}
        with mock.patch.object(server, "try_draw", side_effect=draws):
            self.assertEqual(server.draw(body)["alt"], "a")
        with mock.patch.object(server, "try_draw", side_effect=server.Oops("used up", 402)), self.assertRaises(server.Oops) as e:
            server.draw(body)
        self.assertEqual(e.exception.code, 402)

    def test_a_small_slip_does_not_waste_a_drawing(self):
        short = "<arrow points='100,100 100,133' color='#2f9bff' width='16'/><arrow points='100,300 300,300 300,305' color='#2f9bff'/>"
        self.assertEqual(server.drawing.problems(server.drawing.clean(GOOD.replace("</svg>", short + "</svg>"))), [])
        with mock.patch.object(server, "ask", side_effect=[{"alt": "a", "svg": GOOD.replace("</svg>", "<!-- lips --></svg>")}, {"ok": True, "clear": 9}]):
            self.assertEqual(server.try_draw("p", "i")["wrong"], [])

    def test_a_refusal_while_other_calls_run_is_tried_again(self):
        p, no = server.provider.hackclub("k"), lambda: server.Oops("Today's AI money is used up.", 402)
        with mock.patch.object(server.provider, "active", return_value=p), mock.patch.object(server.time, "sleep"):
            with mock.patch.object(server.provider, "chat", side_effect=[no(), ('{"a": 1}', "stop")]):
                self.assertEqual(server.ask("q"), {"a": 1})
            with mock.patch.object(server.provider, "chat", side_effect=[no(), no(), no()]), self.assertRaises(server.Oops) as e:
                server.ask("q")
        self.assertIn("back", e.exception.more)

    def test_drawings_get_the_specialists_and_the_sticker_facts(self):
        p, used = server.provider.hackclub("k"), []
        self.assertEqual((p["artist"], p["eyes"]), (server.provider.ARTIST, server.provider.EYES))
        own = server.provider.full({"id": "x", "base": "http://127.0.0.1:1/v1", "model": "m", "vision": "v"})
        self.assertEqual((own["artist"], own["eyes"]), ("m", "v"))  # another AI only gets models it has
        art = GOOD.replace("</svg>", "<sticker e='🪊' x='500' y='40' size='150'/></svg>")
        def chat(prov, model, messages, *a):
            if "strict fact checker of one step" in str(messages[1]["content"]):
                return '{"mistakes": []}', "stop"  # a check that an earlier test left running
            used.append((model, messages[1]["content"]))
            return json.dumps({"alt": "a", "svg": art} if isinstance(messages[1]["content"], str) else {"ok": True, "clear": 9}), "stop"
        with mock.patch.object(server.provider, "active", return_value=p), mock.patch.object(server.provider, "chat", side_effect=chat):
            self.assertEqual(server.try_draw(server.PEN, "i")["wrong"], [])
        self.assertEqual([m for m, _ in used], [p["artist"], p["eyes"]])
        self.assertIn("mouthpiece", used[0][1])
        self.assertIn("mouthpiece", used[1][1][0]["text"])
        self.assertNotIn("telescope", used[1][1][0]["text"].lower())

    def test_a_winner_does_not_wait_for_the_slow_artist(self):
        slow, asked, before = threading.Event(), [], set(threading.enumerate())
        def ask(content, **k):
            if not isinstance(content, str):
                return {"ok": True, "clear": 9}
            asked.append(1)
            if len(asked) == 1:
                slow.wait(5)
            return {"alt": "a", "svg": GOOD}
        with mock.patch.object(server, "ask", side_effect=ask), mock.patch.object(server, "PAIR", 2):
            self.assertEqual(server.draw({"step": STEP})["rounds"], 1)
            self.assertFalse(slow.is_set())
            slow.set()
            for t in set(threading.enumerate()) - before:  # else the slow one draws on into the next test
                t.join(20)

    def test_only_a_checked_drawing_is_shown(self):
        no = {"see": "a blob", "problems": ["LIPS-LOOK-ODD"], "clear": 3, "ok": False}
        yes = {"see": "lips", "problems": [], "clear": 9, "ok": True}
        art = {"alt": "lips", "svg": GOOD}
        for looks, shown, asked in (([yes], True, 2), ([no, yes], True, 4), ([no], False, 6)):
            looks, prompts = list(looks), []
            def ask(content, **k):
                prompts.append(content)
                if isinstance(content, str):
                    return art
                self.assertTrue(content[1]["image_url"]["url"].startswith("data:image/png;base64,"))
                return looks.pop(0) if len(looks) > 1 else looks[0]
            with mock.patch.object(server, "ask", side_effect=ask), mock.patch.object(server, "PAIR", 1):
                code, raw = self.call("POST", "/api/draw", {"step": STEP})
            self.assertEqual((code == 200, len(prompts)), (shown, asked))
            self.assertEqual("svg" in json.loads(raw), shown)
            if asked > 2:
                self.assertIn("LIPS-LOOK-ODD", prompts[2])  # the next try hears what was wrong

    def test_space_alien_is_the_voice_unless_you_pick_yours(self):
        server.PIPER.parent.mkdir(parents=True, exist_ok=True); server.PIPER.touch()
        self.addCleanup(server.PIPER.unlink)
        with mock.patch.object(server.alien_voice, "say", return_value=b"RIFFalien") as say, mock.patch.object(server, "my_speech", return_value=b"me") as me:
            self.assertEqual(self.call("POST", "/api/say", {"text": "GO now!"}), (200, b"RIFFalien")); me.assert_not_called()
            self.assertEqual(self.call("POST", "/api/say", {"text": "GO now!", "mine": True}), (200, b"me")); self.assertEqual(say.call_count, 1)

    def test_the_effect_keeps_the_line(self):
        import numpy as np
        x = np.sin(np.arange(22050) * .05)
        for shout, ask in ((0, 0), (1, 0), (0, 1)):
            y = server.alien_voice.alien(x, shout, ask, server.alien_voice.SOUND)
            self.assertTrue(.5 < len(y) / len(x) < 1 and np.isfinite(y).all())


if __name__ == "__main__":
    unittest.main()
