"""The four learning styles, on the server side: what is asked, which parts come through, and that nothing else is made. No real AI is used."""
import copy, json, re, unittest
from unittest import mock

from test_server import LESSON, ROUTE, STEP, brains, server  # first: it sets the test folders
import lesson

CHECK = STEP["check"]
TOOL = {
    "hands": {"type": "piston", "scene": "piston", "hold": "volume", "goals": [{"say": "Reach 2 bar", "when": "P > 2"}]},
    "visual": {"type": "diagram", "layout": "chain", "things": [{"id": "a", "icon": "🔥", "label": "Heat", "tell": "It flows."}, {"id": "b", "icon": "🧊", "label": "Ice", "tell": "It melts."}], "flows": [{"from": "a", "to": "b"}]},
    "audio": {"type": "cards", "cards": []},
    "memorize": {"type": "flash", "cards": [{"front": f"q{i}", "back": f"a{i}", "trick": "t"} for i in range(4)]},
}
WANT = {"hands": {"title", "say", "do", "tool", "check"}, "visual": {"title", "say", "tool", "check"}, "audio": {"title", "lines", "talk", "check"}, "memorize": {"title", "say", "tool"}}


def everything(style, n=1):
    """A step in which the AI wrote every field there is, needed or not."""
    return {**copy.deepcopy(STEP), "title": f"Step {n}", "say": f"say {n}", "lines": [f"line {i} of {n}" for i in range(5)], "talk": {"ask": "Why?", "good": "Because."}, "tool": copy.deepcopy(TOOL[style])}


def full(style):
    return {"title": "L", "can": ["a", "b", "c"], "rules": ["one", "two", "three", "four"], "plan": ["p2", "p3"], "steps": [everything(style, n) for n in (1, 2, 3, 4)]}


def run(style, **more):
    with brains(full(style), route={**ROUTE, "goal": "Understand thermodynamics."}) as said:
        parts = list(server.lesson_parts({"topic": "Thermodynamics", "style": style, **more}))
    return parts, said


