"""Alien's drawings: the AI writes an SVG, this file cleans it, finds broken parts and turns it into a picture to look at."""
import math, re, subprocess, weakref, zipfile
from functools import lru_cache
from pathlib import Path
import xml.etree.ElementTree as ET

W, H = 800, 560
NS = "{http://www.w3.org/2000/svg}"
TAGS = set("svg g path rect circle ellipse line polyline polygon text tspan defs marker linearGradient radialGradient stop label".split())
SHAPES = set("path rect circle ellipse line polyline polygon".split())
ATTRS = set("""id d x y x1 y1 x2 y2 cx cy r rx ry dx dy width height points transform fill stroke stroke-width stroke-linecap stroke-linejoin
stroke-dasharray opacity fill-opacity stroke-opacity fill-rule font-size font-weight font-style text-anchor dominant-baseline marker-start marker-mid marker-end
markerWidth markerHeight markerUnits refX refY orient viewBox offset stop-color stop-opacity gradientUnits gradientTransform fx fy""".split())
PAPER = "#fff7e8"
MIN_TEXT = 20
STICKERS = Path(__file__).resolve().parent / "stickers.zip"  # Twemoji 17 graphics, CC BY 4.0: github.com/jdecked/twemoji


# Our own stickers, for common things no emoji shows. Same 36 by 36 grid.
OURS = {
    "trombone-side": """<path fill='none' stroke='#0a2100' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round' d='M4 20 H32 A2.500 2.500 0 0 1 32 25 H8 C3.500 25 3.500 13 8 13 H16'/>
      <path fill='none' stroke='#ffc21a' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' d='M4 20 H32 A2.500 2.500 0 0 1 32 25 H8 C3.500 25 3.500 13 8 13 H16'/>
      <path fill='#ffc21a' stroke='#0a2100' stroke-width='.7' stroke-linejoin='round' d='M15 12.200 C20 12 23 10.500 26 7 V19 C23 15.500 20 14 15 13.800Z'/><ellipse cx='26' cy='13' rx='1.600' ry='6' fill='#ff7a1a' stroke='#0a2100' stroke-width='.7'/>
      <path fill='#ccd6dd' stroke='#0a2100' stroke-width='.6' stroke-linejoin='round' d='M.6 17.600 C2.200 18.600 2.600 19.200 4.600 19.200 V20.800 C2.600 20.800 2.200 21.400 .6 22.400Z'/><path stroke='#0a2100' stroke-width='.9' d='M12 20 V25 M17 20 V25'/>""",
    "closed-lips": """<path fill='#ff6b9d' stroke='#0a2100' stroke-width='.9' stroke-linejoin='round' d='M2 18 C7 13 11 9.500 14.500 10 C16 10.200 17 11 18 12 C19 11 20 10.200 21.500 10 C25 9.500 29 13 34 18 C29 24.500 24 27 18 27 C12 27 7 24.500 2 18Z'/>
      <path fill='none' stroke='#0a2100' stroke-width='1.100' stroke-linecap='round' d='M2.500 18 C9 17.500 13 18.800 18 18.300 C23 18.800 27 17.500 33.500 18'/><path fill='none' stroke='#ffb1c5' stroke-width='1.200' stroke-linecap='round' d='M13 23.500 C16 24.600 20 24.600 23 23.500'/>""",
    "face": """<path fill='#7a4a21' stroke='#0a2100' stroke-width='.7' d='M5 16 C4 5 11 .8 18 .8 C25 .8 32 5 31 16Z'/><ellipse cx='5.600' cy='18.500' rx='2' ry='3' fill='#f7bf8d' stroke='#0a2100' stroke-width='.7'/><ellipse cx='30.400' cy='18.500' rx='2' ry='3' fill='#f7bf8d' stroke='#0a2100' stroke-width='.7'/>
      <path fill='#ffd2a6' stroke='#0a2100' stroke-width='.7' d='M6 14 C6 8 11 7 18 7 C25 7 30 8 30 14 C30 26 25 35 18 35 C11 35 6 26 6 14Z'/><circle cx='12.500' cy='16' r='1.500' fill='#0a2100'/><circle cx='23.500' cy='16' r='1.500' fill='#0a2100'/>
      <path fill='none' stroke='#0a2100' stroke-width='.8' stroke-linecap='round' d='M10 12.500 C11.500 11.500 13.500 11.500 15 12.500 M21 12.500 C22.500 11.500 24.500 11.500 26 12.500 M18 17 C17.600 19 16.500 20.500 16.800 21.200 C17.200 21.900 18.800 21.900 19.200 21.200'/>
      <path fill='#ff6b9d' stroke='#0a2100' stroke-width='.6' d='M13 27 C15 25.300 17 25 18 25.700 C19 25 21 25.300 23 27 C21 29.300 15 29.300 13 27Z'/><path fill='none' stroke='#0a2100' stroke-width='.6' d='M13 27 C16 27.300 20 27.300 23 27'/>""",
}


