"""Any AI: where the key may go, what a provider may answer, and what the learner is told. No internet, no real key."""
import io, json, os, re, socket, subprocess, sys, time, unittest, urllib.error
from contextlib import redirect_stderr
from pathlib import Path
from unittest import mock

import test_server  # sets the test folders before the server is imported
from test_server import server, PIC
from fake_ai import Fake

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

provider = server.provider
KEY = "sk-pretend-0123456789"
NAMES = {"ai.example": ["93.184.215.14"], "box.lan": ["192.168.1.20"], "half.lan": ["192.168.1.20", "93.184.215.14"],
         "metadata.internal": ["169.254.169.254"], "localhost": ["::1", "127.0.0.1"]}
real_addresses = provider.addresses


def lookup(host):
    return NAMES.get(host) or (real_addresses(host) if host.replace(".", "").isdigit() or ":" in host else [])


def closed_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Clean(unittest.TestCase):
    """Every test starts with nothing set up and leaves nothing behind for the other files."""
    def setUp(self):
        self.wipe(); self.addCleanup(self.wipe)

    def wipe(self):
        for f in (provider.FILE, provider.KEY_FILE, provider.FILE.with_suffix(".broken")):
            f.unlink(missing_ok=True)
        provider.quirks.clear()

    def fake(self, *modes, **k):
        ai = Fake(*modes, **k).start()
        self.addCleanup(ai.stop)
        return ai

    def save(self, ai, **more):
        return server.set_provider({"preset": "other", "base": ai.url, "model": "fake-small", "key": KEY, **more})

    def refused(self, f, *a):
        with self.assertRaises(server.Oops) as c:
            f(*a)
        self.assertNotIn(KEY, str(c.exception))
        return str(c.exception)


FAKE_DEEPAI = """#!/usr/bin/env python3
import time
import json, os, sys, time
from pathlib import Path
here = Path(__file__).parent
def line(**k): print(json.dumps(k), flush=True)
if "-p" not in sys.argv:  # opened by hand, to stop a call
    import tty; tty.setcbreak(0)
    print("Thinking 3s esc to stop", flush=True)
    if os.read(0, 1) == b"\\x1b": (here / "stopped").write_text(sys.argv[-1]); print("Stopped.", flush=True); time.sleep(30)
said = sys.stdin.read()
with open(here / "calls", "a") as f:
    f.write(json.dumps({"args": sys.argv[1:], "said": said, "cwd": os.getcwd()}) + "\\n")
n = len((here / "calls").read_text().splitlines())
line(type="start")
line(type="tool_start", id="workspace-preparation%3Arun%3Athread%3Ab79d85f8-33c0-4d7c-b41f-4f749b556a88%3Aordinal", tool="command_execution")
mode = (here / "mode").read_text().split()
mode = mode[min(n, len(mode)) - 1]
if mode == "ok":
    line(type="message_delta", text='{"ok": '); line(type="message_delta", text="true}")
    line(type="result", status="completed", result='{"ok": true}', threadId=f"chat{n}")
elif mode == "tool":
    line(type="tool_start", id="t1", tool="dynamic_tool", subject="read"); time.sleep(30)
elif mode == "slow": time.sleep(30)
elif mode == "signin": line(type="result", status="error", error="You are not signed in")
elif mode == "model": line(type="result", status="usage", error="No model x is ready.")
"""


