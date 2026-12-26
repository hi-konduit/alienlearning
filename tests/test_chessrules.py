"""The small chess rules in chessrules.py, and the checked facts in lesson.py that lean on them."""
import sys, unittest
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
import test_server  # sets the test folders before the server is imported
from test_server import server
import chessrules, lesson

KNOWN = {  # positions with a known number of ways to play on, from chessprogramming.org/Perft_Results
    chessrules.START: (3, 8902),
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1": (2, 2039),
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1": (3, 2812),
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8": (2, 1486),
}


def count(board, deep):
    moves = board.moves()
    return len(moves) if deep == 1 else sum(count(m[3], deep - 1) for m in moves)


class ChessRules(unittest.TestCase):
    def test_every_legal_move_is_found_and_no_other(self):
        for fen, (deep, want) in KNOWN.items():
            with self.subTest(fen):
                self.assertEqual(count(chessrules.Board(fen), deep), want)

    def test_a_wrong_move_is_named(self):
        bad = chessrules.play(["e4", "e5", "Ke3"])["bad"]
        self.assertIn("move 3", bad); self.assertIn("Ke2", bad)
        self.assertEqual(chessrules.play(["f3", "e5", "g4", "Qh4"])["said"][-1], "Qh4#")
        self.assertIn("can not be on a board", chessrules.play([], "nonsense")["bad"])

    def test_the_named_endgames_are_legal_both_ways_round(self):
        for e in lesson.ENDGAMES:
            for fen, moves in ((e["fen"], e["moves"]), (e["fen2"], e["moves2"]), (e["fen"], e["other"]), (e["fen2"], e["other2"])):
                with self.subTest(e["name"], fen=fen):
                    game = chessrules.play(moves, fen)
                    self.assertEqual((game["bad"], game["said"]), ("", moves))

    def test_what_follows_an_opening_is_legal(self):
        for o in server.OPENINGS:
            for m in o["more"]:
                with self.subTest(o["name"], line=m["line"]):
                    game = chessrules.play([*o["moves"], *m["line"]])
                    self.assertEqual((game["bad"], game["said"][len(o["moves"]):]), ("", m["line"]))
        gambit = next(o for o in server.OPENINGS if o["name"] == "Alien Gambit")
        words = lesson.named_part({"kind": "strategy", "named": "Alien Gambit"}, {"state": "opening", "opening": gambit})
        self.assertIn("- 7...Bg4 8.Ne5+", words); self.assertNotIn("@@", words)

    def test_false_words_about_a_board_are_caught(self):
        step = lambda **more: {"tool": {"type": "chess", "before": ["e4", "e5"], "line": [{"move": "Nf3"}, {"move": "Nc6"}, {"move": "Bc4"}]}, **more}
        self.assertEqual(lesson.board(step(say="Bc4 looks at f7, Bxf7+ comes later"))[0], "")
        self.assertIn("no check", lesson.board(step(say="Play Bc4+ now"))[0])
        self.assertIn("Nh5", lesson.board(step(check={"options": ["Nc3", "Nh5"]}))[0])
        self.assertEqual(lesson.board(step(check={"options": ["f7", "h2", "3.Bc4"]}))[0], "")

    def test_a_waiting_move_is_not_called_a_check_and_no_line_comes_twice(self):
        e = lesson.ENDGAMES[0]
        step = lambda why, n=4: {"tool": {"type": "chess", "fen": e["fen"], "line": [{"move": m, "why": why if m == "Ra1" else "x"} for m in e["moves"][:n]]}}
        for why in ("Black checks from behind", "another check", "A check from the side"):
            self.assertIn("beside Ra1", lesson.board(step(why))[0], why)
        for why in ("waits, to check from behind later", "checks if the king can run", "gets ready for the checks"):
            self.assertEqual(lesson.board(step(why))[0], "", why)
        self.assertIn("as step 2", lesson.repeated(step("x"), [step("x", 3), step("y")]))
        self.assertEqual(lesson.repeated(step("x"), [step("x", 3), {"title": "no tool"}]), "")

    def test_the_board_says_where_a_check_comes_from_and_if_it_is_mate(self):
        said = lambda fen, *moves: lesson.board({"tool": {"type": "chess", "fen": fen, "line": [{"move": m, "why": "x"} for m in moves]}})[1]
        words = said("1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", "Rd1+", "Ke7")
        self.assertIn("The checks: Rd1+ along the d-file. No move of this line is mate.", words)
        self.assertIn("Rh8# along row 8, from the side. All moves", said("4k3/8/4K3/8/8/8/8/7R w - - 0 1", "Rh8#"))

    def test_the_same_code_twice_is_no_new_step(self):
        step = lambda *calls: {"tool": {"type": "code", "tests": [{"call": c, "want": "1"} for c in calls]}}
        self.assertIn("as step 1", lesson.repeated(step("a(1)", "a(2)"), [step("a(2)", "a(1)")]))
        self.assertEqual(lesson.repeated(step("a(1)", "a(3)"), [step("a(2)", "a(1)")]), "")

    def test_a_cutting_rule_that_can_not_be_kept_is_caught(self):
        step = lambda task, n, total: {"do": "Cut it.", "tool": {"type": "timeline", "task": task, "total": total, "shots": [{"name": "a", "secs": 5}] * n}}
        for task, n, total, bad in (("Trim every shot to 2 seconds or less.", 4, 20, True), ("Hook first, no shot longer than 2.5 seconds.", 8, 30, True), ("No shot longer than 2.5 seconds.", 8, 20, False), ("The first shot runs about 1.5 seconds.", 4, 12, False), ("Make it 12 seconds long.", 4, 60, False)):
            self.assertEqual("can not be done" in lesson.problem(step(task, n, total), "creative"), bad, task)

    def test_the_chord_table_was_read_from_the_page(self):
        self.assertEqual(lesson.SHAPES["guitar"]["C"], "x32010 032010")
        self.assertGreater(min(map(len, lesson.SHAPES.values())), 15)


if __name__ == "__main__":
    unittest.main()
