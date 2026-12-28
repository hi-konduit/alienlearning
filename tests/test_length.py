"""How long a lesson gets, who gets which rules, and the things people want to finish (projects.py). No real AI is used."""
import copy, math, re, unittest

from test_server import ROUTE, brains, server  # first: it sets the test folders
from test_styles import everything, full
import chessrules, lesson, projects


def run(style, topic="T", level="", route=(), count=8, **more):
    script = {**full(style), "steps": [everything(style, n) for n in range(1, count + 1)]}
    with brains(script, route={**ROUTE, **dict(route)}) as said:
        parts = list(server.lesson_parts({"topic": topic, "level": level, "style": style, **more}))
    return parts, said, [d["step"] for name, d in parts if name == "step"]


STAGES = [f"stage {c}" for c in "abcdefg"]
CRANE = {"kind": "physical", "hobby": "origami", "goal": "Fold an origami crane", "level": "beginner"}
ROUX = {"kind": "strategy", "hobby": "Rubik's cube", "goal": "Build the Roux first block", "level": "beginner"}


class Length(unittest.TestCase):
    def test_as_many_steps_as_there_are_stages(self):
        for style in ("hands", "visual", "audio"):
            for parts, want in ((STAGES[:3], 3), ([], 3), (STAGES[:2], 3), (STAGES[:5], 5), (STAGES, 7), (STAGES * 3, 8)):
                with self.subTest(style, parts=len(parts)):
                    got, said, steps = run(style, route={"parts": parts})
                    self.assertEqual(len(steps), want)
                    self.assertEqual(next(d for name, d in got if name == "title")["count"], want)
                    self.assertTrue(all(f"has {want} steps" in p and "@@" not in p for p in said["lesson"]))
                    self.assertEqual("7. stage g" in said["lesson"][0], want > 5)

    def test_a_long_lesson_is_written_in_short_calls(self):
        _, said, _ = run("hands", route={"parts": STAGES})
        self.assertEqual([p.split("write ONLY ")[1].split(".")[0] for p in said["lesson"][1:]], ["steps 2, 3 and 4", "steps 5, 6 and 7"])

    def test_drills_stay_short_and_own_material_sets_its_own_pace(self):
        self.assertEqual(len(run("memorize", route={"parts": STAGES})[2]), 5)
        self.assertEqual(len(run("hands", route={"parts": STAGES}, mode="practice")[2]), 3)

    def test_quite_a_lot_is_never_a_beginner(self):
        for button, want in (("Quite a lot", "intermediate"), ("Nothing yet", "beginner"), ("", "beginner")):
            self.assertEqual(lesson.clean_route({"level": "beginner"}, "T", button)["level"], want)
        self.assertEqual(lesson.clean_route({"level": "advanced"}, "T", "Quite a lot")["level"], "advanced")
        _, said, _ = run("hands", level="Quite a lot", route={"level": "beginner"})
        self.assertIn(lesson.LEVEL_RULES["intermediate"], said["lesson"][0]); self.assertTrue(any(lesson.TOO_EASY in c for c in said["check"]))


