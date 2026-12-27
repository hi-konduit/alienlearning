"""How do you learn best: the question, the saved default, the pick for one lesson, and that each style shows only its own parts. In a real browser."""
import json, unittest

import test_page
from test_styles import WANT, everything

STYLES = ("hands", "visual", "audio", "memorize")
# What may be on a step in each style. Everything else must not be there.
PARTS = {"#pod": {"audio"}, ".todo": {"hands"}, "#rules": {"hands"}, ".see .pt": {"hands", "visual", "memorize"}, "#ask": {"hands", "visual", "audio"}, ".talkback": {"audio"}}
NO_KEY = (200, {"key": False, "voice": {}})


def ndjson(style, **more):
    steps = [{k: v for k, v in everything(style, n).items() if k in WANT[style]} for n in (1, 2, 3)]
    return [{"part": "title", **{"title": "Thermo", "kind": "concept", "style": style}}, *({"part": "step", "i": i, "step": s} for i, s in enumerate(steps)), {"part": "done", "can": ["a", "b", "c"], **more}]


@unittest.skipUnless(test_page.sync_playwright, "Playwright is not installed")
class Styled(unittest.TestCase):
    setUpClass, tearDownClass, open = classmethod(test_page.Page.setUpClass.__func__), classmethod(test_page.Page.tearDownClass.__func__), test_page.Page.open

    def new(self, style="", **how):
        """A learner who never picked a style, or who has this default."""
        p = self.open(**how); p.evaluate(f"store.style = '{style}'; save(); home()"); return p

    def saved(self, p):
        return p.evaluate("JSON.parse(localStorage.alien).style")

    def only(self, p, style):
        for part, ok in PARTS.items():
            self.assertEqual(p.locator(part).count() > 0, style in ok, f"{part} in {style}")
        self.assertEqual(p.locator("nav [data-w]").count(), 0)  # the old six ways are not there
        self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 0)

    def test_the_first_lesson_asks_once_and_keeps_the_answer(self):
        for phone in (False, True):
            with self.subTest(phone=phone):
                p = self.new(phone=phone, status=NO_KEY)
                self.assertFalse(p.is_visible(".stylerow"))
                p.click("[data-now=thermodynamics]"); p.wait_for_selector(".styles")
                self.assertIn("How do you learn best?", p.inner_text(".talk")); self.assertEqual(p.locator(".stylecard").count(), 4)
                self.assertEqual(p.locator(".stylecard .eg").count(), 4); self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 0)
                p.click("[data-style=audio]"); p.wait_for_selector("#pod"); self.assertEqual(self.saved(p), "audio")
                p.reload(); p.wait_for_selector("[data-now]"); p.click("[data-now=thermodynamics]"); p.wait_for_selector("#pod")
                self.assertEqual(p.locator(".styles").count(), 0)

    def test_going_back_picks_nothing(self):
        p = self.new(); p.click("[data-t=Fractions]"); p.click("#h"); self.assertEqual(self.saved(p), "")

    def test_a_pick_for_one_lesson_leaves_the_default(self):
        p = self.new("hands", status=NO_KEY)
        self.assertEqual(p.get_attribute("[data-once=hands]", "aria-pressed"), "true")
        p.click("[data-once=memorize]"); p.click("[data-now=thermodynamics]"); p.wait_for_selector(".pt-flash"); self.only_after(p)
        self.assertEqual(self.saved(p), "hands"); p.click("#home")
        self.assertEqual(p.get_attribute("[data-once=hands]", "aria-pressed"), "true")
        p.click("[data-now=thermodynamics]"); p.wait_for_selector(".todo")

    def only_after(self, p):
        self.assertEqual(p.locator(".todo").count(), 0)

    def test_the_style_button_changes_the_default(self):
        p = self.new("hands"); p.click("#style"); p.click("dialog [data-style=visual]")
        self.assertEqual((self.saved(p), p.get_attribute("[data-once=visual]", "aria-pressed"), p.locator("dialog[open]").count()), ("visual", "true", 0))
        p.click("[data-tab=me]"); self.assertIn("Visual", p.inner_text("main")); p.click("#mystyle"); p.click("dialog [data-style=audio]"); self.assertEqual(self.saved(p), "audio")

    def test_ready_thermodynamics_in_each_style_has_only_its_parts(self):
        for size in ((1280, 900), (360, 780)):
            p = self.new("hands", size=size)
            for style in STYLES:
                for i in range(3):
                    with self.subTest(style, step=i, wide=size[0]):
                        p.evaluate(f"teach(Ready.lesson('thermodynamics', '{style}'), {i})")
                        p.wait_for_selector("#pod" if style == "audio" else ".see .pt > *")
                        self.only(p, style); self.assertNotIn("did not hold up", p.inner_text("main"))
                        self.assertNotRegex(p.inner_text("main"), r"\b(null|undefined|NaN)\b")

    def test_every_ready_lesson_can_be_finished_with_no_key(self):
        for style in STYLES:
            with self.subTest(style):
                p = self.new(style, status=NO_KEY); p.click("[data-now=thermodynamics]")
                for i in range(3):
                    p.wait_for_selector(f"#bar:has-text('{i + 1}/3')"); p.wait_for_selector("#did"); p.click("#did")
                    if style != "memorize":
                        p.click(f".answers button >> nth={p.evaluate(f'Ready.lesson(`thermodynamics`, `{style}`).steps[{i}].check.answer')}")
                        p.click("#n")
                p.wait_for_selector("text=YOU DID THAT!")
                self.assertEqual(p.locator(".rules li").count(), 3 if style == "hands" else 0); self.assertEqual(p.locator("#tv").count(), 0)
                self.assertTrue(p.evaluate(f"store.progress['ready-thermodynamics-{style}'].done"))

    def test_teach_it_another_way_switches_at_the_same_step(self):
        p = self.new("hands", status=NO_KEY); p.evaluate("teach(Ready.lesson('thermodynamics', 'hands'), 1)")
        p.click("#stuck"); self.assertEqual(p.locator("#switch button").count(), 3)
        p.click("[data-to=audio]"); p.wait_for_selector("#pod"); self.assertIn("2/3", p.inner_text("#bar")); self.assertEqual(self.saved(p), "hands")

    def test_typing_thermodynamics_without_a_key_opens_the_ready_lesson(self):
        p = self.new("visual", status=NO_KEY); p.evaluate("setup('thermodynamics')"); p.wait_for_selector(".see .pt canvas")

    def test_a_lesson_of_the_ai_gets_the_style_and_shows_only_that(self):
        for style in STYLES:
            with self.subTest(style):
                p = self.new("hands"); asked = []
                body = "".join(json.dumps(x) + "\n" for x in ndjson(style, **({"rules": ["one", "two", "three"]} if style == "hands" else {})))

                def answer(route):
                    asked.append(route.request.post_data_json); route.fulfill(status=200, content_type="application/x-ndjson", body=body)
                p.route("**/api/lesson", answer)
                if style != "hands":
                    p.click(f"[data-once={style}]")
                p.click("[data-t=Fractions]"); p.click("[data-v='A little bit']"); p.click("button[form=f]"); p.wait_for_selector("#did")
                self.assertEqual(asked[0]["style"], style)
                p.wait_for_selector("#pod" if style == "audio" else ".see .pt > *"); self.only(p, style); self.assertIn("1/3", p.inner_text("#bar"))
                if style == "hands":
                    p.wait_for_selector("#rules:has-text('one')")
                p.click("#stuck"); p.click("#switch button"); p.wait_for_timeout(300)
                self.assertEqual(asked[1]["style"], p.evaluate(f"Styles.ids.find(x => x !== '{style}')")); self.assertEqual(asked[1]["topic"], "Fractions"); self.assertEqual(self.saved(p), "hands")

    def test_the_story_is_read_line_by_line_then_asks(self):
        p = self.new("audio"); p.evaluate("window.heard = []; speak = async t => { heard.push(t); return true; }; store.sound = true; teach(Ready.lesson('thermodynamics', 'audio'), 0)")
        p.wait_for_selector("#play:has-text('Play again')")
        self.assertEqual(p.evaluate("heard.slice(0, 6)"), p.evaluate("Ready.lesson('thermodynamics', 'audio').steps[0].lines"))
        self.assertFalse(p.is_visible("#good")); p.click("#said"); self.assertTrue(p.is_visible("#good"))
        p.click("#did"); p.wait_for_selector(".answers"); self.assertIn("A: ", p.evaluate("heard.at(-1)"))

    def test_no_voice_is_said_and_the_words_are_shown(self):
        p = self.new("audio"); p.evaluate("speak = async () => false; store.sound = true; teach(Ready.lesson('thermodynamics', 'audio'), 0)")
        p.wait_for_selector("#podnote:has-text('read along')"); self.assertTrue(p.is_visible(".script"))

    def test_the_flash_cards_bring_a_miss_back(self):
        p = self.new("memorize"); p.evaluate("teach(Ready.lesson('thermodynamics', 'memorize'), 0)")
        first = p.inner_text(".pt-flash .pt-big"); p.click("text=Show the answer"); p.click("text=Not yet"); seen = []
        for _ in range(4):
            seen.append(p.inner_text(".pt-flash .pt-big")); p.click("text=Show the answer"); p.click("text=I knew it")
        self.assertEqual(seen[-1], first); p.click("text=Quick round"); self.assertEqual(p.locator(".pt-pick").count(), 4)


if __name__ == "__main__":
    unittest.main()
