"""The rules of chess, just enough to play a line of moves and say what is really on the board. No packages needed.

play(["e4", "e5"]) gives {"bad": "" or what is not legal, "fens": the position before the first move and after each one, "said": the moves as they should be written}."""
import re

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
WAYS = {"n": [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)], "b": [(1, 1), (1, -1), (-1, 1), (-1, -1)], "r": [(1, 0), (-1, 0), (0, 1), (0, -1)]}
WAYS["q"] = WAYS["k"] = WAYS["b"] + WAYS["r"]
FILES = "abcdefgh"


def name(sq):
    return FILES[sq[0]] + str(sq[1] + 1)


class Board:
    def __init__(self, fen=START):
        rows, turn, castle, ep = (fen.split() + ["w", "-", "-"])[:4] if len(fen.split()) < 4 else fen.split()[:4]
        self.at, self.white, self.castle = {}, turn == "w", castle
        self.ep = (FILES.index(ep[0]), int(ep[1]) - 1) if re.fullmatch("[a-h][36]", ep) else None
        rows = rows.split("/")
        if len(rows) != 8 or turn not in "wb":
            raise ValueError("the FEN is not a position")
        for r, row in enumerate(rows):
            f = 0
            for c in row:
                if c in "12345678":
                    f += int(c)
                elif c in "pnbrqkPNBRQK":
                    self.at[(f, 7 - r)] = c; f += 1
                else:
                    raise ValueError("the FEN is not a position")
            if f != 8:
                raise ValueError("a row of the FEN does not have 8 squares")
        if sorted(c for c in self.at.values() if c in "kK") != ["K", "k"]:
            raise ValueError("there must be one white and one black king")
        if any(c in "pP" and sq[1] in (0, 7) for sq, c in self.at.items()):
            raise ValueError("a pawn can not stand on the first or the last row")
        if self.checked(not self.white):
            raise ValueError("the side that is not to move is in check")

    def fen(self):
        rows = []
        for r in range(7, -1, -1):
            rows.append(re.sub("1+", lambda m: str(len(m[0])), "".join(self.at.get((f, r), "1") for f in range(8))))
        return f"{'/'.join(rows)} {'w' if self.white else 'b'} {self.castle or '-'} {name(self.ep) if self.ep else '-'} 0 1"

    def hit(self, sq, by_white):
        """Is this square attacked by that side?"""
        for kind, ways in WAYS.items():
            for dx, dy in ways:
                x, y = sq[0] + dx, sq[1] + dy
                while 0 <= x < 8 and 0 <= y < 8:
                    c = self.at.get((x, y))
                    if c:
                        if c.isupper() == by_white and c.lower() == kind:
                            return True
                        break
                    if kind in "nk":
                        break
                    x, y = x + dx, y + dy
        d = -1 if by_white else 1
        return any(self.at.get((sq[0] + dx, sq[1] + d)) == ("P" if by_white else "p") for dx in (-1, 1))

    def checked(self, white):
        king = next(sq for sq, c in self.at.items() if c == ("K" if white else "k"))
        return self.hit(king, not white)

    def after(self, a, b, promo=None):
        new = object.__new__(Board)
        new.at, new.white, c = dict(self.at), not self.white, self.at[a]
        del new.at[a]
        if c in "pP" and b == self.ep:
            del new.at[(b[0], a[1])]
        if c in "kK" and abs(a[0] - b[0]) == 2:
            rook = new.at.pop((7 if b[0] == 6 else 0, a[1])); new.at[(5 if b[0] == 6 else 3, a[1])] = rook
        new.at[b] = (promo.upper() if self.white else promo) if promo else c
        lost = {(4, 0): "KQ", (4, 7): "kq", (0, 0): "Q", (7, 0): "K", (0, 7): "q", (7, 7): "k"}
        new.castle = "".join(x for x in self.castle if x not in lost.get(a, "") + lost.get(b, "") + "-")
        new.ep = (a[0], (a[1] + b[1]) // 2) if c in "pP" and abs(a[1] - b[1]) == 2 else None
        return new

    def moves(self):
        """All legal moves: (from, to, promotion, the board after it)."""
        out = []
        for a, c in list(self.at.items()):
            if c.isupper() != self.white:
                continue
            to, kind = [], c.lower()
            if kind == "p":
                d = 1 if self.white else -1
                one, two = (a[0], a[1] + d), (a[0], a[1] + 2 * d)
                if one not in self.at:
                    to.append(one)
                    if a[1] == (1 if self.white else 6) and two not in self.at:
                        to.append(two)
                to += [b for dx in (-1, 1) if 0 <= (b := (a[0] + dx, a[1] + d))[0] < 8 and (b == self.ep or (b in self.at and self.at[b].isupper() != self.white))]
            else:
                for dx, dy in WAYS[kind]:
                    b = (a[0] + dx, a[1] + dy)
                    while 0 <= b[0] < 8 and 0 <= b[1] < 8:
                        if b not in self.at or self.at[b].isupper() != self.white:
                            to.append(b)
                        if b in self.at or kind in "nk":
                            break
                        b = (b[0] + dx, b[1] + dy)
                y = a[1]
                if kind == "k" and a == (4, 0 if self.white else 7) and not self.checked(self.white):
                    for right, free, over, end in (("K", (5, 6), 5, 6), ("Q", (1, 2, 3), 3, 2)):
                        if (right if self.white else right.lower()) in self.castle and not any((f, y) in self.at for f in free) and not self.hit((over, y), not self.white):
                            to.append((end, y))
            for b in to:
                for promo in ("q", "r", "b", "n") if kind == "p" and b[1] in (0, 7) else (None,):
                    new = self.after(a, b, promo)
                    if not new.checked(self.white):
                        out.append((a, b, promo, new))
        return out

    def named(self):
        """{the move in short notation, without + or #: the board after it}"""
        legal, out = self.moves(), {}
        for a, b, promo, new in legal:
            c = self.at[a]
            takes = "x" if b in self.at or (c in "pP" and b == self.ep) else ""
            if c in "kK" and abs(a[0] - b[0]) == 2:
                san = "O-O" if b[0] == 6 else "O-O-O"
            elif c in "pP":
                san = (FILES[a[0]] + "x" if takes else "") + name(b) + ("=" + promo.upper() if promo else "")
            else:
                same = [m[0] for m in legal if m[1] == b and m[0] != a and self.at[m[0]] == c]
                own = "" if not same else FILES[a[0]] if all(s[0] != a[0] for s in same) else str(a[1] + 1) if all(s[1] != a[1] for s in same) else name(a)
                san = c.upper() + own + takes + name(b)
            out[san] = new
        return out


def play(moves, fen=None):
    out = {"bad": "", "fens": [], "said": []}
    try:
        board = Board(fen or START)
    except (ValueError, IndexError) as e:
        return {**out, "bad": f"the position can not be on a board: {e}"}
    out["fens"].append(board.fen())
    for i, move in enumerate(moves):
        want = re.sub(r"^\d+\.+\s*|[+#!?]+$|\s", "", str(move)).replace("0-0-0", "O-O-O").replace("0-0", "O-O")
        legal = board.named()
        new = legal.get(want) or next((b for san, b in legal.items() if san.replace("x", "") == want.replace("x", "")), None)
        if not new:
            out["bad"] = f"move {i + 1} (counted from the start position), {str(move)[:12]}, is not legal there ({'White' if board.white else 'Black'} to move, position {board.fen()}; legal: {' '.join(sorted(legal))})"
            return out
        san = next(k for k, b in legal.items() if b is new)
        board = new
        out["said"].append(san + (("+" if board.moves() else "#") if board.checked(board.white) else ""))
        out["fens"].append(board.fen())
    return out


def pieces(fen):
    """The position in words."""
    at = Board(fen).at
    side = lambda white: " ".join(sorted((c.upper() if c.lower() != "p" else "") + name(sq) for sq, c in at.items() if c.isupper() == white))
    return f"White: {side(True)}. Black: {side(False)}."