# Which end is which. Nobody can tell from the emoji name, and an arrow into the wrong end teaches something false.
# PARTS: name: (x, y, out_x, out_y). x and y are parts of the sticker size (0 to 1) from its top left corner,
# and out_x, out_y is the unit direction that points OUT of the sticker there (a mouthpiece: toward the player;
# a bell: where the sound goes). flip mirrors places and directions. Checked by a dot on each part.
PARTS = {
    "trombone-side": {"mouthpiece": (.03, .557, -1, 0), "bell": (.755, .36, 1, 0), "slide": (.958, .625, 1, 0)},
    "🪊": {"bell": (.16, .50, -.86, .5), "mouthpiece": (.64, .35, .72, -.69)},
    "🎺": {"mouthpiece": (.10, .90, -.6, .8), "bell": (.85, .16, .7, -.7)},
    "🎷": {"bell": (.06, .62, -1, 0), "mouthpiece": (.94, .24, .7, -.7)},
    "🔭": {"sky": (.10, .26, -.58, -.81), "eye": (.99, .56, 1, 0)},
    "🔬": {"eye": (.85, .10, .6, -.8), "sample": (.13, .50, -.9, -.4)},
    "🔦": {"light": (.20, .25, -.7, -.7), "handle": (.86, .80, .7, .7)},
    "face": {"mouth": (.50, .75, 0, .62), "left-cheek": (.25, .53, -.8, 0), "right-cheek": (.75, .53, .8, 0)},
    "closed-lips": {"left": (.05, .50, -1, 0), "right": (.95, .50, 1, 0), "center": (.50, .50, 0, 1)},
    "👄": {"left": (.03, .50, -1, 0), "right": (.97, .50, 1, 0), "center": (.50, .50, 0, 1)},
}
# One plain sentence per sticker for the artist and the checker.
ENDS = {
    "trombone-side": "a trombone seen from the side, the player is on the left. Lips go on the grey mouthpiece at the far left, the bell where the sound comes OUT is the wide cone facing right, and the long slide goes to the far right",
    "🪊": "the wide gold cone is the bell, where the sound comes OUT. Lips go on the small grey mouthpiece in the middle of the horn, and the player is at the wide end",
    "🎺": "the wide cone is the bell, where the sound comes OUT. Lips go on the grey mouthpiece at the other end",
    "🎷": "the wide open end is the bell, where the sound comes OUT. Lips go on the small grey mouthpiece at the upper end",
    "🔭": "the wide black end points at the sky. The eye looks in at the narrow dark red end",
    "🔬": "the eye looks in at the round grey top. The sample lies below the dark tip",
    "🔦": "the light comes out at the wide lit end. The handle is at the other end",
    "face": "a front face. Lips go on the closed mouth in the middle, with a cheek on each side (as seen on the page)",
    "closed-lips": "a mouth that is shut, lips pointing forward: touch a mouthpiece with it, or label its two ends and middle",
    "👄": "an open mouth, lips pointing forward: touch a mouthpiece with it, or label its two ends and middle",
}
# The real edge of each of our own stickers on the 36 grid, for stickers that do not fill their box.
CONTENT = {"trombone-side": (0.3, 6.6, 35.8, 26.3), "closed-lips": (1.5, 9.5, 34.5, 27.5), "face": (3.2, 0.4, 32.8, 35.4)}
SIDES = ("left", "right", "top", "bottom", "center")
NOTES = weakref.WeakKeyDictionary()  # problems clean() met that need no guess: root -> [words]
TEXT_W = .58  # how wide one letter is at font-size 1, in bold


def facts(svg=None):
    """What the artist and the checker must know about these stickers. svg: only the ones used in it."""
    out = [f"{e} ({', '.join(PARTS[e])}): {ENDS[e]}." for e in ENDS if svg is None or re.search(rf"<sticker[^>]*{e}", svg)]
    return "\n- ".join(["", "Which end is which on these stickers (flip mirrors left and right):", *out])[1:] if out else ""


@lru_cache(300)
def sticker(char):
    """The ready-made picture for one emoji, as an SVG element. None when there is no such picture."""
    if char.strip() in OURS:
        return f"<svg>{OURS[char.strip()]}</svg>"
    codes = [f"{ord(c):x}" for c in char.strip()]
    with zipfile.ZipFile(STICKERS) as z:
        for name in ("-".join(codes), "-".join(c for c in codes if c != "fe0f")):
            try:
                return z.read(name + ".svg").decode()
            except KeyError:
                pass
    return None


def num(v, d=0.0):
    m = re.match(r"\s*(-?\d*\.?\d+(?:e-?\d+)?)", str(v or ""))
    return float(m[1]) if m else d


def _arc(x1, y1, rx, ry, turn, large, sweep, x2, y2, steps=16):
    """Points along an SVG arc, by the formula of the SVG standard. Its two ends are not included."""
    rx, ry, a = abs(rx), abs(ry), math.radians(turn)
    if not rx or not ry or (x1, y1) == (x2, y2):
        return []
    co, si, hx, hy = math.cos(a), math.sin(a), (x1 - x2) / 2, (y1 - y2) / 2
    u, v = co * hx + si * hy, co * hy - si * hx
    big = max(1, math.sqrt((u / rx) ** 2 + (v / ry) ** 2))
    rx, ry = rx * big, ry * big
    k = math.sqrt(max(0, 1 / ((u / rx) ** 2 + (v / ry) ** 2) - 1)) * (1 if bool(large) != bool(sweep) else -1)
    mx, my = k * rx * v / ry, -k * ry * u / rx
    t1, t2 = math.atan2((v - my) / ry, (u - mx) / rx), math.atan2((-v - my) / ry, (-u - mx) / rx)
    way = (t2 - t1) % (2 * math.pi) if sweep else -((t1 - t2) % (2 * math.pi))
    cx, cy = co * mx - si * my + (x1 + x2) / 2, si * mx + co * my + (y1 + y2) / 2
    out = []
    for i in range(1, steps):
        t = t1 + way * i / steps
        out.append((cx + co * rx * math.cos(t) - si * ry * math.sin(t), cy + si * rx * math.cos(t) + co * ry * math.sin(t)))
    return out