class DeepAI(Clean):
    """DeepAI Code is a program, here a make-believe one: nothing is asked for real."""
    def setUp(self):
        super().setUp()
        import tempfile
        d = tempfile.TemporaryDirectory(); self.addCleanup(d.cleanup)
        self.dir, self.halted, self.halt = Path(d.name), [], provider.deepai.halt
        program = self.dir / "deepai-code"; program.write_text(FAKE_DEEPAI); program.chmod(0o755)
        for patch in (mock.patch.dict(os.environ, ALIEN_DEEPAI_CODE=str(program)), mock.patch.object(provider.deepai, "ROOM", self.dir / "room"), mock.patch.object(provider.deepai, "chats", []), mock.patch.object(provider.deepai, "halt", self.halted.append)):
            patch.start(); self.addCleanup(patch.stop)

    def mode(self, *m):
        (self.dir / "mode").write_text(" ".join(m)); (self.dir / "calls").unlink(missing_ok=True)

    def calls(self):
        return [json.loads(x) for x in (self.dir / "calls").read_text().splitlines()]

    def pick(self):
        return server.set_provider({"preset": "deepai", "model": "Claude Haiku 5.5"})

    def test_it_works_without_a_key_and_may_never_use_a_tool(self):
        self.mode("ok")
        state = self.pick()
        self.assertEqual((state["active"], state["ready"]), ("deepai", True))
        self.assertEqual(server.ask("Teach me <b>")["ok"], True)
        self.assertEqual("".join(server.ask_live("Hi")), '{"ok": true}')
        for c in self.calls():
            self.assertEqual(c["args"][c["args"].index("--mode") + 1], "ask")  # "plan" and the others can read this PC
            self.assertEqual(c["args"][c["args"].index("--model") + 1], "Claude Haiku 5.5")
            self.assertEqual(c["cwd"], str((self.dir / "room").resolve()))
        said = [c["args"][c["args"].index("-p") + 1] for c in self.calls()]
        self.assertIn("do not think first", said[2])  # ask_live does not think, ask does
        self.assertNotIn("do not think first", said[1])
        self.assertIn("Teach me <b>", self.calls()[1]["said"])
        self.assertNotIn("Teach me", " ".join(self.calls()[1]["args"]))  # other programs can see the arguments

    def test_a_chat_is_used_again_but_not_for_ever_and_not_after_trouble(self):
        """Every new chat makes DeepAI Code write a title, and on a slow day four titles stop its whole queue."""
        self.mode("ok"); self.pick(); self.mode("ok"); provider.deepai.chats.clear()
        for _ in range(provider.deepai.USES + 1):
            server.ask("hi")
        again = [c["args"][c["args"].index("--resume") + 1] if "--resume" in c["args"] else "" for c in self.calls()]
        self.assertEqual([bool(x) for x in again], [False] + [True] * (provider.deepai.USES - 1) + [False])
        self.assertIn("new task", self.calls()[1]["args"][self.calls()[1]["args"].index("-p") + 1])
        self.mode("tool"); self.refused(server.ask, "read my files")
        self.assertEqual(provider.deepai.chats, [])

    def test_a_silent_call_gets_a_second_one_beside_it(self):
        """Now and then a new chat never says a word. The learner waited four minutes for it."""
        d = provider.deepai
        self.mode("ok"); self.pick(); d.chats.clear()
        with mock.patch.multiple(d, SOON=0.4, SPARE=0.4):
            for more in ({"soon": 20}, {}):
                self.mode("slow", "ok"); d.chats.clear(); self.halted.clear()
                begin = time.monotonic(); self.assertEqual(server.ask("hi", **more), {"ok": True}); self.assertLess(time.monotonic() - begin, 8)
                self.assertEqual(len(self.calls()), 2)
                for _ in range(100):
                    if self.halted: break
                    time.sleep(0.05)
                self.assertEqual(len(self.halted), 1)  # the silent one is stopped, or it runs on for minutes
            self.assertTrue(d.spares.acquire(blocking=False) and d.spares.acquire(blocking=False)); d.spares.release(); d.spares.release()

    def test_a_learner_never_waits_longer_than_said(self):
        self.mode("ok"); self.pick(); self.mode("slow"); provider.deepai.chats.clear()
        with mock.patch.multiple(provider.deepai, SOON=0.5):
            begin = time.monotonic()
            with self.assertRaises(server.Oops) as e: server.ask("hi", soon=2)
        self.assertIn("too long", str(e.exception)); self.assertLess(time.monotonic() - begin, 4); self.assertLessEqual(len(self.calls()), 3)
        for _ in range(100):
            if len(self.halted) == len(self.calls()): break
            time.sleep(0.05)
        self.assertEqual(len(self.halted), len(self.calls()))  # nothing runs on

    def test_a_broken_answer_is_asked_again_once(self):
        for said, good in ((['{"say": "Hel', '{"say": "Hello."}'], True), (["No JSON", "No JSON", '{"say": "x"}'], False)):
            with mock.patch.object(provider, "active", return_value={**provider.active(), "preset": "deepai", "model": "m"}), mock.patch.object(provider, "ready", return_value=True), mock.patch.object(provider, "chat", side_effect=[(s, "stop") for s in said]) as chat:
                if good: self.assertEqual(server.ask("q", soon=100), {"say": "Hello."})
                else: self.assertRaises(server.Oops, server.ask, "q", soon=100)
            self.assertEqual(chat.call_count, 2); self.assertIn("by", chat.call_args.kwargs)

    def test_an_answer_with_wrong_notes_or_without_words_never_reaches_the_learner(self):
        q = {"question": "What notes are in a C major chord?", "step": {"title": "Piano chords"}}
        wrong, right = "The C major chord is C, D and E. Play it!", "The C major chord is C, E and G. Play it!"
        for said, want in (([right], right), ([wrong, right], right), ([wrong, wrong], right), (["", right], right), ([q["question"], right], right), (["na " * 20, right], right)):
            with mock.patch.object(server, "ask", side_effect=[{"say": s} for s in said]) as ask:
                self.assertEqual(server.answer(q)["say"], want)
            self.assertEqual(ask.call_count, len(said)); self.assertIn("C = C E G", ask.call_args.args[0])
        with mock.patch.object(server, "ask", side_effect=[{"say": wrong}, server.Oops("slow")]):
            self.assertEqual(server.answer(q)["say"], right)  # the second call failed: the first answer, put right
        step = server.clean_step({"title": "The C chord", "say": wrong, "do": wrong, "tool": {"type": "piano", "notes": ["C4", "E4", "G4"], "how": "together"}}, "hands", later=True)
        self.assertEqual([step["say"], step["do"]], [right, right])
        with mock.patch.object(server, "ask", return_value={"say": q["question"]}):
            self.assertRaises(server.Oops, server.answer, q)

    def test_chords_by_the_rules(self):
        import chordrules as c, lesson
        for name, row in lesson.CHORDS["piano"].items():
            m = re.fullmatch(r"([A-G][#b]?)(.*)", name); self.assertEqual(c.notes(m[1], m[2]), [n[:-1] for n in row.split()], name)
        for bad, good in (("C major = C, D, E.", "C major = C, E and G."), ("The notes C, D and E make the C chord.", "The notes C, E and G make the C chord."), ("An A minor chord has A, B, C.", "An A minor chord has A, C and E."), ("D major is D-F-A.", "D major is D, F# and A."), ("The G7 chord uses G B D E.", "The G7 chord uses G, B, D and F.")):
            self.assertEqual(c.right(bad), good)
        for fine in ("The C chord is C, E and G.", "C major is E, G and C upside down.", "The C chord is not C, D and E.", "The C major scale is C, D, E, F, G, A, B.", "The guitar strings are E, A, D, G, B, E for a C chord.", "Play the C chord, then the notes G, A, B.", "The chords are C, F and G in C major.", "A chord has three notes: C, E, G.", "C7 is C, E and Bb.", "Bb major is Bb, D and F.", "Db major is C#, F and G#.", "I like cats.", None):
            self.assertEqual(c.right(fine), fine)
        self.assertEqual(c.facts("How do I tie a knot in C?"), ""); self.assertIn("F#m = F# A C#", c.facts("the F#m chord"))

    def test_it_gets_no_number_of_words_to_count(self):
        for said, now in (("the goal, at most 8 words, no more", "the goal, a few words, no more"), ("says out loud, 20 to 45 words, now", "says out loud, two short sentences, now"), ("max 160 letters", "one short sentence"),
                          ("At least 5 words", "At least 5 words"), ("learn 500 words", "learn 500 words"), ("8 steps", "8 steps")):
            self.assertEqual(provider.deepai.loose(said), now)
        import lesson
        self.assertNotRegex(provider.deepai.loose(lesson.route_prompt("Chess", "", "", "", False)), r"\d words")

    def test_the_small_check_doubts_only_a_wrong_answer(self):
        step = {"say": "Two and two is four.", "check": {"q": "2 + 2?", "options": ["4", "5", "four", "6"], "answer": 0}}
        for said, doubts in (({"right": 0, "also": -1}, ""), ({"right": 1, "also": -1}, '"5" looks right'), ({"right": 0, "also": 2}, "just as right"), ({"right": 9}, ""), ({}, "")):
            with mock.patch.object(server, "ask", return_value=said) as asked:
                self.assertIn(doubts, server.doubt(step)) if doubts else self.assertEqual(server.doubt(step), "")
            self.assertNotIn("answer", asked.call_args[0][0])
        self.assertEqual(server.doubt({"say": "x"}), "")

    def test_the_question_gets_its_own_small_call(self):
        """Haiku there writes the step without a question, and then only the question."""
        import lesson
        from test_styles import everything, full
        from test_server import ROUTE, brains
        good = {"q": "New case?", "right": "yes", "why": "Because.", "wrong": [{"answer": a, "because": f"not {a}"} for a in ("no", "maybe", "never")]}
        for style, answer, want in (("hands", good, "New case?"), ("audio", good, "New case?"), ("visual", {"q": "?"}, None)):
            bare = {**full(style), "steps": [{k: v for k, v in everything(style, n).items() if k != "check"} for n in (1, 2, 3)]}
            asked = []
            def check(content):
                asked.append(content)
                return answer if content.startswith("Write one question") else {"right": -1, "also": -1}
            with mock.patch.object(provider, "active", return_value={"preset": "deepai"}), brains(bare, route=ROUTE, check=check) as said:
                parts = list(server.lesson_parts({"topic": "Heat", "style": style}))
            steps = [d["step"] for name, d in parts if name == "step"]
            self.assertEqual([s.get("check", {}).get("q") for s in steps], [want] * 3)  # without a good question the step still comes
            self.assertFalse(any('"check"' in p or "@@" in p for p in said["lesson"]))
            self.assertEqual([p[:17] for p in said["lesson"]], [f"Write step {n} of 3" for n in (1, 2, 3)])  # one step in one call
            self.assertTrue(all(len(p) < 6000 for p in said["lesson"])); self.assertIn("only heat flows", said["lesson"][0])
            self.assertLess(len(said["route"][0]), 2500)
            if want:
                c = steps[0]["check"]
                self.assertEqual([c["options"][c["answer"]], sorted(c["nope"])], ["yes", ["", "Not maybe.", "Not never.", "Not no."]])

    def test_a_small_request_holds_only_the_facts_of_its_step(self):
        import lesson
        def small(topic, had=0, **more):
            route = {**lesson.clean_route({"goal": topic, **more}), "style": more["style"]}
            facts = lesson.strategy_facts(route, server.OPENINGS, topic, "")
            return lesson.small_prompt({"topic": topic, "notes": "", "learner": ""}, lesson.settle(route, facts["project"], topic), facts, [{"title": "T", "say": "S"}] * had)
        crane = small("How to fold an origami crane", 3, kind="physical", hobby="origami", style="visual")
        self.assertIn('"title": "Petal fold"', crane); self.assertNotIn("2 or", crane)
        heat = small("Why heat flows from hot to cold", 1, kind="knowledge", hobby="physics", level="advanced", style="audio")
        self.assertIn("28 ways", heat); self.assertNotIn("28 words", heat); self.assertNotIn("one level below", heat)
        self.assertIn("Petal fold", crane); self.assertNotIn("Inside reverse", crane); self.assertNotIn("Square base:", crane)
        roux = small("Roux first block", 1, kind="strategy", hobby="Rubik's cube", style="hands")
        self.assertIn("L2 puts it in place", roux); self.assertNotIn('"tool"', roux)
        for n, row in enumerate(r for r in lesson.projects.TACTIC_ROWS if r[0] == "strong"):
            chess = small("Chess tactics", n, kind="strategy", hobby="chess", level="advanced", style="hands")
            tool = json.loads(re.search(r'"tool": (.*)\}\](?:, "can".*)?\}$', chess, re.S)[1])
            self.assertEqual([tool["fen"], " ".join(m["move"] for m in tool["line"])], [row[2], row[3]])
            self.assertEqual(chess.count(row[2]), 2)
            self.assertIn(f"Puzzle {n + 1}: White to move", chess); self.assertNotIn("as a dare", chess)

    def test_a_question_to_alien_is_a_small_call_here(self):
        for preset, light in (("deepai", True), ("hackclub", False)):
            with mock.patch.object(server.provider, "active", return_value={**server.provider.active(), "preset": preset}), mock.patch.object(server, "ask", return_value={"say": "Yes."}) as ask:
                self.assertEqual(server.answer({"question": "Why?", "step": {"title": "T", "lines": ["One line.", "Two lines."]}}), {"say": "Yes."})
            self.assertIn("One line. Two lines.", ask.call_args.args[0])
            self.assertEqual((ask.call_args.kwargs.get("think"), "Rubik" in ask.call_args.args[0]), (False, False) if light else (None, True))

    def test_a_known_project_needs_no_sorting(self):
        import lesson
        ready = lesson.ready_route
        for topic, level, notes, kind, n in (("Chess tactics", "Quite a lot", "I am rated 1600", "strategy", 4), ("First guitar chords", "Nothing yet", "", "music", 5), ("How to fold an origami crane", "Nothing yet", "", "physical", 8),
                                             ("Rubik's cube Roux first block", "Nothing yet", "", "strategy", 5), ("Why heat flows from hot to cold", "Quite a lot", "I know the gas laws", "knowledge", 3)):
            r = ready(topic, level, notes); self.assertEqual((r["kind"], len(r["parts"])), (kind, n), topic)
        for topic, level, notes in (("guitar chords for Wonderwall", "Nothing yet", ""), ("Chess pin", "Quite a lot", ""), ("How to sell an origami crane", "Nothing yet", ""), ("Chess tactics", "Nothing yet", "I am rated 1600"), ("Chess tactics", "", ""), ("", "Nothing yet", "")):
            self.assertIsNone(ready(topic, level, notes), topic)

    def test_a_strong_player_gets_puzzles_with_ready_questions(self):
        said = []

        def ai(content, *a, **k):
            said.append(content); return re.search(r"JSON:\n(.*)$", content, re.S)[1]
        with mock.patch.object(server.provider, "active", return_value={**server.provider.active(), "preset": "deepai"}), mock.patch.object(server, "ask_live", side_effect=lambda *a, **k: iter([ai(*a)])), mock.patch.object(server, "ask", side_effect=AssertionError("no other call is needed")):
            out = list(server.lesson_parts({"topic": "Chess tactics", "level": "Quite a lot", "style": "hands", "notes": "I am rated 1600"}))
        steps = [d["step"] for n, d in out if n == "step"]
        self.assertEqual([s["title"] for s in steps], [f"Puzzle {i}: White to move" for i in (1, 2, 3, 4)]); self.assertEqual(len(said), 4)
        for s, row in zip(steps, server.lesson.projects.TACTIC_ASKS):
            self.assertEqual(s["check"]["q"], row["check"]["q"]); self.assertEqual(s["check"]["options"][s["check"]["answer"]], row["check"]["options"][0])
        self.assertFalse([d for n, d in out if n == "fix"])

    def test_a_wrong_question_is_made_again_and_the_step_stays(self):
        from test_styles import everything, full
        from test_server import ROUTE, brains
        n = []
        def check(content):
            if content.startswith("Write one question"):
                n.append(content); again = "earlier try was wrong" in content
                return {"q": "Better?" if again else "Bad?", "right": "yes", "why": "B.", "wrong": [{"answer": a, "because": "x"} for a in ("no", "maybe", "never")]}
            if "Question: Bad?" in content:
                return {"right": next(i for i in range(4) if f"{i}: no" in content.split("\n")), "also": -1}
            return {"right": -1, "also": -1}
        with mock.patch.object(provider, "active", return_value={"preset": "deepai"}), brains(full("audio"), route=ROUTE, check=check):
            parts = list(server.lesson_parts({"topic": "Heat", "style": "audio"}))
        made = [d["step"] for name, d in parts if name == "step"]; fixed = [d for name, d in parts if name == "fix"]
        self.assertEqual(len(fixed), 3)
        for f in fixed:
            self.assertEqual(f["step"]["check"]["q"], "Better?")
            self.assertEqual({k: v for k, v in f["step"].items() if k != "check"}, {k: v for k, v in made[f["i"]].items() if k != "check"})

    def test_a_tool_stops_the_call(self):
        self.mode("ok"); self.pick(); self.mode("tool")
        self.assertIn("something else than answer", self.refused(server.ask, "read my files"))
        self.mode("tool", "ok")
        self.assertEqual(server.ask("again"), {"ok": True})

    def test_plain_words_for_what_goes_wrong(self):
        self.mode("ok"); self.pick()
        for mode, words in (("signin", "not signed in"), ("model", "does not know that model"), ("broken", "stopped in the middle")):
            self.mode(mode)
            self.assertIn(words, self.refused(server.ask, "hi"))
        self.mode("slow"); time.sleep(0.2); self.halted.clear()
        with mock.patch.object(provider.deepai, "START", 0):
            self.assertIn("too long", self.refused(lambda: server.ask("hi", timeout=1)))
        self.mode("slow", "ok"); provider.deepai.chats.clear()
        with mock.patch.object(provider.deepai, "QUIET", 0.7):  # it says nothing: the call is stopped and asked again
            self.assertEqual(server.ask("hi"), {"ok": True})
        self.assertEqual(len(self.calls()), 2)
        chat = "b79d85f8-33c0-4d7c-b41f-4f749b556a88"
        for _ in range(100):  # the call would run on in DeepAI Code: it is stopped there too
            if self.halted:
                break
            time.sleep(0.02)
        self.assertEqual(set(self.halted), {chat})
        self.assertTrue(self.halt(chat))
        self.assertEqual((self.dir / "stopped").read_text(), chat)
        self.assertIn("can't look at pictures", self.refused(server.ask, [{"type": "text", "text": "x"}, {"type": "image_url", "image_url": {"url": PIC}}]))

    def test_it_is_not_offered_when_it_is_not_there(self):
        with mock.patch.object(provider.deepai, "tool", lambda: None):
            self.assertNotIn("deepai", [p["id"] for p in provider.state()["presets"]])


