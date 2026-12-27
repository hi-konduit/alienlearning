"""How long a lesson gets, who gets which rules, and the things people want to finish (projects.py). No real AI is used."""
import copy, unittest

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

    def test_a_cube_step_shows_the_real_cube_and_nothing_else(self):
        for style in ("hands", "visual"):
            _, said, steps = run(style, "Roux first block", route=ROUX)
            self.assertEqual([s["cube"] for s in steps], [x["cube"] for x in projects.PROJECTS[1]["show"]])
            self.assertFalse(any("tool" in s or "moves" in s for s in steps))
            for s, x in zip(steps, projects.BLOCK_ASKS):  # the question comes from the table, with its right answer, whatever the AI wrote
                mine = x["check"]
                self.assertEqual([s["check"]["q"], s["check"]["options"][s["check"]["answer"]], s["check"]["why"]], [mine["q"], mine["options"][0], mine["why"]])
                self.assertEqual(sorted(s["check"]["nope"]), sorted(mine["nope"]))
            self.assertNotIn('"tool": ', said["lesson"][0].split("JSON shape:")[1])
            self.assertFalse(any('"check"' in p.split("JSON shape:")[1] for p in said["lesson"]))  # the page has the question, so the AI writes none
        self.assertFalse(any("cube" in s for s in run("audio", "Roux first block", route=ROUX)[2]))

    def test_who_wants_a_piece_or_knows_it_gets_the_facts_but_not_the_whole_course(self):
        for topic, more in (("Roux second block", {"goal": "Build the Roux second block"}), ("Roux first block", {"level": "advanced"})):
            _, said, steps = run("hands", topic, route={**ROUX, **more})
            self.assertEqual([len(steps), "The first block of the Roux" in said["lesson"][0] or "whole Roux method" in said["lesson"][0]], [3, True])

    def test_the_same_word_in_another_hobby_is_no_project(self):
        self.assertIsNone(lesson.project_of(lesson.clean_route({"kind": "physical", "hobby": "cooking", "goal": "Make a roux"}), "roux"))
        self.assertIsNone(lesson.project_of(lesson.clean_route({"kind": "strategy", "hobby": "chess", "goal": "Play the Italian"}), "chess"))

    def test_every_chess_position_is_legal_and_ends_as_it_says(self):
        for row in projects.TACTIC_ROWS:
            for _, name, fen, moves, _ in (row, projects.mirrored(row)) if " - - " in row[2] else (row,):
                with self.subTest(name):
                    game = chessrules.play(moves.split(), fen)
                    self.assertEqual([game["bad"], game["said"]], ["", moves.split()])

    def test_a_made_up_position_is_caught(self):
        facts = {"state": "project", "project": projects.PROJECTS[-1]}
        tool = lambda fen: {"tool": {"type": "chess", "fen": fen, "line": []}}
        self.assertEqual(lesson.stranger(tool(projects.TACTIC_ROWS[-1][2]), facts), "")
        for step in (tool("4k3/8/8/8/8/8/8/4K2R w - - 0 1"), {"tool": {"type": "chess", "line": []}}):
            self.assertIn("not one of the checked", lesson.stranger(step, facts))
            self.assertEqual(lesson.stranger(step, {}), "")

    def test_a_forgotten_position_comes_back(self):
        facts = {"state": "project", "project": projects.PROJECTS[-1]}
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