class Projects(unittest.TestCase):
    def test_a_crane_gets_all_its_stages_and_pictures(self):
        for style in ("hands", "visual"):
            _, said, steps = run(style, "How to fold an origami crane", route=CRANE)
            self.assertEqual([s["fold"] for s in steps], [f"crane-{n}" for n in range(1, 9)])
            self.assertEqual({"tool" in s for s in steps}, {style == "hands"})
            self.assertTrue(all(projects.CRANE in p for p in said["lesson"]))
            self.assertEqual([s["check"]["q"] for s in steps], [x["check"]["q"] for x in projects.CRANE_ASKS])
            self.assertFalse(any("Plan steps" in c for c in said["check"]))  # nothing is left to plan

    def test_first_chords_come_with_their_tools_cards_and_questions(self):
        for topic, name in (("First guitar chords", "guitar"), ("Piano chords for a pop song", "piano")):
            row = next(p for p in projects.PROJECTS if p["kinds"] == ["music"] and name in p["name"].lower())
            route = {"kind": "music", "hobby": name, "goal": topic, "level": "beginner", "named": ""}
            for style in ("hands", "visual", "memorize"):
                _, said, steps = run(style, topic, route=route)
                shows = row["cards" if style == "memorize" else "show"]
                self.assertEqual([s["tool"] for s in steps], [x["tool"] for x in shows])
                self.assertEqual([s.get("check", {}).get("q") for s in steps], [x.get("check", {}).get("q") for x in shows])
                self.assertTrue(all(row["facts"] in p and '"tool": ' not in p.split("JSON shape:")[1] for p in said["lesson"]))
                self.assertFalse(any("Bbm" in p or "A7" in p for p in said["lesson"]))  # the big table would only distract
            for other, more in (("Jazz " + topic, {}), (topic, {"named": "Let It Be"}), (topic, {"level": "advanced"})):
                self.assertNotIn(row["facts"], run("hands", other, route={**route, **more})[1]["lesson"][0])

    def test_a_long_text_is_never_cut_inside_a_list(self):
        self.assertEqual(server.whole("Skip one white key each time, " * 9 + "so the chord is the white keys C, E and G", 290), "Skip one white key each time, " * 8 + "Skip one white key each time.")
        self.assertTrue(server.whole("Press this and that " * 15 + "for the white keys C, E and G", 300).endswith("C, E and G"))

    def test_the_first_chords_are_the_ones_the_page_draws(self):
        guitar, piano = [next(p for p in projects.PROJECTS if n in p["name"]) for n in ("guitar", "Piano")]
        for chord, line in zip("Em C G D".split(), guitar["facts"].split("\n")[1:]):
            fingers = [x for x in lesson.CHORDS["guitar"][chord].split(", ") if "finger" in x]
            self.assertTrue(fingers and all(x in line for x in fingers), chord)
            deck = guitar["cards"]["Em C G D".split().index(chord)]["tool"]["cards"]
            backs = {c["front"].split(" the ")[1].split(" finger")[0]: c["back"] for c in deck if " finger?" in c["front"]}
            self.assertEqual({f"{f} finger on {b.replace(', ', ' at ').lower()}" for f, b in backs.items()}, set(fingers))
        for name, notes in projects.HAND.items():
            self.assertEqual(re.sub(r"\d", "", " ".join(notes)), re.sub(r"\d", "", lesson.CHORDS["piano"][name]))  # the F lies lower here: a shorter way for the hand
        for deck in guitar["cards"] + piano["cards"]:
            self.assertTrue(4 <= len(deck["tool"]["cards"]) <= 6 and len({c["back"] for c in deck["tool"]["cards"]}) == len(deck["tool"]["cards"]))

    def test_a_cube_step_shows_the_real_cube_and_nothing_else(self):
        for style in ("hands", "visual"):
            _, said, steps = run(style, "Roux first block", route=ROUX)
            self.assertEqual([s["cube"] for s in steps], [x["cube"] for x in next(p for p in projects.PROJECTS if p["name"] == "Roux first block")["show"]])
            self.assertFalse(any("tool" in s or "moves" in s for s in steps))
            for s, x in zip(steps, projects.BLOCK_ASKS):  # the question comes from the table, with its right answer, whatever the AI wrote
                mine = x["check"]
                self.assertEqual([s["check"]["q"], s["check"]["options"][s["check"]["answer"]], s["check"]["why"]], [mine["q"], mine["options"][0], mine["why"]])
                self.assertEqual(sorted(s["check"]["nope"]), sorted(mine["nope"]))
            self.assertNotIn('"tool": ', said["lesson"][0].split("JSON shape:")[1])
            self.assertFalse(any('"check"' in p.split("JSON shape:")[1] for p in said["lesson"]))  # the page has the question, so the AI writes none
        self.assertFalse(any("cube" in s for s in run("audio", "Roux first block", route=ROUX)[2]))

    def test_who_wants_a_piece_or_knows_it_gets_the_facts_but_not_the_whole_course(self):
        for level in ("beginner", "advanced"):
            _, said, steps = run("hands", "Roux second block", route={**ROUX, "goal": "Build the Roux second block", "level": level})
            self.assertEqual([len(steps), "whole Roux method, right" in said["lesson"][0]], [3, True])

    def test_who_solves_already_gets_no_beginner_lesson(self):
        """"Quite a lot" gave the lesson of the first day: hold the cube, this is Sune."""
        for topic, name, n in (("Roux first block", "Faster Roux first block", 5), ("Roux method", "Faster Roux", 6), ("How a refrigerator works", "How a refrigerator works", 5), ("How does a fridge work?", "How a refrigerator works", 5), ("Why is a fridge cold", "How a refrigerator works", 5)):
            route = lesson.ready_route(topic, "Quite a lot", "I know the basics")
            p = lesson.project_of(route, topic); self.assertEqual((route["level"], p["name"], len(route["parts"])), ("advanced", name, n), topic)
            new = lesson.project_of(lesson.ready_route(topic, "A little bit", ""), topic)
            self.assertNotEqual(p["facts"], new["facts"])
            self.assertNotRegex(p["facts"].lower(), "sune is|little r turns|m turns only|never makes cold|that hums|say how to hold it")
        for topic, notes in (("How to fix a fridge that does not cool", ""), ("Roux second block", ""), ("Fridge magnets", "")):
            self.assertIsNone(lesson.ready_route(topic, "Quite a lot", notes), topic)
        _, said, steps = run("hands", "Roux first block", route={**ROUX, "level": "advanced"})
        self.assertEqual([len(steps), projects.BLOCK_FAST in said["lesson"][0], projects.BLOCK in said["lesson"][0]], [5, True, False])
        self.assertEqual([s["check"]["q"] for s in steps], [x["check"]["q"] for x in projects.BLOCK_FAST_ASKS])

    def test_the_numbers_of_the_fridge_lesson_are_true(self):
        bar = lambda kelvin: 10 ** (4.3281 - 1132.108 / (kelvin + 0.918))  # isobutane, the Antoine equation with the numbers of the NIST Chemistry WebBook
        self.assertAlmostEqual(bar(273.15 - 12), 1.013, delta=0.02); self.assertAlmostEqual(bar(273.15 + 40), 5.3, delta=0.05); self.assertAlmostEqual(21300 / 58.12, 365, delta=3)
        self.assertEqual([200 + 80, 200 / 80, 300 + 100, 300 / 100, 10 * 365], [280, 2.5, 400, 3, 3650]); self.assertEqual(round(3650 / 10 / 4.2), 87)
        self.assertEqual([round(278 / 20), round(278 / 30), round(255 / (298 - 255))], [14, 9, 6])

    def test_the_same_word_in_another_hobby_is_no_project(self):
        self.assertIsNone(lesson.project_of(lesson.clean_route({"kind": "physical", "hobby": "cooking", "goal": "Make a roux"}), "roux"))
        self.assertIsNone(lesson.project_of(lesson.clean_route({"kind": "strategy", "hobby": "chess", "goal": "Play the Italian"}), "chess"))

    def test_every_chess_position_is_legal_and_ends_as_it_says(self):
        for row in projects.TACTIC_ROWS:
            for _, name, fen, moves, _ in (row, projects.mirrored(row)) if " - - " in row[2] else (row,):
                with self.subTest(name):
                    game = chessrules.play(moves.split(), fen)
                    self.assertEqual([game["bad"], game["said"]], ["", moves.split()])

    def test_the_puzzle_questions_are_true(self):
        for fen, moves in (("7k/1q3ppp/8/3N4/8/8/5PPP/2R3K1 w - - 0 1", "Rc8+ Qxc8 Ne7 Qc1#"), ("5r1k/6p1/7N/8/2Q5/8/5PPP/6K1 w - - 0 1", "Qg8+ Rxg8 Nf7+ Kh7"), ("5r1k/6pp/7N/8/2Q5/8/5PPP/7K w - - 0 1", "Qg8+ Rxg8 Nf7#"), ("5r1k/p5pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1", "Qg8+ Rxg8 Nf7#"),
                           *(("5r1k/1b3ppp/2N5/2R5/4Q3/8/5PPP/6K1 w - - 0 1", f"Qxh7+ Kxh7 Rh5+ {k}") for k in ("Kg8", "Kg6")), ("4kb1r/p2n1ppp/4q3/4p3/4P3/1Q2B3/PPP2PPP/2KR4 w k - 0 1", "Qb8+ Nxb8 Rd8+ Kxd8")):
            game = chessrules.play(moves.split(), fen); self.assertEqual([game["bad"], game["said"]], ["", moves.split()])
        self.assertEqual(len(projects.TACTIC_ASKS), sum(r[0] == "strong" for r in projects.TACTIC_ROWS))

    def test_the_numbers_of_the_heat_lesson_are_true(self):
        ways = lambda atoms, packets: math.comb(packets + atoms - 1, packets)
        self.assertEqual((ways(3, 6), ways(3, 3) ** 2), (28, 100)); self.assertGreater(ways(30, 30) ** 2 / ways(30, 60), 15e9); self.assertEqual((600 / 300 - 600 / 400, 300 / 300 - 300 / 600, ways(3, 1)), (0.5, 0.5, 3))
        for p in projects.PROJECTS:
            self.assertIn(len(p.get("asks") or p["parts"]), (len(p["parts"]),), p["name"])

    def test_a_made_up_position_is_caught(self):
        facts = {"state": "project", "project": next(p for p in projects.PROJECTS if p.get("asks"))}
        tool = lambda fen: {"tool": {"type": "chess", "fen": fen, "line": []}}
        self.assertEqual(lesson.stranger(tool(projects.TACTIC_ROWS[-1][2]), facts), "")
        for step in (tool("4k3/8/8/8/8/8/8/4K2R w - - 0 1"), {"tool": {"type": "chess", "line": []}}):
            self.assertIn("not one of the checked", lesson.stranger(step, facts))
            self.assertEqual(lesson.stranger(step, {}), "")

    def test_a_forgotten_position_comes_back(self):
        facts = {"state": "project", "project": next(p for p in projects.PROJECTS if p.get("asks"))}
        step = lambda moves: lesson.set_board({"tool": {"type": "chess", "line": [{"move": m, "why": "w"} for m in moves.split()]}}, facts)["tool"].get("fen")
        for row in (projects.TACTIC_ROWS[-1], projects.TACTIC_ROWS[-4], projects.mirrored(projects.TACTIC_ROWS[-4])):
            self.assertEqual(step(row[3]), row[2])
        self.assertIsNone(step("e4 e5"))

    def test_tactics_get_one_step_for_each_motif(self):
        for level, topic, total in (("beginner", "Chess tactics", 6), ("advanced", "Chess tactics", 4), ("advanced", "chess fork", 3)):
            r = {**lesson.clean_route({"kind": "strategy", "hobby": "chess", "goal": topic, "level": level}, topic), "style": "hands"}
            self.assertEqual(lesson.settle(r, lesson.project_of(r, topic), topic)["total"], total, topic)

    def test_piano_chords_are_spelled_right(self):
        chords = lesson.CHORDS["piano"]
        for chord, notes in {"C": "C4 E4 G4", "Am": "A3 C4 E4", "G7": "G3 B3 D4 F4", "Bb": "Bb3 D4 F4", "F": "F4 A4 C5", "F#m": "F#4 A4 C#5", "Ebmaj7": "Eb4 G4 Bb4 D5", "Bm7": "B3 D4 F#4 A4"}.items():
            self.assertEqual(chords[chord], notes)

    def test_guitar_chords_say_fingers_and_frets_in_words(self):
        g = lesson.CHORDS["guitar"]
        self.assertEqual(g["D"], "index finger on string 3 at fret 2, middle finger on string 1 at fret 2, ring finger on string 2 at fret 3, string 4 open, strings 6 and 5 not played")
        self.assertEqual(g["F"], "index finger on strings 6 and 2 and 1 at fret 1, middle finger on string 3 at fret 2, ring finger on string 5 at fret 3, little finger on string 4 at fret 3")

    def test_a_beginner_gets_the_common_chords_only(self):
        for hobby in ("piano", "guitar"):
            few, many = (lesson.facts_part({"kind": "music", "hobby": hobby, "goal": "play chords", "named": "", "level": level}, {}) for level in ("beginner", "intermediate"))
            self.assertIn("\nAm: ", few); self.assertNotIn("maj7", few); self.assertIn("maj7", many)


if __name__ == "__main__":
    unittest.main()