@mock.patch.object(provider, "addresses", lookup)
class Addresses(Clean):
    def test_what_may_be_typed(self):
        for typed, base, where in (
                ("http://127.0.0.1:11434/v1", "http://127.0.0.1:11434/v1", "pc"),
                ("localhost:11434", "http://localhost:11434", "pc"),
                ("HTTP://[::1]:1234/v1/", "http://[::1]:1234/v1", "pc"),
                ("box.lan:8000/v1", "http://box.lan:8000/v1", "home"),
                ("http://10.1.2.3/v1/v1", "http://10.1.2.3/v1", "home"),
                ("ai.example/v1/chat/completions", "https://ai.example/v1", "internet"),
                ("https://ai.example//api/v1/models", "https://ai.example/api/v1", "internet"),
                ("https://box.lan/v1", "https://box.lan/v1", "home")):
            self.assertEqual(provider.check_url(typed), (base, where), typed)

    def test_what_is_refused(self):
        for typed in ("", "ftp://box.lan", "http://ai.example/v1", "http://half.lan/v1", "http://nowhere.invalid/v1",
                      "https://me:pass@ai.example/v1", "http://me@127.0.0.1/v1", "https://ai.example/v1?key=1", "https://ai.example/v1#x",
                      "http://169.254.169.254/latest", "https://169.254.1.1/v1", "http://metadata.internal/v1", "http://2852039166/",
                      "http://[fe80::1]/v1", "http://[fe80::1%25eth0]/v1", "http://[::ffff:169.254.169.254]/v1", "http://[fd00:ec2::254]/",
                      "http://0.0.0.0:11434/v1", "http://100.100.100.200/", "http://127.0.0.1:99999/v1", "http://[bad/v1", "http://a b/v1", "http://8.8.8.8/v1"):
            with self.assertRaises(server.Oops, msg=typed):
                provider.check_url(typed)

    def test_home_means_it_really_resolves_there(self):
        self.assertIn("needs a key", self.refused(server.set_provider, {"preset": "other", "base": "https://half.lan/v1", "model": "m"}))
        self.assertIn("needs a key", self.refused(server.set_provider, {"preset": "openai", "model": "m"}))