class Styles(unittest.TestCase):
    def test_each_style_gives_only_its_own_parts(self):
        for style in lesson.STYLES:
            with self.subTest(style):
                parts, said = run(style)
                steps = [d["step"] for name, d in parts if name == "step"]
                self.assertEqual([len(steps), {frozenset(s) for s in steps}], [3, {frozenset(WANT[style])}])
                self.assertEqual(next(d for name, d in parts if name == "title")["style"], style)
                self.assertEqual(next(d for name, d in parts if name == "done").get("rules"), ["one", "two", "three"] if style == "hands" else None)

    def test_the_prompt_asks_for_nothing_the_style_does_not_show(self):
        for style, S in lesson.STYLES.items():
            for kind in lesson.KINDS:
                with self.subTest(style, kind=kind):
                    with brains(full(style), route={**ROUTE, "kind": kind}) as said, mock.patch.object(lesson, "find_videos", return_value={"state": "unsure"}):
                        list(server.lesson_parts({"topic": "T", "style": style}))
                    for prompt in said["lesson"][:2]:
                        shape = prompt.split("JSON shape:")[1]
                        fields = {f for f in lesson.FIELDS if f'\n "{f}": ' in shape}
                        self.assertEqual(fields, set(S["fields"]) - {"title"} - (set() if kind == "strategy" else {"moves"}))
                        self.assertEqual(set(re.findall(r'"type": "(\w+)"', shape)), set(lesson.tools_of(kind, style)))
                        self.assertIn(S["rules"], prompt)
                        self.assertNotIn("4 steps", prompt); self.assertIn("3 steps", prompt); self.assertNotIn("@@", prompt)
                        rules = prompt.split("JSON shape:")[0]
                        self.assertFalse({"tiny", "nickname", "story", "draw"} & set(re.findall(r'"(\w+)"', rules)))
                    self.assertEqual('"rules": [' in said["lesson"][1], style == "hands")

    def test_a_style_is_a_smaller_request_than_a_whole_lesson(self):
        with brains(LESSON) as said:
            list(server.lesson_parts({"topic": "T"}))
        whole = len(said["lesson"][0])
        for style in ("audio", "memorize", "visual"):
            self.assertLess(len(run(style)[1]["lesson"][0]), whole, style)

    def test_drills_skip_the_planner(self):
        plans = {style: any("Plan steps 2 and 3" in c for c in run(style)[1]["check"]) for style in lesson.STYLES}
        self.assertEqual(plans, {"hands": True, "visual": True, "audio": True, "memorize": False})

    def test_no_style_is_the_old_lesson(self):
        for body in ({"topic": "T"}, {"topic": "T", "style": "nope"}, {"topic": "T", "style": ["hands"]}):
            with brains(LESSON) as said:
                parts = list(server.lesson_parts(body))
            self.assertNotIn("style", next(d for name, d in parts if name == "title"))
            self.assertIn("tiny", next(d for name, d in parts if name == "step")["step"])
            self.assertIn("A lesson has 4 steps", said["lesson"][0]); self.assertNotIn("The learner picked", said["lesson"][0])

    def test_a_step_without_its_heart_is_refused(self):
        for style, less in (("visual", "tool"), ("memorize", "tool"), ("audio", "lines"), ("audio", "talk"), ("hands", "do"), ("hands", "check")):
            step = everything(style); del step[less]
            with self.subTest(style, less=less), self.assertRaises((KeyError, ValueError)):
                server.clean_step(step, style)
        with self.assertRaises(ValueError):  # a tool of another style does not count
            server.clean_step({**everything("memorize"), "tool": TOOL["visual"]}, "memorize")
        with self.assertRaises(ValueError):
            server.clean_step({**everything("audio"), "lines": ["one"]}, "audio")

    def test_empty_lines_in_a_story_are_left_out(self):
        self.assertEqual(server.clean_step({**everything("audio"), "lines": ["a", "", "b", "c", ""]}, "audio")["lines"], ["a", "b", "c"])

    def test_a_missing_tool_is_known_before_any_checker_is_asked(self):
        step = server.clean_step({**everything("hands"), "tool": None}, "hands")
        self.assertIn("missing", lesson.problem(step, "knowledge", "hands"))
        self.assertEqual(lesson.problem(server.clean_step(everything("audio"), "audio"), "code", "audio"), "")
        self.assertIn("does not belong", lesson.problem(server.clean_step(everything("hands"), "hands"), "code", "hands"))

    def test_repairs_and_new_ideas_stay_in_the_style(self):
        for style in lesson.STYLES:
            with self.subTest(style):
                asked = []
                def ask(content, **k):
                    asked.append(content)
                    return {"wrong": True, "new": everything(style)} if "strict" in content else everything(style)
                with mock.patch.object(server, "ask", side_effect=ask):
                    got = server.mend({"step": everything(style), "why": "it broke", "lesson": "L", "plan": {"kind": "knowledge", "goal": "g", "style": style}})["step"]
                    new = server.fix({"step": {**everything(style), "style": style, "kind": "knowledge"}, "picked": "a", "right": "c"})
                self.assertEqual([set(got), set(new)], [WANT[style]] * 2)
                self.assertIn(lesson.step_shape("knowledge", style), asked[0]); self.assertIn(lesson.step_shape("knowledge", style), asked[-1])


class EarlyBrace(unittest.TestCase):
    """Claude Haiku closes the tool one brace too early now and then: the step is still read whole."""
    STEP = {"title": "A", "say": "b", "do": "c", "tool": {"type": "form", "cues": ["d"], "drill": {"do": "e"}, "film": True}, "check": {"q": "f"}}

    def test_a_tool_closed_too_early(self):
        good = json.dumps({"steps": [self.STEP, self.STEP], "can": ["x"]})
        bad = good.replace('["d"], "drill"', '["d"]}, "drill"', 1)
        self.assertNotEqual(good, bad)
        for text in (good, bad):
            parts = server.lesson.Parts()
            self.assertEqual(parts.feed(text), [self.STEP, self.STEP])
            self.assertEqual(json.loads(parts.text)["can"], ["x"])



if __name__ == "__main__":
    unittest.main()
