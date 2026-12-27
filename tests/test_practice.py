"""The practice tools of a lesson in a real browser: they open, fit a phone, and react to a learner. Skipped where Playwright is not installed."""
import json, unittest

import test_server  # sets the test folders before the server is imported
from test_server import STEP
import test_page

FORM = {"type": "form", "cues": [{"part": "Grip", "do": "hold it low"}, {"part": "Knees", "do": "dip"}], "mistakes": [{"see": "it spins", "fix": "wait a breath"}], "drill": {"do": "Pull and catch.", "reps": 10, "goal": "2 clean in a row"}, "film": "Phone at hip height."}
CHESS = {"type": "chess", "before": ["e4", "e5"], "line": [{"move": "Nf3", "why": "It hits e5."}, {"move": "Nc6", "why": "Guards it."}, {"move": "Bc4", "why": "It looks at f7."}], "side": "white"}
PYTHON = {"type": "code", "lang": "python", "task": "Double it.", "starter": "def double(n):\n    return n", "solution": "def double(n):\n    return n * 2", "tests": [{"call": "double(2)", "want": "4"}, {"call": "double('a')", "want": "'aa'"}], "hint": "Which sign means times?"}
JS = {**PYTHON, "lang": "js", "starter": "function double(n) { return n; }", "solution": "function double(n) { return n * 2; }", "tests": [{"call": "double(2)", "want": "4"}]}
CARDS = {"type": "cards", "cards": [{"q": "7 x 8", "a": ["56"], "why": "49 and 7."}, {"q": "What makes ATP?", "a": ["ATP synthase"], "why": "It turns."}]}
ALL = [FORM, CHESS, PYTHON, JS, CARDS, {"type": "piano", "notes": ["C4", "E4", "G4"], "how": "together", "fingers": [1, 3, 5]}, {"type": "piano", "chords": [["C4", "E4"], ["F4", "A4"]]},
       {"type": "fretboard", "instrument": "guitar", "chords": ["C", "G", "D"]}, {"type": "rhythm", "bpm": 90, "beats": 4, "hits": [1, 2.5, 3], "bars": 2}, {"type": "pitch", "notes": ["A3"], "long": 2},
       {"type": "speak", "lang": "es-MX", "lines": [{"say": "¿Cuánto es?", "means": "How much is it all together?"}]}, {"type": "sketch", "task": "Draw a mug.", "guide": "box", "look_for": ["The top is an ellipse"]},
       {"type": "timeline", "task": "Cut on the beats.", "shots": [{"name": "Hands", "secs": 1.8}, {"name": "Street", "secs": 3.4}, {"name": "Face", "secs": 2.1}], "total": 6, "beats": [2, 4]},
       {"type": "sandbox", "inputs": [{"id": "m", "name": "Mass", "min": 1, "max": 10, "start": 2, "unit": "kg"}, {"id": "a", "name": "Push", "min": 1, "max": 10, "start": 3}], "outputs": [{"id": "F", "name": "Force", "is": "m * a", "unit": "N"}], "goals": [{"say": "Reach 50 N", "when": "F >= 50"}]},
       {"type": "piston", "scene": "piston", "hold": "volume", "goals": [{"say": "Reach 2 bar", "when": "P > 2"}]}, {"type": "piston", "scene": "contact"},
       *({"type": "diagram", "layout": how, "things": [{"id": i, "icon": "🔥", "label": f"Thing {i}", "tell": "It moves."} for i in "abcd"], "flows": [{"from": "a", "to": "b", "label": "heat"}, {"from": "a", "to": "c"}, {"from": "a", "to": "d"}]} for how in ("chain", "cycle", "hub")),
       {"type": "flash", "cards": [{"front": f"Question {i}", "back": f"Answer {i}", "trick": "A trick."} for i in range(5)]}]
MOUNT = """async d => { window.T?.stop(); const r = await Practice.ready(d); if (!r) return false; const m = document.querySelector('main');
  m.innerHTML = '<div class=see><div class=tool><div id=T></div></div></div>'; window.D = [];
  window.T = Practice.mount(document.getElementById('T'), r, { say() {}, speak: async () => {}, play() {}, devices: window.Devices, look: async () => ({ verdict: 'yes', say: 'ok' }), done: w => D.push(w) }); return true; }"""