class Keys(Clean):
    def test_saved_private_and_never_shown(self):
        ai = self.fake()
        state = self.save(ai)
        self.assertEqual(provider.FILE.stat().st_mode & 0o777, 0o600)
        self.assertEqual(ai.requests[0]["auth"], "Bearer " + KEY)
        for shown in (state, provider.state(), server.status()):
            self.assertNotIn(KEY, json.dumps(shown))
        self.assertEqual((state["active"], state["ready"], state["list"][0]["hasKey"]), ("other-1", True, True))
        self.assertEqual(server.status()["ai"]["model"], "fake-small")

    def test_not_saved_when_the_test_call_fails(self):
        for mode in ("401", "402", "429", "500", "broken", "echo_key"):
            self.refused(self.save, self.fake(mode))
        self.assertFalse(provider.FILE.exists())

    def test_a_key_belongs_to_its_address(self):
        ai, other = self.fake(), self.fake()
        self.save(ai)
        change = {"id": "other-1", "base": other.url, "model": "fake-small"}
        for f in (server.set_provider, provider.models):
            self.assertIn("new address", self.refused(f, change))
        self.assertEqual(other.requests, [])
        server.set_provider({**change, "base": ai.url.removesuffix("/v1")})  # the same place without /v1 keeps the key
        self.assertEqual(ai.requests[-1]["auth"], "Bearer " + KEY)
        server.set_provider({**change, "key": "sk-new-key-for-it"})
        self.assertEqual(other.requests[-1]["auth"], "Bearer sk-new-key-for-it")

    def test_a_redirect_is_not_followed(self):
        ai, other = self.fake("redirect"), self.fake()
        ai.redirect = other.url.removesuffix("/v1")
        self.assertIn("another address", self.refused(self.save, ai))
        self.assertIn("another address", self.refused(provider.models, {"preset": "other", "base": ai.url, "key": KEY}))
        self.assertEqual(other.requests, [])

    def test_where_it_connected_is_checked_before_anything_is_sent(self):
        """A name can answer one address when it is checked and another one later."""
        ai = self.fake()
        self.save(ai)
        ai.requests.clear()
        with mock.patch.object(provider, "kind", return_value="internet"):
            self.assertIn("won't connect", self.refused(server.ask, "hi"))
        with mock.patch.object(provider, "kind", return_value="never"):
            self.refused(server.ask, "hi")
        self.assertEqual(ai.requests, [])

    def test_the_key_stays_out_of_errors_answers_and_the_log(self):
        ai = self.fake()
        self.save(ai)
        ai.replies.append({"say": "your key is " + KEY})
        self.assertNotIn(KEY, json.dumps(server.ask("hi")))
        log = io.StringIO()
        with redirect_stderr(log):
            ai.replies.append("no json " + KEY)
            self.refused(server.ask, "hi")
            ai.modes.add("echo_key")
            self.refused(server.ask, "hi")
        self.assertNotIn(KEY, log.getvalue())

    def test_bad_keys_are_not_sent(self):
        ai = self.fake()
        for key in ("sk a b c", "sk-\r\nX-Evil: 1", "sk-ü", "k" * 501):
            self.refused(server.set_provider, {"preset": "other", "base": ai.url, "model": "m", "key": key})
        self.assertEqual(ai.requests, [])

    def test_the_old_key_file_still_works(self):
        ai = self.fake()
        provider.save_key(KEY)
        with mock.patch.dict(provider.PRESETS["hackclub"], base=ai.url):
            self.assertTrue(server.status()["key"])
            self.assertEqual(server.status()["ai"], {"name": "Hack Club AI", "model": server.MODEL, "vision": server.MODEL})
            server.ask("hi")
        sent = ai.requests[-1]
        self.assertEqual((sent["auth"], sent["body"]["model"], sent["body"]["reasoning"], sent["body"]["max_tokens"]),
                         ("Bearer " + KEY, server.MODEL, {"effort": "high"}, 16000))

    def test_alien_api_still_moves_hack_club(self):
        ai = self.fake()
        out = subprocess.run([sys.executable, "-c", "import provider; provider.save_key('sk-pretend-0123456789'); print(provider.chat(provider.hackclub(), 'm', [{'role':'user','content':'x'}])[0])"],
                             cwd=server.ROOT, env={**os.environ, "ALIEN_API": ai.url}, capture_output=True, text=True, timeout=30)
        self.assertIn('"ok"', out.stdout, out.stderr)
        self.assertEqual(ai.requests[0]["path"], "/v1/chat/completions")

    def test_switching_and_removing(self):
        ai = self.fake()
        provider.save_key(KEY)
        self.save(ai)
        self.assertEqual([p["id"] for p in provider.state()["list"]], ["hackclub", "other-1"])
        self.assertEqual(server.use_provider({"id": "hackclub"})["active"], "hackclub")
        self.assertEqual(server.use_provider({"id": "other-1"})["active"], "other-1")
        self.refused(server.use_provider, {"id": "openai"})
        with mock.patch.object(server, "ask", return_value={"ok": True}):
            server.set_key({"key": "sk-the-hack-club-one"})
        self.assertEqual(provider.state()["active"], "hackclub")  # the first screen's button puts Hack Club in use
        state = server.remove_provider({"id": "hackclub"})
        self.assertFalse(provider.KEY_FILE.exists())
        self.assertEqual(state["active"], "other-1")
        state = server.remove_provider({"id": "other-1"})
        self.assertEqual((state["active"], state["ready"], state["list"]), ("hackclub", False, []))

    def test_a_file_it_can_not_read_is_kept_aside(self):
        server.CONFIG.mkdir(parents=True, exist_ok=True); provider.FILE.write_text("{half")
        self.assertEqual(provider.state()["active"], "hackclub")
        self.assertEqual(provider.FILE.with_suffix(".broken").read_text(), "{half")