def _flatten(d, steps=8):
    """Points along a path: line ends, and a few points on each curve, so its real edge can be found."""
    tok = re.findall(r"[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?", d)
    pts, x, y, sx, sy, lx, ly, cmd, i = [], 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, "", 0
    size = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7}
    while i < len(tok):
        if tok[i].isalpha():
            cmd = tok[i]; i += 1
            if cmd in "Zz":
                pts += [(x + (sx - x) * k / steps, y + (sy - y) * k / steps) for k in range(1, steps)]
                x, y = sx, sy
                pts.append((x, y))
            continue
        n = size[cmd.upper()]
        v = tok[i:i + n]
        if len(v) < n or any(t.isalpha() for t in v):
            break
        i += n
        rel, u = cmd.islower(), cmd.upper()
        ox, oy = (x, y) if rel else (0, 0)
        ax, ay = x, y
        if u == "H":
            x = float(v[0]) + ox
        elif u == "V":
            y = float(v[0]) + oy
        elif u == "A":
            nx, ny = float(v[5]) + ox, float(v[6]) + oy
            pts += _arc(x, y, *(float(q) for q in v[:5]), nx, ny)
            x, y = nx, ny
        elif u == "C":
            x1, y1, x2, y2, x3, y3 = float(v[0]) + ox, float(v[1]) + oy, float(v[2]) + ox, float(v[3]) + oy, float(v[4]) + ox, float(v[5]) + oy
            for k in range(1, steps + 1):
                t = k / steps
                pts.append(((1 - t) ** 3 * x + 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3 * x3, (1 - t) ** 3 * y + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3 * y3))
            lx, ly, x, y = x2, y2, x3, y3
            continue
        elif u == "Q":
            x1, y1, x2, y2 = float(v[0]) + ox, float(v[1]) + oy, float(v[2]) + ox, float(v[3]) + oy
            for k in range(1, steps + 1):
                t = k / steps
                pts.append(((1 - t) ** 2 * x + 2 * (1 - t) * t * x1 + t * t * x2, (1 - t) ** 2 * y + 2 * (1 - t) * t * y1 + t * t * y2))
            lx, ly, x, y = x1, y1, x2, y2
            continue
        elif u in ("S", "T"):
            x1 = 2 * x - lx if u == "S" else x
            y1 = 2 * y - ly if u == "S" else y
            if u == "S":
                x2, y2, nx, ny = float(v[0]) + ox, float(v[1]) + oy, float(v[2]) + ox, float(v[3]) + oy
                for k in range(1, steps + 1):
                    t = k / steps
                    pts.append(((1 - t) ** 3 * x + 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3 * nx, (1 - t) ** 3 * y + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3 * ny))
                lx, ly, x, y = x2, y2, nx, ny
            else:
                nx, ny = float(v[0]) + ox, float(v[1]) + oy
                for k in range(1, steps + 1):
                    t = k / steps
                    pts.append(((1 - t) ** 2 * x + 2 * (1 - t) * t * x1 + t * t * nx, (1 - t) ** 2 * y + 2 * (1 - t) * t * y1 + t * t * ny))
                lx, ly, x, y = x1, y1, nx, ny
            continue
        else:
            x, y = float(v[-2]) + ox, float(v[-1]) + oy
        if u == "M":
            sx, sy = x, y
            cmd = "l" if rel else "L"
        elif u != "A":  # points along a straight line too
            pts += [(ax + (x - ax) * k / steps, ay + (y - ay) * k / steps) for k in range(1, steps)]
        pts.append((x, y))
    return pts


@lru_cache(600)
def ink_points(char):
    """A cloud of points on the real drawn edge of a sticker, in its 36 grid. Empty when the sticker is unknown."""
    char = char.strip()
    art = sticker(char)
    if not art:
        return ()
    out = []

    def walk(e, a, b, c, d, f, g):
        t = e.get("transform", "")
        m = re.fullmatch(r"\s*translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)\s*", t)
        n = re.fullmatch(r"\s*rotate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)\s*", t)
        if m:
            f, g = f + a * float(m[1]) + c * float(m[2]), g + b * float(m[1]) + d * float(m[2])
        elif n:
            co, si, px, py = math.cos(math.radians(float(n[1]))), math.sin(math.radians(float(n[1]))), float(n[2]), float(n[3])
            a, b, c, d, f, g = a * co + c * si, b * co + d * si, c * co - a * si, d * co - b * si, f + a * px + c * py, g + b * px + d * py
        elif t.strip():
            return
        tag = e.tag.removeprefix(NS)
        if tag == "path":
            pts = _flatten(e.get("d", ""))
        elif tag in ("circle", "ellipse"):
            rx, ry = (num(e.get("r")),) * 2 if tag == "circle" else (num(e.get("rx")), num(e.get("ry")))
            pts = [(num(e.get("cx")) + rx * math.cos(k * math.pi / 8), num(e.get("cy")) + ry * math.sin(k * math.pi / 8)) for k in range(16)]
        elif tag == "rect":
            x0, y0 = num(e.get("x")), num(e.get("y"))
            pts = [(x0, y0), (x0 + num(e.get("width")), y0), (x0 + num(e.get("width")), y0 + num(e.get("height"))), (x0, y0 + num(e.get("height")))]
        elif tag in ("polygon", "polyline"):
            p = [float(q) for q in re.findall(r"-?\d*\.?\d+(?:e-?\d+)?", e.get("points", ""))]
            pts = list(zip(p[::2], p[1::2]))
        elif tag == "line":
            pts = [(num(e.get("x1")), num(e.get("y1"))), (num(e.get("x2")), num(e.get("y2")))]
        else:
            pts = []
        out.extend((a * px + c * py + f, b * px + d * py + g) for px, py in pts)
        for kid in e:
            if isinstance(kid.tag, str):
                walk(kid, a, b, c, d, f, g)

    walk(ET.fromstring(art), 1, 0, 0, 1, 0, 0)
    return tuple(out)


@lru_cache(600)
def real_edge(char):
    """The real edge of a ready-made picture on the 36 grid: (left, top, right, bottom)."""
    char = char.strip()
    if char in CONTENT:
        return CONTENT[char]
    pts = ink_points(char)
    if not pts:
        return (0, 0, 36, 36)
    return tuple(min(max(v, 0.0), 36.0) for v in (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)))