@unittest.skipUnless(test_page.sync_playwright, "Playwright is not installed")
class Practice(unittest.TestCase):
    setUpClass, tearDownClass, open = classmethod(test_page.Page.setUpClass.__func__), classmethod(test_page.Page.tearDownClass.__func__), test_page.Page.open

    def page(self, **how):
        p = self.open(**how)
        p.goto(test_page.URL); p.wait_for_selector("nav.teeth")
        return p

    def test_every_tool_opens_and_fits(self):
        for size in ((1280, 900), (360, 780)):
            p = self.page(size=size)
            for spec in ALL:
                with self.subTest(spec["type"], wide=size[0]):
                    self.assertTrue(p.evaluate(MOUNT, spec))
                    self.assertNotIn("broke", p.inner_text("#T")); self.assertNotRegex(p.inner_text("#T"), r"\b(null|undefined|NaN)\b")
                    self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 0)

    def test_a_drill_and_cards_and_a_chess_line_can_be_finished(self):
        p = self.page()
        p.evaluate(MOUNT, FORM)
        for name in ("Clean one", "Not clean", "Clean one", "Clean one"):
            p.get_by_role("button", name=name, exact=True).click()
        self.assertEqual(p.evaluate("D"), ["2 clean in a row!"])
        p.evaluate(MOUNT, CARDS)
        for said in ("56", "atp synthase"):
            p.locator("#T input").fill(said); p.get_by_role("button", name="Check").click(); p.get_by_role("button", name="Next").click()
        self.assertEqual(p.evaluate("D"), ["2 of 2 right the first time."])
        p.evaluate(MOUNT, CHESS); move = lambda m: (p.locator("#T input").fill(m), p.get_by_role("button", name="Play", exact=True).click())
        move("Nh3"); self.assertIn("not this plan", p.inner_text("#T .pt-say")); move("Ke3"); self.assertIn("not a move you can make", p.inner_text("#T .pt-say"))
        move("Nf3"); p.get_by_text("They play Nc6").wait_for(); move("Bc4")
        self.assertEqual(p.evaluate("D"), ["You found every move!"])

    def test_code_really_runs_and_a_wrong_answer_is_shown(self):
        p = self.page()
        for spec in (PYTHON, JS):
            with self.subTest(spec["lang"]):
                p.evaluate(MOUNT, spec); go = p.get_by_role("button", name="Run my code")
                go.click(); p.get_by_text("double(2) gives 2, it should give 4").wait_for()
                p.locator("#T textarea").fill(spec["solution"]); go.click(); p.get_by_text("Every test is green").first.wait_for()
                self.assertEqual(p.evaluate("D"), ["Every test is green!"])

    def test_code_can_not_reach_the_page_or_the_net_and_a_loop_is_stopped(self):
        p = self.page()
        run = lambda lang, code, call="1": p.evaluate("([l, c, t]) => PracticeTools.code.run(l, c, [{ call: t, want: '1' }])", [lang, code, call])
        self.assertTrue(run("js", "while (true) {}")["slow"])
        self.assertTrue(run("js", "", "typeof document === 'undefined' && typeof localStorage === 'undefined' ? 1 : 0")["tests"][0]["ok"])
        self.assertTrue(run("js", "", f"fetch('{test_page.URL}/api/status').then(() => 0, () => 1)")["tests"][0]["ok"])

    def test_a_tool_that_does_not_work_is_left_out(self):
        p = self.page()
        for bad in ({**CHESS, "line": [{"move": "Ke3"}]}, {**PYTHON, "solution": "def double(n):\n    return n * 3"}, {**JS, "starter": JS["solution"]}, {"type": "nope"}):
            self.assertFalse(p.evaluate(MOUNT, bad))

    def test_a_broken_tool_is_repaired_once(self):
        """The page tells the server what went wrong and shows the step that comes back."""
        bad = {**STEP, "kind": "strategy", "tool": {**CHESS, "line": [{"move": "Ke3"}]}}; good = {**STEP, "say": "Fresh words", "tool": CHESS}
        p = self.page(mend=(200, {"step": good})); asked = []
        p.on("request", lambda r: r.url.endswith("/api/mend") and asked.append(json.loads(r.post_data)))
        steps = [bad, STEP]
        p.evaluate("s => teach({ id: 'x1', title: 'L', kind: 'strategy', level: 'beginner', goal: 'g', can: ['a'], steps: s }, 0)", steps)
        p.locator(".pt-board").wait_for()
        self.assertEqual(len(asked), 1); self.assertIn("Ke3", asked[0]["why"]); self.assertEqual(asked[0]["plan"]["kind"], "strategy")


if __name__ == "__main__":
    unittest.main()