class Calls(Clean):
    def test_refused_settings_are_dropped_once_and_remembered(self):
        ai = self.fake("no_response_format", "no_reasoning", "no_max_tokens")
        self.save(ai)
        last = ai.requests[-1]["body"]
        self.assertEqual(set(last), {"model", "messages", "max_completion_tokens"})
        ai.requests.clear()
        server.ask("hi")
        self.assertEqual(len(ai.requests), 1)

    def test_a_refused_new_token_setting_is_dropped_too(self):
        ai = self.fake()
        self.save(ai)
        ai.requests.clear()
        ai.replies += [[400, {"error": "max_tokens is too large"}], [400, {"error": "max_completion_tokens is not supported"}], {"ok": True}]
        self.assertEqual(server.ask("hi"), {"ok": True})
        self.assertNotIn("max_tokens", ai.requests[-1]["body"]); self.assertNotIn("max_completion_tokens", ai.requests[-1]["body"])

    def test_a_400_about_something_else_is_not_retried(self):
        ai = self.fake()
        self.save(ai)
        ai.requests.clear(); ai.replies.append([400, {"error": "context too long"}])
        self.assertIn("error 400", self.refused(server.ask, "hi"))
        self.assertEqual(len(ai.requests), 1)

    def test_thinking_and_fences_around_the_answer(self):
        for text in ('{"a": "<think>x</think>"}', '<think>\nmaybe {"a": 0}\n</think>\n{"a": "<think>x</think>"}', 'maybe {"a": 0}</think>\n```json\n{"a": "<think>x</think>"}\n```',
                     'Here is {the plan}:\n```json\n{"a": "<think>x</think>"}\n```', '{"a": "<think>x</think>"}\nHope that helps!'):
            self.assertEqual(provider.parse(text), {"a": "<think>x</think>"}, text)
        self.assertEqual(provider.parse('{"code": "a\nb"}'), {"code": "a\nb"})  # a raw new line inside a string
        for text in ("", "[1]", '<think>{"a": 1}', '{"a": {"b": 1}'):
            with self.assertRaises(ValueError, msg=text):
                provider.parse(text)
        ai = self.fake("think", "fence")
        self.save(ai)
        self.assertTrue(server.ask("hi")["ok"])

    def test_the_vision_model_gets_the_pictures(self):
        ai = self.fake()
        self.save(ai, vision="fake-vision")
        self.assertEqual([r["body"]["model"] for r in ai.requests], ["fake-small", "fake-vision"])
        server.ask([{"type": "text", "text": "t"}, *server.pictures([PIC], 1)]); server.ask([{"type": "text", "text": "t"}])
        self.assertEqual([r["body"]["model"] for r in ai.requests[-2:]], ["fake-vision", "fake-small"])

    def test_the_checking_model_gets_only_the_checks(self):
        ai = self.fake()
        self.save(ai, checker="fake-large")
        self.assertEqual([r["body"]["model"] for r in ai.requests], ["fake-small", "fake-large"])
        ai.replies.extend([{"mistakes": []}, {"a": 1}])
        server.mistakes("x"); server.ask("x")
        self.assertEqual([r["body"]["model"] for r in ai.requests[-2:]], ["fake-large", "fake-small"])
        self.save(ai)  # empty: the same model again
        self.assertEqual(provider.active()["checker"], "fake-small")

    def test_a_vision_model_that_fails_is_said(self):
        ai = self.fake()
        ai.replies += [{"ok": True}, [404, {"error": "no such model"}]]
        self.assertIn("vision model", self.refused(lambda: self.save(ai, vision="nope")))

    def test_plain_words_with_the_provider_name(self):
        for mode, code, words in (("401", 401, "key is not right"), ("402", 402, "no money left"), ("403", 403, "blocked"),
                                  ("404", 502, "does not know that model"), ("429", 429, "Too many"), ("500", 502, "error 500")):
            ai = self.fake()
            self.wipe(); self.save(ai, name="My Box"); ai.modes.add(mode)
            with self.assertRaises(server.Oops) as c:
                server.ask("hi")
            self.assertEqual(c.exception.code, code)
            self.assertIn(words, str(c.exception)); self.assertNotIn("Hack Club", str(c.exception)); self.assertNotIn("back", c.exception.more)
            if mode != "429":
                self.assertIn("My Box", str(c.exception))

    def test_a_local_ai_that_is_off(self):
        with mock.patch.dict(provider.PRESETS["ollama"], base=f"http://127.0.0.1:{closed_port()}/v1"):
            said = self.refused(server.set_provider, {"preset": "ollama", "model": "llama"})
        self.assertIn("Ollama is not running on this PC", said)

    def test_a_local_ai_needs_no_key(self):
        ai = self.fake()
        with mock.patch.dict(provider.PRESETS["ollama"], base=ai.url):
            state = server.set_provider({"preset": "ollama", "model": "fake-small"})
            self.assertEqual((state["active"], state["ready"], state["list"][0]["hasKey"]), ("ollama", True, False))
            self.assertEqual(ai.requests[-1]["auth"], "")
            self.assertTrue(server.status()["key"])

    def test_a_slow_answer_gives_up(self):
        ai = self.fake()
        self.save(ai)
        ai.modes.add("slow"); ai.delay = 1.5
        self.assertIn("too long", self.refused(lambda: server.ask("hi", timeout=.3)))

    def test_a_missing_or_extra_v1(self):
        ai = self.fake()
        for typed in (ai.url.removesuffix("/v1"), ai.url + "/v1/", ai.url + "/chat/completions"):
            self.wipe()
            self.assertEqual(self.save(ai, base=typed)["list"][0]["base"], ai.url, typed)
        self.assertEqual(provider.models({"preset": "other", "base": ai.url[:-3]}), ["fake-large", "fake-small", "fake-vision"])

    def test_huge_and_odd_model_lists(self):
        ai = self.fake("huge_models")
        ask = {"preset": "other", "base": ai.url, "key": KEY}
        self.assertEqual(len(provider.models(ask)), 500)
        ai.modes = {"odd_models"}
        self.assertEqual(provider.models(ask), ["bare-string", "fake-large", "fake-small", "fake-vision", "named-only"])
        for body in ('"text"', "{}", '{"data": 5}', "<html>", "[" * 100000):
            with mock.patch.object(provider, "call", side_effect=lambda *a, **k: json.loads(body)):
                self.refused(provider.models, ask)


