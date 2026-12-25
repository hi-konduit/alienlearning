"""The page in a real browser, with hand-made server replies. Skipped where Playwright and its browser are not installed."""
import json, threading, unittest

import test_server  # sets the test folders before the server is imported
from test_server import server

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

URL = "http://localhost:8429"
BROKE = (402, {"error": "Today's AI money is used up.", "back": "2030-01-02T00:00:00+00:00"})


@unittest.skipUnless(sync_playwright, "Playwright is not installed")
class Page(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.play = sync_playwright().start()
        try:
            cls.browser = cls.play.chromium.launch(args=["--no-sandbox"])
        except Exception:
            cls.play.stop()
            raise unittest.SkipTest("Playwright has no browser here")
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", 8429), server.Handler)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.play.stop(); cls.s.shutdown(); cls.s.server_close()

    def open(self, phone=False, **replies):
        """A new learner. replies: api name -> (code, body). Everything off this PC is cut off."""
        c = self.browser.new_context(viewport={"width": 390, "height": 844} if phone else {"width": 1280, "height": 900}, timezone_id="Asia/Kolkata", locale="en-US")
        self.addCleanup(c.close)
        c.add_init_script("if (!localStorage.alien) localStorage.alien = JSON.stringify({ sound: false, progress: {}, mine: [], me: { ways: {}, misses: [], likes: '' } })")
        p = c.new_page(); p.set_default_timeout(5000)
        replies = {"status": (200, {"key": True, "voice": {}}), **replies}

        def answer(route):
            code, body = replies.get(route.request.url.split("/api/")[-1], BROKE)
            route.fulfill(status=code, content_type="application/json", body=json.dumps(body))

        p.route(lambda u: not u.startswith(URL), lambda r: r.abort())
        p.route(URL + "/api/**", answer)
        errors = []; p.on("pageerror", lambda e: errors.append(str(e)))
        self.addCleanup(lambda: self.assertEqual(errors, []))
        with p.expect_response(URL + "/api/status"):
            p.goto(URL)
        return p

    def step(self, p, lesson, step):
        p.evaluate(f"teach(Roux.lessons[{lesson}], {step})")

    def test_a_failed_lesson_keeps_the_form(self):
        p = self.open(lesson=(400, {"error": "That does not look like a YouTube video link.", "field": "link"}))
        p.click("[data-t=Fractions]"); p.click("[data-v='A little bit']")
        p.fill("[name=notes]", "halves"); p.fill("[name=link]", "nope"); p.click("button[form=f]")
        p.wait_for_selector("#linkerr:has-text('YouTube')")
        self.assertEqual((p.input_value("[name=notes]"), p.input_value("[name=link]")), ("halves", "nope"))
        self.assertEqual(p.get_attribute("[data-v='A little bit']", "aria-pressed"), "true")
        self.assertIn("Fractions?", p.inner_text(".talk"))

    def test_no_money_shows_the_students_own_time(self):
        p = self.open()
        p.click("[data-t='']"); p.fill("[name=topic]", "Knots"); p.click("button[form=f]")
        p.wait_for_selector("#err:has-text('used up')")
        self.assertRegex(p.inner_text("#err"), r"comes back (today|tomorrow) at 5:30\sAM")
        self.assertEqual(p.input_value("[name=topic]"), "Knots")

    def test_a_failed_question_keeps_the_question_and_the_step(self):
        p = self.open(); self.step(p, 0, 0)
        words = p.inner_text("#talk")
        p.fill("#ask input", "Why green?"); p.click("#ask button")
        p.wait_for_selector("#askerr:has-text('used up')")
        self.assertEqual((p.inner_text("#talk"), p.input_value("#ask input")), (words, "Why green?"))

    def test_an_answered_question_leaves_the_box(self):
        p = self.open(ask=(200, {"say": "Because!"})); self.step(p, 0, 0)
        p.fill("#ask input", "Why?"); p.click("#ask button")
        p.wait_for_selector("#talk:has-text('Because!')")
        self.assertEqual(p.input_value("#ask input"), "")

    def test_teaching_alien_keeps_the_box_when_it_fails(self):
        p = self.open(); self.step(p, 0, 0)
        p.click("[data-w=teach]"); p.fill("#talk textarea", "Yellow up"); p.click("#talk .btn")
        p.wait_for_selector("#talk .err:has-text('used up')")
        self.assertEqual(p.input_value("#talk textarea"), "Yellow up")

    def test_the_quiz_says_why_the_step_went(self):
        p = self.open(); self.step(p, 0, 0); p.click("#did")
        self.assertIn("before you move on", p.inner_text(".talk"))

    def test_likes_are_saved_while_typing(self):
        p = self.open(); p.click("[data-tab=me]"); p.type("#likes", "cats")
        self.assertEqual(p.evaluate("JSON.parse(localStorage.alien).me.likes"), "cats")  # the box never lost focus
        p.wait_for_selector("#saved:has-text('Saved')")

    def test_an_empty_topic_says_so(self):
        p = self.open(); p.click("#go button")
        self.assertEqual(p.inner_text("#goerr"), "Type a topic first")
        self.assertEqual(p.get_attribute("#go input", "maxlength"), "100")

    def test_the_side_edges_heading_and_answer_agree(self):
        p = self.open(); self.step(p, 3, 3)
        see = lambda: p.inner_text("#demo")
        p.click("[data-s=UF]")
        self.assertIn("Tap where orange-yellow is", see()); self.assertIn("Red-yellow: top front.", see())
        p.click("[data-s=UF]")  # take it back
        self.assertIn("Tap where red-yellow is", see()); self.assertNotIn("top front.", see())
        p.click("[data-s=UF]"); p.click("[data-s=UR]"); done = see()
        self.assertNotIn("Tap where", done); self.assertIn("Do these moves", done); self.assertIn("Start again", done)
        p.click("[data-s=UB]")  # a third spot changes nothing
        self.assertEqual(see(), done)
        p.click("[data-again]")
        self.assertIn("Tap where red-yellow is", see()); self.assertNotIn("Do these moves", see())

    def test_the_move_player_says_it_is_over(self):
        p = self.open(); self.step(p, 0, 2); p.click("[data-c=next]")
        self.assertTrue(p.is_disabled("[data-c=next]"))
        self.assertIn("all the moves", p.inner_text("#demo")); self.assertEqual(p.inner_text("[data-c=play]"), "Again")
        p.click("[data-c=back]")
        self.assertTrue(p.is_enabled("[data-c=next]")); self.assertNotIn("all the moves", p.inner_text("#demo"))

    def test_the_clip_box_has_words_or_is_gone(self):
        p = self.open()
        p.evaluate("ytReady = new Promise(() => {}); win(Roux.lessons[0])")
        self.assertIn("Loading the clip", p.inner_text("#tv"))
        p.evaluate("ytReady = Promise.reject(); ytReady.catch(() => {}); win(Roux.lessons[0])")
        p.wait_for_selector("#tv", state="detached")
        self.assertNotIn("victory clip", p.inner_text("#app"))

    def test_the_bar_is_small_on_a_phone_and_covers_nothing(self):
        p = self.open(phone=True); self.step(p, 3, 3)
        self.assertLess(p.evaluate("$('.tongue').offsetHeight"), 90)
        self.assertGreaterEqual(p.evaluate("Math.min(...[...document.querySelectorAll('.tongue .btn')].map(b => b.offsetHeight))"), 44)
        for spot in ("DF", "DB"):
            p.click(f"[data-s={spot}]")
            gap = p.evaluate(f"$('.tongue').getBoundingClientRect().top - $('[data-s={spot}]').getBoundingClientRect().bottom")
            self.assertGreaterEqual(gap, 0, spot)
        p.click("#home"); p.click("[data-t=Fractions]")  # the form: its button sits under the notes, never over them
        over = "$('[name=notes]').getBoundingClientRect().bottom - $('.tongue').getBoundingClientRect().top"
        self.assertLessEqual(p.evaluate(over), 0)

    def test_the_home_tabs_all_fit_a_phone(self):
        p = self.open(phone=True)
        self.assertLessEqual(p.evaluate("Math.max(...[...document.querySelectorAll('[data-tab]')].map(b => b.getBoundingClientRect().right))"), 390)


if __name__ == "__main__":
    unittest.main()
