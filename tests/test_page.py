"""The page in a real browser, with hand-made server replies. Skipped where Playwright and its browser are not installed."""
import json, threading, unittest

import test_server  # sets the test folders before the server is imported
from test_server import server

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

URL = f"http://localhost:{server.PORT}"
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
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.play.stop(); cls.s.shutdown(); cls.s.server_close()

    def open(self, phone=False, size=None, **replies):
        """A new learner. replies: api name -> (code, body). Everything off this PC is cut off."""
        c = self.browser.new_context(viewport={"width": size[0], "height": size[1]} if size else {"width": 390, "height": 844} if phone else {"width": 1280, "height": 900}, timezone_id="Asia/Kolkata", locale="en-US")
        self.addCleanup(c.close)
        c.add_init_script("if (self === top && !localStorage.alien) localStorage.alien = JSON.stringify({ sound: false, progress: {}, mine: [], style: 'hands', me: { ways: {}, misses: [], likes: '' } })")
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

    def test_a_lesson_that_stopped_half_way_is_not_finished(self):
        step = {"title": "One", "say": "Hi.", "do": "Clap.", "check": {"q": "Which?", "options": ["a", "b", "c"], "answer": 0, "why": "It is a."}}
        for phone in (False, True):
            p = self.open(phone=phone)
            p.evaluate("""s => { const l = { id: 'x', title: 'T', kind: 'physical', style: 'hands', can: ['c'], steps: [s], short: 3, asked: { topic: 'T', level: '', notes: '', style: 'hands' } }; store.mine.unshift(l); teach(l, 0); }""", step)
            self.assertIn("1/3", p.inner_text("#bar"))
            p.click("#did"); p.click("[data-o='0']"); p.click("#n:has-text('Next step')")
            p.wait_for_selector("text=You did 1 of 3 steps")
            self.assertNotIn("YOU DID THAT", p.inner_text("body")); self.assertFalse(p.evaluate("!!prog('x').done"))
            p.click("#one"); p.wait_for_selector("#did")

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

    def teach_me_again(self, p):
        self.step(p, 0, 0); p.click("#did")
        p.click(f"[data-o='{p.evaluate('(Roux.lessons[0].steps[0].check.answer + 1) % 3')}']"); p.click("#r")
        p.wait_for_selector("#talk .sub.err")
        shown = p.evaluate("$('[data-w][aria-pressed=true]').dataset.w")
        self.assertNotIn(shown, ("say", "draw"))  # another way than the one that just missed, with words on screen
        return p.inner_text("#talk .sub")

    def test_teach_me_again_says_why_it_could_not(self):
        self.assertRegex(self.teach_me_again(self.open()), r"used up\. It comes back (today|tomorrow) at 5:30\sAM")
        self.assertIn("AI key", self.teach_me_again(self.open(status=(200, {"key": False, "voice": {}}))))

    def test_a_long_pasted_topic_is_cut_at_a_word_and_says_so(self):
        p = self.open(); long = "why people break the little boat bone when they fall " * 4
        paste = """([box, t]) => { const d = new DataTransfer(); d.setData('text', t); const e = document.querySelector(box);
            e.focus(); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }"""
        for box, note in (("#go input", "#goerr"), ("#f [name=topic]", "#cut")):
            if box != "#go input":
                p.click("#home"); p.click("[data-t='']")
            p.evaluate(paste, [box, long]); cut = p.input_value(box)
            self.assertLessEqual(len(cut), 100)
            self.assertTrue(long.startswith(cut + " "), cut)  # it ends after a whole word
            self.assertIn("shortened", p.inner_text(note))

    def test_every_answer_is_on_screen_on_a_small_phone(self):
        p = self.open(size=(390, 700))
        for i, j in p.evaluate("Roux.lessons.flatMap((l, i) => l.steps.map((s, j) => [i, j]))"):
            p.evaluate(f"check(Roux.lessons[{i}], {j})")
            low = p.evaluate("Math.max(...[...document.querySelectorAll('[data-o]')].map(b => b.getBoundingClientRect().bottom))")
            self.assertLessEqual(low, 700, (i, j))

    def test_a_small_laptop_has_a_slim_bar_that_hides_no_last_line(self):
        for size in ((1280, 720), (1366, 650)):
            p = self.open(size=size); self.step(p, 3, 3); p.click("[data-s=UF]"); p.click("[data-s=UR]")
            self.assertLess(p.evaluate("$('.tongue').offsetHeight"), 72)
            p.evaluate("scrollTo(0, 1e6)")
            low = p.evaluate("Math.max(...[...document.querySelectorAll('.stage *')].map(e => e.getBoundingClientRect().bottom))")
            self.assertLessEqual(low, p.evaluate("$('.tongue').getBoundingClientRect().top"), size)

    def test_pickers_and_maps_are_about_your_own_cube(self):
        p = self.open()
        for lesson, step, box in ((2, 1, "#pick h3"), (3, 2, "#demo h3"), (3, 3, "#demo h3"), (3, 5, "#demo h3")):
            self.step(p, lesson, step)
            self.assertIn("On YOUR cube", p.inner_text(box))

    def test_the_corner_view_caption_names_the_hidden_colour(self):
        p = self.open()
        for i, j, view in p.evaluate("Roux.lessons.flatMap((l, i) => l.steps.flatMap((s, j) => s.cube && !s.cube.alg && !s.helper ? [[i, j, s.cube.view || 'right']] : []))"):
            self.step(p, i, j)
            seen = p.inner_text("#demo")
            self.assertIn("Green faces you.", seen)
            self.assertIn("Orange is hidden: it is round the right side." if view == "left" else "Red is hidden: it is round the left side.", seen)
            # the picture really leaves that colour out
            self.assertEqual(p.locator(f"#demo polygon[fill='{'#ff7a1a' if view == 'left' else '#e0312f'}']").count(), 0, (i, j))

    def test_draw_it_keeps_its_pictures_after_a_number(self):
        p = self.open(); self.step(p, 2, 1); p.click("[data-w=draw]"); p.click("[data-p='2']")
        both = lambda: (p.is_visible("#art svg >> nth=0"), p.is_visible("#demo .moves"))
        self.assertEqual(both(), (True, True))
        self.assertLess(p.evaluate("$('#art').getBoundingClientRect().top"), p.evaluate("$('#demo').getBoundingClientRect().top"))
        p.click("[data-w=tiny]"); p.click("[data-w=draw]")
        self.assertEqual(both(), (True, True))

    def test_the_last_step_of_each_lesson_says_it_is_practice(self):
        p = self.open()
        for title, say in p.evaluate("Roux.lessons.map(l => [l.steps.at(-1).title, l.steps.at(-1).say])"):
            self.assertTrue(title.startswith("Practice: "), title)
            self.assertTrue(say.startswith("PRACTICE TIME: everything so far"), say)

    def test_praise_starts_with_a_clear_yes(self):
        p = self.open()
        self.assertEqual([y for y in p.evaluate("YES") if "felt that" in y and not y.startswith("YES!")], [])

    def lesson_with_moves(self, p, moves):
        """A saved lesson whose first step teaches the move U (or no moves), the second step has none."""
        step = p.evaluate("(() => { const s = { ...Roux.lessons[0].steps[0] }; delete s.art; delete s.cube; return s; })()")
        lesson = {"id": "mine-cube", "title": "Read cube moves", "can": ["a", "b", "c"], "steps": [step, {**step, "title": "No moves here"}]}
        if moves:
            lesson["steps"][0]["moves"] = moves
        p.evaluate("l => { store.mine.unshift(l); teach(l, 0); }", lesson)

    def test_a_step_with_moves_shows_the_exact_cube_and_no_ai_drawing(self):
        draws = []
        p = self.open(draw=(200, {"svg": "<svg/>", "alt": "an AI drawing"}))
        p.on("request", lambda r: "/api/draw" in r.url and draws.append(r.url))
        self.lesson_with_moves(p, "U")
        self.assertEqual(p.locator("#demo svg[role=img]").count(), 1)
        p.click("[data-w=draw]")
        self.assertTrue(p.is_visible("#demo svg[role=img]"))
        self.assertEqual(p.locator("#art svg").count(), 0)
        p.click("[data-c=next]")
        self.assertTrue(p.is_disabled("[data-c=next]"))
        note = p.inner_text("#demo > p.note:last-child")
        self.assertIn("Yellow is up, green is in front and orange is on the right", note)
        self.assertIn("names a side, not a colour", note)
        p.wait_for_timeout(300)
        self.assertEqual(draws, [])  # not for this step and not for the next one
        # U turns the top row towards the left: the front's top row now shows the orange from the right side.
        fills = "a => { const d = document.createElement('div'); d.innerHTML = Cube.svg(Cube.run(Cube.solved(), a), { label: 'The cube you are building', sides: true }); return [...d.querySelectorAll('polygon')].map(q => q.getAttribute('fill')); }"
        shown = "[...$('#demo .pic').querySelectorAll('polygon')].map(q => q.getAttribute('fill'))"
        self.assertEqual(p.evaluate(shown), p.evaluate(fills, "U"))
        self.assertEqual(p.evaluate("Cube.run(Cube.solved(), 'U').filter(k => k.n.join() === '0,0,1' && k.p[1] === 1).map(k => k.c).join('')"), "OOO")
        p.click("[data-c=back]")
        self.assertEqual(p.evaluate(shown), p.evaluate(fills, ""))

    def test_a_step_without_moves_still_gets_its_drawing(self):
        draws = []
        p = self.open(draw=(200, {"svg": "<svg><rect width='9' height='9'/></svg>", "alt": "an AI drawing"}))
        p.on("request", lambda r: "/api/draw" in r.url and draws.append(r.url))
        self.lesson_with_moves(p, None)
        p.click("[data-w=draw]")
        p.wait_for_selector("#demo img.pic")
        self.assertEqual(p.get_attribute("#demo img.pic", "alt"), "an AI drawing")
        self.assertTrue(draws)


if __name__ == "__main__":
    unittest.main()