class Routes(Clean):
    @classmethod
    def setUpClass(cls):
        test_server.Server.setUpClass()

    @classmethod
    def tearDownClass(cls):
        test_server.Server.tearDownClass()

    def call(self, method, path, body=None, **headers):
        code, raw = test_server.Server.call(self, method, path, body, **headers)
        self.assertNotIn(KEY.encode(), raw)
        return code, json.loads(raw)

    def test_over_http(self):
        ai = self.fake()
        self.assertEqual(self.call("GET", "/api/provider")[1]["list"], [])
        body = {"preset": "other", "base": ai.url, "model": "fake-small", "key": KEY}
        self.assertEqual(self.call("POST", "/api/provider", body, Origin="https://evil.test")[0], 403)
        self.assertEqual(self.call("GET", "/api/provider", Host="evil.test")[0], 403)
        self.assertEqual(self.call("POST", "/api/provider/models", body)[1]["models"][0], "fake-large")
        self.assertEqual(self.call("POST", "/api/provider", body)[1]["active"], "other-1")
        self.assertEqual(self.call("GET", "/api/status")[1]["ai"]["model"], "fake-small")
        self.assertEqual(self.call("POST", "/api/provider/use", {"id": "other-1"})[0], 200)
        self.assertEqual(self.call("POST", "/api/provider/remove", {"id": "other-1"})[1]["list"], [])
        code, d = self.call("POST", "/api/provider", {"preset": "other", "base": "http://169.254.169.254", "model": "m"})
        self.assertEqual((code, d["field"]), (400, "base"))

    @unittest.skipUnless(sync_playwright, "Playwright is not installed")
    def test_the_settings_in_a_browser(self):
        ai = self.fake(key=KEY)
        url = f"http://localhost:{server.PORT}"
        with sync_playwright() as play:
            try:
                browser = play.chromium.launch(args=["--no-sandbox"])
            except Exception:
                self.skipTest("Playwright has no browser here")
            p = browser.new_page(viewport={"width": 390, "height": 844}); p.set_default_timeout(5000)
            errors = []; p.on("pageerror", lambda e: errors.append(str(e)))
            p.goto(url); p.click("#settings")
            self.assertEqual(p.locator("#dialog input").count(), 1)  # the first screen: one box
            p.click("#otherai"); p.wait_for_selector("#aiform")
            p.select_option("[name=preset]", "ollama")
            self.assertEqual((p.is_visible("[name=base]"), p.is_visible("[name=key]")), (False, False))
            p.select_option("[name=preset]", "other")
            p.fill("[name=base]", ai.url); p.fill("[name=key]", "sk-wrong-one"); p.fill("[name=model]", "fake-small"); p.click("#aiform .btn.go")
            p.wait_for_selector("#ainote.err:has-text('key is not right')")
            self.assertEqual(p.input_value("[name=base]"), ai.url)
            p.fill("[name=key]", KEY); p.click("#list"); p.select_option(".pickmodel", "fake-large")
            self.assertEqual(p.input_value("[name=model]"), "fake-large")
            p.click("#aiform .btn.go"); p.wait_for_selector("#ainote:has-text('It works')")
            self.assertEqual(p.input_value("[name=key]"), "")
            self.assertIn("in use", p.inner_text(".brains"))
            self.assertNotIn(KEY, p.content())
            p.click("[data-rm]"); p.click("[data-rm]:has-text('Really')"); p.wait_for_selector("#brain:has-text('No AI is set up')")
            browser.close()
            self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