def moved(e):
    """How far a plain translate moves this part, or None when it is turned or scaled."""
    t = e.get("transform", "")
    m = re.fullmatch(r"\s*translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)\s*", t)
    return (float(m[1]), float(m[2] or 0)) if m else None if t.strip() else (0, 0)


def shape_points(e):
    """Points close together along the edge of a shape, or of all shapes in a group. Empty for text or a turned shape."""
    by, tag, pts = moved(e), e.tag.removeprefix(NS) if isinstance(e.tag, str) else "", []
    if by is None:
        return []
    if tag == "g":
        return [(x + by[0], y + by[1]) for c in e for x, y in shape_points(c)]
    if tag == "line":
        pts = [(num(e.get("x1")), num(e.get("y1"))), (num(e.get("x2")), num(e.get("y2")))]
    elif tag == "rect":
        x, y, w, h = (num(e.get(k)) for k in ("x", "y", "width", "height"))
        pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y)]
    elif tag in ("circle", "ellipse"):
        rx, ry = (num(e.get("r")),) * 2 if tag == "circle" else (num(e.get("rx")), num(e.get("ry")))
        pts = [(num(e.get("cx")) + rx * math.cos(k * math.pi / 32), num(e.get("cy")) + ry * math.sin(k * math.pi / 32)) for k in range(65)]
    elif tag in ("polyline", "polygon"):
        v = [float(q) for q in re.findall(r"-?\d*\.?\d+(?:e-?\d+)?", e.get("points", ""))]
        pts = list(zip(v[::2], v[1::2]))
        pts += pts[:1] if tag == "polygon" else []
    elif tag == "path":
        return [(x + by[0], y + by[1]) for x, y in _flatten(e.get("d", ""), 60)]  # not joined below: a path may have gaps
    out = pts[:1]
    for a, b in zip(pts, pts[1:]):
        n = min(200, int(math.dist(a, b) // 3) + 1)
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n + 1)]
    return [(x + by[0], y + by[1]) for x, y in out]


def overlap(a, b, pad=4):
    return min(a[2], b[2]) - max(a[0], b[0]) > pad and min(a[3], b[3]) - max(a[1], b[1]) > pad


def clip(x1, y1, x2, y2, r):
    """The part of a line inside a box, or None."""
    if x1 == x2:
        return (x1, max(min(y1, y2), r[1]), x1, min(max(y1, y2), r[3])) if r[0] <= x1 <= r[2] and min(max(y1, y2), r[3]) > max(min(y1, y2), r[1]) else None
    if y1 == y2:
        return (max(min(x1, x2), r[0]), y1, min(max(x1, x2), r[2]), y1) if r[1] <= y1 <= r[3] and min(max(x1, x2), r[2]) > max(min(x1, x2), r[0]) else None
    lo, hi = 0.0, 1.0
    for p, q in ((-(x2 - x1), x1 - r[0]), (x2 - x1, r[2] - x1), (-(y2 - y1), y1 - r[1]), (y2 - y1, r[3] - y1)):
        if p == 0:
            if q < 0:
                return None
            continue
        t = q / p
        if p < 0:
            lo = max(lo, t)
        else:
            hi = min(hi, t)
        if lo > hi:
            return None
    return x1 + (x2 - x1) * lo, y1 + (y2 - y1) * lo, x1 + (x2 - x1) * hi, y1 + (y2 - y1) * hi


def arrow(e, at=None):
    """<arrow points="x,y x,y ..." color width/> becomes a bent line with round corners and one clean head.
    A point may also be 'id.part' or 'id' when at(id, part) gives its place on the page."""
    p, bare = [], {}
    for m in re.finditer(r"(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)|([^\s,]+)", e.get("points", "")):
        if m[1] is not None:
            p.append((float(m[1]), float(m[2])))
        elif at is None:
            raise ValueError(f'Arrow point "{m[3]}" is not two numbers like 300,200.')
        else:
            if "." not in m[3]:
                bare[len(p)] = m[3]
            p.append(at(m[3]))
    mid = list(p)
    for i, name in bare.items():  # a whole thing: the point of its edge that faces the rest of the arrow
        if len(p) > 1:
            p[i] = at(name, mid[1] if i == 0 else mid[i - 1])
    p = [q for i, q in enumerate(p) if not i or q != p[i - 1]]
    color, w = e.get("color", "#0a2100"), min(24, max(6, num(e.get("width"), 12)))
    if len(p) < 2 or not re.fullmatch(r"#[0-9a-fA-F]{3,8}|[a-zA-Z]+", color):
        raise ValueError("An arrow needs at least two different points like '100,200 300,200' and a color like '#2f9bff'.")
    if any(not (0 <= x <= W and 0 <= y <= H) for x, y in p):
        raise ValueError(f"An arrow runs off the {W} by {H} canvas.")

    def toward(a, b, far):
        d = math.dist(a, b)
        k = min(far, d / 2) / d
        return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k

    while len(p) > 2 and math.dist(p[-1], p[-2]) < 20:  # a stub of a last part: end the bend there instead
        del p[-2]
    (ax, ay), (bx, by) = p[-2:]
    long = math.dist(p[-1], p[-2])
    w = max(6, min(w, (long - 4) / 2.4))  # a short arrow gets a smaller head instead of being thrown away
    head = w * 2.4
    if long < head + 4:
        raise ValueError(f"The last part of an arrow is only {long:.0f} long, too short for its head. Make it {head + 20:.0f} or more, or use fewer points.")
    ux, uy = (bx - ax) / long, (by - ay) / long
    neck = bx - ux * head * .8, by - uy * head * .8
    d = f"M{p[0][0]:g} {p[0][1]:g}"
    for a, b, c in zip(p, p[1:], p[2:]):
        i, o = toward(b, a, 45), toward(b, c, 45)
        d += f" L{i[0]:.1f} {i[1]:.1f} Q{b[0]:g} {b[1]:g} {o[0]:.1f} {o[1]:.1f}"
    d += f" L{neck[0]:.1f} {neck[1]:.1f}"
    root = bx - ux * head, by - uy * head
    tip = " ".join(f"{x:.1f},{y:.1f}" for x, y in ((bx, by), (root[0] - uy * w * 1.35, root[1] + ux * w * 1.35), (root[0] + uy * w * 1.35, root[1] - ux * w * 1.35)))
    g = ET.Element("g")
    ET.SubElement(g, "path", {"d": d, "fill": "none", "stroke": color, "stroke-width": f"{w:g}", "stroke-linecap": "round", "stroke-linejoin": "round"})
    ET.SubElement(g, "polygon", {"points": tip, "fill": color, "stroke": color, "stroke-width": "3", "stroke-linejoin": "round"})
    return g


