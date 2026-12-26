"""python -m unittest tests/test_server.py  (no internet and no key needed)"""
import base64, http.client, io, json, os, subprocess, sys, tempfile, threading, unittest, wave
from pathlib import Path
from unittest import mock
TMP = tempfile.mkdtemp()
os.environ.update(ALIEN_PORT=os.environ.get("ALIEN_TEST_PORT", "8429"), ALIEN_CONFIG=TMP + "/c", ALIEN_CACHE=TMP + "/v", ALIEN_ENGINE=TMP + "/e")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server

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
        with mock.patch.object(server, "ask", return_value=LESSON) as a:
            server.make_lesson({"topic": "q" * 400})
        self.assertIn("q" * 100, a.call_args[0][0]); self.assertNotIn("q" * 101, a.call_args[0][0])

    def test_every_cube_move_mark_is_said_tick(self):
        server.PIPER.parent.mkdir(parents=True, exist_ok=True); server.PIPER.touch()
        self.addCleanup(server.PIPER.unlink)
        with mock.patch.object(server.alien_voice, "say", return_value=b"RIFF") as say:
            server.speech("Bite one: R U R', F'. Then M' U'. l'eau, f'instance.")
        self.assertEqual(say.call_args[0][1], "Bite one: R U R tick, F tick. Then M tick U tick. l'eau, f'instance.")

    def test_bad_answer_is_retried_then_ok(self):
        bad = {**LESSON, "steps": [{**STEP, "check": {**STEP["check"], "answer": 9}}] * 2}
        with mock.patch.object(server, "ask", side_effect=[bad, LESSON]) as a:
            self.assertEqual(server.make_lesson({"topic": "x"})["title"], "L"); self.assertEqual(a.call_count, 2)

    def test_answers_move_but_stay_right(self):
        spots = set()
        for _ in range(60):
            c = server.clean_step(STEP)["check"]
            self.assertEqual(c["options"][c["answer"]], "c"); spots.add(c["answer"])
        self.assertEqual(spots, {0, 1, 2, 3})

    def test_wrong_options_keep_their_reason_after_the_mix(self):
        check = {**STEP["check"], "nope": ["not a", "not b", "should be dropped", "not d"]}
        for _ in range(20):
            c = server.clean_step({**STEP, "check": check})["check"]
            self.assertEqual(dict(zip(c["options"], c["nope"])), {"a": "not a", "b": "not b", "c": "", "d": "not d"})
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
        with mock.patch.object(server, "ask", return_value=LESSON) as a:
            server.make_lesson({"files": [{"name": "n.txt", "data": "data:text/plain;base64," + txt}], "images": [PIC, "http://evil.test/x.png"]})
        parts = a.call_args[0][0]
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
        with mock.patch.object(server, "ask", return_value=LESSON) as a:
            self.call("POST", "/api/lesson", {"topic": "x", "learner": "They like: pigs", "mode": "practice"})
        self.assertTrue("They like: pigs" in a.call_args[0][0] and "PRACTICE" in a.call_args[0][0])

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
            used.append((model, messages[1]["content"]))
            return json.dumps({"alt": "a", "svg": art} if isinstance(messages[1]["content"], str) else {"ok": True, "clear": 9}), "stop"
        with mock.patch.object(server.provider, "active", return_value=p), mock.patch.object(server.provider, "chat", side_effect=chat):
            self.assertEqual(server.try_draw(server.PEN, "i")["wrong"], [])
        self.assertEqual([m for m, _ in used], [p["artist"], p["eyes"]])
        self.assertIn("mouthpiece", used[0][1])
        self.assertIn("mouthpiece", used[1][1][0]["text"])
        self.assertNotIn("telescope", used[1][1][0]["text"].lower())

    def test_a_winner_does_not_wait_for_the_slow_artist(self):
        slow, asked = threading.Event(), []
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
