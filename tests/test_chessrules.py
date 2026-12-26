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
            for fen, moves in ((e["fen"], e["moves"]), (e["fen2"], e["moves2"])):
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

    def test_the_chord_table_was_read_from_the_page(self):
        self.assertEqual(lesson.SHAPES["guitar"]["C"], "x32010 032010")
        self.assertGreater(min(map(len, lesson.SHAPES.values())), 15)


if __name__ == "__main__":
    unittest.main()