def label_text(words, cx, cy, size):
    """The bold dark text of a label, centred at cx, cy."""
    t = ET.Element("text", {"x": f"{cx:.1f}", "y": f"{cy + size * .29:.1f}", "font-size": f"{size:g}", "font-weight": "bold", "text-anchor": "middle", "fill": "#0a2100", "stroke": PAPER, "stroke-width": "7", "stroke-linejoin": "round", "paint-order": "stroke"})
    t.text = words
    return t


def line_out(box, px, py):
    """Where a line to (px, py) leaves a text box, on the side that faces it."""
    return min(max(px, box[0]), box[2]), min(max(py, box[1]), box[3])


def clean(svg):
    """Keep only plain drawing parts. No scripts, links, styles or outside files."""
    svg = str(svg or "").strip()
    svg = svg[svg.find("<svg"):] if "<svg" in svg else svg
    if len(svg) > 40000 or "<!" in svg or not svg.startswith("<svg"):
        raise ValueError("The answer is not one plain SVG under 40000 characters with no comments.")
    svg = re.sub(r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)", "&amp;", svg)
    try:
        tree = ET.fromstring(svg)
    except ET.ParseError as e:
        raise ValueError(f"The SVG is broken XML: {e}.")

    def tag_of(e):
        return e.tag.removeprefix(NS) if e is not None and isinstance(e.tag, str) else ""

    def box_sides(b):
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        return {"left": (b[0], cy, -1, 0), "right": (b[2], cy, 1, 0), "top": (cx, b[1], 0, -1), "bottom": (cx, b[3], 0, 1), "center": (cx, cy, 0, 0)}

    # Pass 1: read the whole file first, so a label may come before its sticker.
    all_, ids, st = list(tree.iter()), {}, {}
    for e in all_:
        tag = tag_of(e)
        if tag == "sticker":
            art, size = sticker(e.get("e", "")), num(e.get("size"), 120)
            if not art:
                raise ValueError(f'There is no sticker "{e.get("e", "")}". Pick another emoji or draw it with shapes.')
            if size < 30:
                raise ValueError(f'Sticker {e.get("e")} is too small (size {size:g}). Use 60 or more.')
            size = min(size, H - 40)  # one that runs off the paper is moved inside: no reason to throw a drawing away
            x, y = min(max(num(e.get("x")), 4), W - size - 4), min(max(num(e.get("y")), 4), H - size - 4)
            st[id(e)] = {"name": e.get("e", "").strip(), "x": x, "y": y, "size": size, "flip": bool(e.get("flip")), "edge": real_edge(e.get("e", "").strip())}
        if e.get("id") and tag != "label":
            if e.get("id") in ids:
                raise ValueError(f'Two things have the id "{e.get("id")}". Give each one its own id.')
            ids[e.get("id")] = e

    up = {id(c): e for e in all_ for c in e}

    def shift(e):
        """How far the groups around this part move it."""
        dx = dy = 0
        while id(e) in up:
            e = up[id(e)]
            by = moved(e)
            if by is None:
                raise ValueError("A named thing sits in a group that is turned or scaled. Take that transform away.")
            dx, dy = dx + by[0], dy + by[1]
        return dx, dy

    def edge_of(e):
        """The real edge box of a sticker on the page, (left, top, right, bottom)."""
        s, (dx, dy) = st[id(e)], shift(e)
        x, y, size, (l, t, r, b) = s["x"] + dx, s["y"] + dy, s["size"], s["edge"]
        if s["flip"]:
            l, r = 36 - r, 36 - l
        return (x + l * size / 36, y + t * size / 36, x + r * size / 36, y + b * size / 36)

    def edge_points(name):
        """Points on the drawn edge of a thing (its id, or the thing itself), on the page."""
        e = ids[name] if isinstance(name, str) else name
        dx, dy = shift(e)
        if id(e) in st:
            s = st[id(e)]
            k = s["size"] / 36
            pts = [(s["x"] + dx + (36 - x if s["flip"] else x) * k, s["y"] + dy + y * k) for x, y in ink_points(s["name"])]
        elif tag_of(e) == "arrow":  # the middle of the arrow, found from where it starts and ends
            ends = []
            for m in re.finditer(r"(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)|([^\s,]+)", e.get("points", "")):
                if m[3] and tag_of(ids.get(m[3].partition(".")[0])) == "arrow":
                    raise ValueError("An arrow can not start or end on another arrow.")
                ends.append(arrow_at(m[3]) if m[3] else (float(m[1]) + dx, float(m[2]) + dy))
            pts = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(ends, ends[1:])]
        else:
            inside = [q for c in e.iter() if id(c) in st for b in [edge_of(c)] for q in ((b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3]))]
            pts = inside + [(x + dx, y + dy) for x, y in shape_points(e)]
        if not pts:
            raise ValueError(f'"{name}" has no edge to point at. Put the id on a sticker or a shape that is not turned, not on a {tag_of(e)}.')
        return pts

    def box_of(name):
        if id(ids[name]) in st:
            return edge_of(ids[name])
        pts = edge_points(name)
        return min(x for x, _ in pts), min(y for _, y in pts), max(x for x, _ in pts), max(y for _, y in pts)

    def parts_of(name):
        """{part: (x, y, out_x, out_y)} on the page. A sticker's own parts win; left, right, top, bottom, center come from its edge."""
        e, b = ids[name], box_of(name)
        sides = box_sides(b)
        if id(e) in st:
            s, (dx, dy) = st[id(e)], shift(e)
            named = {k: (s["x"] + dx + (1 - p[0] if s["flip"] else p[0]) * s["size"], s["y"] + dy + p[1] * s["size"], -p[2] if s["flip"] else p[2], p[3]) for k, p in PARTS.get(e.get("e", "").strip(), {}).items()}
            return {**sides, **named}  # named parts win over the box sides
        # A curved shape touches its box in one place: that place, not the middle of the box side.
        for side, (x, y, ox, oy) in list(sides.items()):
            if ox or oy:
                far = min(edge_points(name), key=lambda q: (round((x - q[0]) * ox + (y - q[1]) * oy), math.dist(q, (x, y))))
                sides[side] = (*far, ox, oy)
        return sides

    def look(word, out=0):
        """(x, y, out_x, out_y) of 'id.part', moved out along its way out."""
        name, _, part = word.partition(".")
        if name not in ids:
            raise ValueError(f'Nothing has the id "{name}". Names in this drawing: {", ".join(sorted(ids)) or "none"}.')
        parts = parts_of(name)
        if part not in parts:
            raise ValueError(f'"{name}" has no part "{part}". Parts: {", ".join(parts)}.' if part else f'Say which part of "{name}", like "{name}.left". Parts: {", ".join(parts)}.')
        x, y, ox, oy = parts[part]
        l = math.hypot(ox, oy) or 1
        return x + ox / l * out, y + oy / l * out, ox / l, oy / l

    # A sticker with touch sits outside that part: its real drawn edge meets the part, on the part's way out.
    for e in all_:
        if id(e) in st and e.get("touch"):
            tx, ty, ox, oy = look(e.get("touch", "").strip())
            s = st[id(e)]
            k = s["size"] / 36
            pts = ink_points(s["name"]) or [(x, y) for x in (0, 36) for y in (0, 36)]
            if s["flip"]:
                pts = [(36 - px, py) for px, py in pts]
            qx, qy = max(pts, key=lambda p: p[0] * -ox + p[1] * -oy)  # the edge of the drawing that faces the part
            dx, dy = shift(e)
            tx, ty = tx - dx, ty - dy
            s["x"], s["y"] = min(max(tx - qx * k, 4), W - s["size"] - 4), min(max(ty - qy * k, 4), H - s["size"] - 4)

    def arrow_at(word, near=None):
        """Where an arrow meets 'id.part', or a whole 'id': its middle, or 14 off the edge that faces near."""
        if "." in word or word not in ids:
            x, y, _, _ = look(word, 14)
        elif near is None:
            b = box_of(word)
            x, y = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        else:
            x, y = min(edge_points(word), key=lambda q: math.dist(q, near))
            d = math.dist((x, y), near)
            k = min(14, d / 2) / d if d else 0
            x, y = x + (near[0] - x) * k, y + (near[1] - y) * k
        if not (0 <= x <= W and 0 <= y <= H):
            raise ValueError(f'Arrow point "{word}" lands off the {W} by {H} canvas. Pick another point on free paper.')
        return x, y

    def copy(e, sticker_at=None):
        tag = tag_of(e)
        if tag == "sticker":
            _, x, y = sticker_at[id(e)]
            s, flip = st[id(e)], st[id(e)]["flip"]
            size, k = s["size"], s["size"] / 36
            g = ET.Element("g", {"transform": f"translate({x + size:g} {y:g}) scale({-k:g} {k:g})" if flip else f"translate({x:g} {y:g}) scale({k:g})"})
            for c in ET.fromstring(sticker(s["name"])):
                kid = copy(c, sticker_at)
                if kid is not None:
                    g.append(kid)
            return g
        if tag == "arrow":
            return arrow(e, arrow_at)
        if tag not in TAGS or tag == "label":
            return None
        out = ET.Element(tag)
        for k, v in e.attrib.items():
            if k in ATTRS and len(v) < 6000 and (re.fullmatch(r"url\(#[\w-]+\)", v.strip()) or "(" not in v or k in ("transform", "gradientTransform") or re.fullmatch(r"(?:rgb|rgba|hsl)\([\d.,%\s]+\)", v.strip())):
                out.set(k, v)
        if tag in ("text", "tspan"):
            out.text = e.text
        for c in e:
            kid = copy(c, sticker_at)
            if kid is not None:
                kid.tail = c.tail if tag in ("text", "tspan") else None
                out.append(kid)
        return out

    root = copy(tree, {k: (None, s["x"], s["y"]) for k, s in st.items()})
    if root is None or root.tag != "svg":
        raise ValueError("The answer is not an SVG.")
    for k in list(root.attrib):
        del root.attrib[k]
    root.set("xmlns", "http://www.w3.org/2000/svg")
    root.set("viewBox", f"0 0 {W} {H}")
    root.set("width", str(W)); root.set("height", str(H))
    root.set("font-family", "Arial, Helvetica, sans-serif")
    for t in root.iter("text"):  # a paper-coloured edge keeps dark labels readable over any line
        m = re.fullmatch(r"#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})", t.get("fill", "#000000"))
        if m and sum(int(v, 16) for v in m.groups()) < 260:
            t.attrib.update({"stroke": PAPER, "stroke-width": "7", "stroke-linejoin": "round", "paint-order": "stroke"})
    root.insert(0, ET.Element("rect", {"width": str(W), "height": str(H), "fill": PAPER}))
    NOTES.pop(root, None)
    # Labels: text on free paper, and a thin line from the edge of the text to the part, when it is farther than 30.
    taken = []  # boxes of text that no label may sit on or draw its line through

    def add_taken(r, dx=0, dy=0):
        t = r.get("transform", "")
        m = re.fullmatch(r"\s*translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)\s*", t)
        if m:
            dx, dy = dx + float(m[1]), dy + float(m[2] or 0)
        if r.tag == "text" and not t.strip():
            size, anchor = num(r.get("font-size"), 16), r.get("text-anchor", "start")
            words = " ".join("".join(r.itertext()).split())
            if words:
                w = len(words) * size * (.58 if str(r.get("font-weight", "")) in ("bold", "700", "800", "900") else .53)
                x, y = num(r.get("x")) + dx, num(r.get("y")) + dy
                left = x - (w / 2 if anchor == "middle" else w if anchor == "end" else 0)
                taken.append((left, y - size * .8, left + w, y + size * .22))
        elif r.tag == "g" and not t.strip():
            for c in r:
                add_taken(c, dx, dy)

    for c in root:
        add_taken(c)

    def lb(cx, cy, w, size):
        cx, cy = round(cx, 1), round(cy, 1)  # the text is written to one decimal place
        return (cx - w / 2, cy - size * .51, cx + w / 2, cy + size * .51)

    def ok_spot(box, px, py, avoid, line):
        if box[0] < 4 or box[1] < 4 or box[2] > W - 4 or box[3] > H - 4:
            return False
        if any(overlap(box, o, 0) for o in avoid):
            return False
        if line and px is not None:
            ex, ey = line_out(box, px, py)
            if math.dist((ex, ey), (px, py)) > 30 and any(clip(ex, ey, px, py, o) is not None for o in avoid):
                return False
        return True

    ink = []  # points on the edge of everything drawn: words on top of these are hard to read
    for e in all_:
        if tag_of(e) in SHAPES or id(e) in st:
            try:
                ink += edge_points(e)
            except ValueError:
                pass  # turned, or has no edge: nothing to keep free

    def on_ink(box):
        return any(box[0] - 12 < x < box[2] + 12 and box[1] - 12 < y < box[3] + 12 for x, y in ink)  # 12: lines are thick

    def around(px, py, w, h, size):
        """The four sides around the part, then the same pushed a little farther out."""
        gap = 14
        base = [(px + w / 2 + gap, py), (px - w / 2 - gap, py), (px, py - h / 2 - gap), (px, py + h / 2 + gap)]
        out = [tuple(round(v, 1) for v in p) for p in base]
        for k in (size * 1.3, size * 2.6, size * 3.9):
            out += [tuple(round(v, 1) for v in (sx + ux * k, sy + uy * k)) for sx, sy in base for ux, uy in ((0, -1), (0, 1), (-1, 0), (1, 0))]
        return out

    placed = []
    for e in all_:
        if tag_of(e) != "label":
            continue
        words, size, to = " ".join((e.text or "").split()), num(e.get("size") or e.get("font-size"), 28), (e.get("to") or "").strip()
        if not words or not to:
            raise ValueError('A label needs words and to="id.part" (or to="id" or to="x,y").')
        if size < MIN_TEXT:
            raise ValueError(f'Label "{words}" is size {size:g}. Use {MIN_TEXT} or more.')
        w, h = len(words) * size * TEXT_W, size * 1.02
        if re.fullmatch(r"-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?", to):
            px, py, ox, oy = [float(v) for v in to.split(",")] + [0, 0]
            cx, cy = num(e.get("x"), px + w / 2 + 24), num(e.get("y"), py + 24)
        elif to in ids:
            # a bare id: the point of its edge nearest to the label. Words that sit inside a filled shape need no line.
            b = box_of(to)
            cx, cy = num(e.get("x"), b[2] + w / 2 + 24), num(e.get("y"), (b[1] + b[3]) / 2)
            cx, cy = min(max(cx, 4.2 + w / 2), W - 4.2 - w / 2), min(max(cy, 4.2 + h / 2), H - 4.2 - h / 2)
            inside = tag_of(ids[to]) in ("rect", "circle", "ellipse") and b[0] <= cx - w / 2 and cx + w / 2 <= b[2] and b[1] <= cy - h / 2 and cy + h / 2 <= b[3]
            px, py = (cx, cy) if inside else min(edge_points(to), key=lambda q: math.dist(q, (cx, cy)))
        else:
            px, py, ox, oy = look(to)
            cx, cy = num(e.get("x"), px + (1 if ox > .4 else -1 if ox < -.4 else 0) * (w / 2 + 24)), num(e.get("y"), py + (1 if oy > .4 else -1 if oy < -.4 else 0) * (h / 2 + 24))
        cx, cy = min(max(cx, 4.2 + w / 2), W - 4.2 - w / 2), min(max(cy, 4.2 + h / 2), H - 4.2 - h / 2)  # text that leaves the canvas is moved inside
        cx, cy = round(cx, 1), round(cy, 1)
        box = lb(cx, cy, w, size)
        if not ok_spot(box, px, py, taken, True) or on_ink(box) and (px, py) != (cx, cy):
            free = [(sx, sy, b2) for sx, sy in around(px, py, w, h, size) for b2 in [lb(sx, sy, w, size)] if ok_spot(b2, px, py, taken, True)]
            clear = [q for q in free if not on_ink(q[2])]
            if clear:  # the nearest spot to where the artist wanted it, off the picture
                cx, cy, box = min(clear, key=lambda q: math.dist(q[:2], (cx, cy)))
            elif free and not ok_spot(box, px, py, taken, True):
                cx, cy, box = free[0]
            elif not free:
                NOTES.setdefault(root, []).append(f'Label "{words}" has no free spot around "{to}" for its line. Move it to free paper with x and y.')
        taken.append(box)
        placed.append({"words": words, "size": size, "to": to, "px": px, "py": py, "cx": cx, "cy": cy, "w": w, "h": h, "box": box})

    # A label placed first may have its line crossed by a label placed later: try its sides once more.
    for _ in range(2):
        for it in placed:
            own = it["box"]
            others = [o for o in taken if o is not own]
            ex, ey = line_out(own, it["px"], it["py"])
            if math.dist((ex, ey), (it["px"], it["py"])) <= 30 or not any(clip(ex, ey, it["px"], it["py"], o) is not None for o in others):
                continue
            for sx, sy in around(it["px"], it["py"], it["w"], it["h"], it["size"]):
                b2 = lb(sx, sy, it["w"], it["size"])
                if ok_spot(b2, it["px"], it["py"], others, True):
                    taken[taken.index(own)] = b2
                    it["cx"], it["cy"], it["box"] = sx, sy, b2
                    break

    for it in placed:
        box, px, py = it["box"], it["px"], it["py"]
        ex, ey = line_out(box, px, py)
        if math.dist((ex, ey), (px, py)) > 30:
            if any(clip(ex, ey, px, py, o) is not None for o in taken if o is not box):
                if f'Label "{it["words"]}" has no free spot around "{it["to"]}" for its line. Move it to free paper with x and y.' not in NOTES.get(root, []):
                    NOTES.setdefault(root, []).append(f'Label "{it["words"]}" has no free spot around "{it["to"]}" for its line. Move it to free paper with x and y.')
            root.append(ET.Element("line", {"x1": f"{ex:.1f}", "y1": f"{ey:.1f}", "x2": f"{px:.1f}", "y2": f"{py:.1f}", "stroke": "#0a2100", "stroke-width": "3", "stroke-linecap": "round"}))
        root.append(label_text(it["words"], it["cx"], it["cy"], it["size"]))
    return root


def labels(root):
    """Every line of text with the box it fills (an estimate from its size and length)."""
    out, bad = [], []

    def walk(e, dx, dy, size, anchor, bold, turned):
        t = e.get("transform", "")
        m = re.fullmatch(r"\s*translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)\s*", t)
        if m:
            dx, dy = dx + float(m[1]), dy + float(m[2] or 0)
        elif t.strip():
            turned = True
        size, anchor = num(e.get("font-size"), size), e.get("text-anchor", anchor)
        bold = e.get("font-weight", bold)
        if e.tag != "text":
            for c in e:
                walk(c, dx, dy, size, anchor, bold, turned)
            return
        x, y = num(e.get("x")), num(e.get("y"))
        lines = [[e.text or "", x, y, size, anchor]]
        for s in e:
            y += num(s.get("dy")) if not s.get("dy", "").endswith("em") else num(s.get("dy")) * size
            if s.get("x") or s.get("y") or s.get("dy"):
                x, y = num(s.get("x"), x), num(s.get("y"), y)
                lines.append(["", x, y, num(s.get("font-size"), size), s.get("text-anchor", anchor)])
            lines[-1][0] += "".join(s.itertext()) + (s.tail or "")
        for words, x, y, size, anchor in lines:
            words = " ".join(words.split())
            if not words:
                continue
            if turned:
                bad.append(f'Text "{words}" sits in a rotated or scaled group. Place text with plain x and y.')
                continue
            w = len(words) * size * (.58 if str(bold) in ("bold", "700", "800", "900") else .53)
            left = x + dx - (w / 2 if anchor == "middle" else w if anchor == "end" else 0)
            out.append((words, left, y + dy - size * .8, left + w, y + dy + size * .22, size))

    walk(root, 0, 0, 16, "start", "", False)
    return out, bad


def problems(root):
    """What is wrong with the drawing, in words the AI can act on. Empty list: it is sound."""
    out = list(NOTES.get(root, []))
    shapes = sum(e.tag in SHAPES for e in root.iter()) - 1
    if shapes < 5:
        out.append(f"Only {shapes} shapes. Draw the real thing with stickers and shapes, not just words.")
    text, bad = labels(root)
    out += bad
    if len(text) < 2:
        out.append("Fewer than 2 labels. Name the parts that matter.")
    if sum(len(t[0]) for t in text) > 260:
        out.append("Too many words. Use short labels, at most 260 letters in total.")
    for t, x1, y1, x2, y2, size in text:
        if size < MIN_TEXT:
            out.append(f'Text "{t}" is size {size:g}. Use {MIN_TEXT} or more.')
        if x1 < 4 or y1 < 4 or x2 > W - 4 or y2 > H - 4:
            out.append(f'Text "{t}" runs off the {W} by {H} canvas (it spans x {x1:.0f} to {x2:.0f}, y {y1:.0f} to {y2:.0f}). Move or shorten it.')
    for i, a in enumerate(text):
        for b in text[i + 1:]:
            if min(a[3], b[3]) - max(a[1], b[1]) > 4 and min(a[4], b[4]) - max(a[2], b[2]) > 4:
                out.append(f'Texts "{a[0]}" and "{b[0]}" sit on top of each other. Move one.')
    ids = {e.get("id") for e in root.iter()}
    for e in root.iter():
        for v in e.attrib.values():
            m = re.match(r"url\(#([\w-]+)\)", v)
            if m and m[1] not in ids:
                out.append(f"Something uses #{m[1]}, but nothing has that id.")
    return list(dict.fromkeys(out))[:10]


def text(root):
    return ET.tostring(root, encoding="unicode")


def picture(svg):
    """PNG of the drawing, so Alien can look at it."""
    try:
        p = subprocess.run(["rsvg-convert", "-w", "1000", "-f", "png"], input=svg.encode(), capture_output=True, timeout=15)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise RuntimeError(f"rsvg-convert did not run: {type(e).__name__}")
    if p.returncode or not p.stdout.startswith(b"\x89PNG"):
        raise ValueError("The SVG does not turn into a picture.")
    return p.stdout
