"""Alien's drawings: the AI writes an SVG, this file cleans it, finds broken parts and turns it into a picture to look at."""
import math, re, subprocess, zipfile
from functools import lru_cache
from pathlib import Path
import xml.etree.ElementTree as ET

W, H = 800, 560
NS = "{http://www.w3.org/2000/svg}"
TAGS = set("svg g path rect circle ellipse line polyline polygon text tspan defs marker linearGradient radialGradient stop".split())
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
# Places are parts of the sticker size, from its top left corner.
ENDS = {
    "trombone-side": "a trombone seen from the side, the player is on the left. The grey mouthpiece for the lips is at the far left, x+0.02 size, y+0.55 size. The bell, where the sound comes OUT, points right, x+0.75 size, y+0.36 size. The long slide goes to the far right, y+0.62 size",
    "🪊": "the wide gold cone at the lower left is the bell, where the sound comes OUT. Lips go on the small grey mouthpiece in the middle, at x+0.62 size, y+0.36 size, and the player is at the upper right. With flip the bell is at the lower right, the mouthpiece at x+0.38 size and the player at the upper left",
    "🎺": "the wide cone at the upper right is the bell, where the sound comes OUT. The grey mouthpiece for the lips is at the lower left, x+0.08 size, y+0.93 size",
    "🎷": "the wide bell, where the sound comes OUT, is on the left. The grey mouthpiece is at the upper right, x+0.95 size, y+0.12 size",
    "🔭": "the wide black end at the upper left points at the sky. The eye goes at the narrow dark red end at the right, x+0.95 size, y+0.55 size",
    "🔬": "the eye goes at the round grey top at the upper right. The thing you look at lies below the dark tip at the left",
    "🔦": "the light comes out at the upper left. The handle is at the lower right",
}


def facts(svg=None):
    """What the artist and the checker must know about these stickers. svg: only the ones used in it."""
    out = [f"{e}: {ENDS[e]}." for e in ENDS if svg is None or re.search(rf"<sticker[^>]*{e}", svg)]
    return "\n- ".join(["", "Which end is which on these stickers (flip mirrors left and right):" , *out])[1:] if out else ""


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


def arrow(e):
    """<arrow points="x,y x,y ..." color width/> becomes a bent line with round corners and one clean head."""
    n = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", e.get("points", ""))]
    p = [q for i, q in enumerate(zip(n[::2], n[1::2])) if not i or q != (n[2 * i - 2], n[2 * i - 1])]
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


def clean(svg):
    """Keep only plain drawing parts. No scripts, links, styles or outside files."""
    svg = str(svg or "").strip()
    svg = svg[svg.find("<svg"):] if "<svg" in svg else svg
    if len(svg) > 40000 or "<!" in svg or not svg.startswith("<svg"):
        raise ValueError("The answer is not one plain SVG under 40000 characters with no comments.")
    svg = re.sub(r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)", "&amp;", svg)
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as e:
        raise ValueError(f"The SVG is broken XML: {e}.")

    def paste(e):
        """<sticker e="..." x y size flip> becomes the ready-made picture."""
        art, size = sticker(e.get("e", "")), num(e.get("size"), 120)
        if not art:
            raise ValueError(f'There is no sticker "{e.get("e", "")}". Pick another emoji or draw it with shapes.')
        if size < 30:
            raise ValueError(f'Sticker {e.get("e")} is too small (size {size:g}). Use 60 or more.')
        size = min(size, H - 40)  # one that runs off the paper is moved inside: no reason to throw a drawing away
        x, y = min(max(num(e.get("x")), 4), W - size - 4), min(max(num(e.get("y")), 4), H - size - 4)
        k = size / 36
        g = ET.Element("g", {"transform": f"translate({x + size:g} {y:g}) scale({-k:g} {k:g})" if e.get("flip") else f"translate({x:g} {y:g}) scale({k:g})"})
        for c in ET.fromstring(art):
            kid = copy(c)
            if kid is not None:
                g.append(kid)
        return g

    def copy(e):
        tag = e.tag.removeprefix(NS) if isinstance(e.tag, str) else ""
        if tag == "sticker":
            return paste(e)
        if tag == "arrow":
            return arrow(e)
        if tag not in TAGS:
            return None
        out = ET.Element(tag)
        for k, v in e.attrib.items():
            if k in ATTRS and len(v) < 6000 and (re.fullmatch(r"url\(#[\w-]+\)", v.strip()) or "(" not in v or k in ("transform", "gradientTransform") or re.fullmatch(r"(?:rgb|rgba|hsl)\([\d.,%\s]+\)", v.strip())):
                out.set(k, v)
        if tag in ("text", "tspan"):
            out.text = e.text
        for c in e:
            kid = copy(c)
            if kid is not None:
                kid.tail = c.tail if tag in ("text", "tspan") else None
                out.append(kid)
        return out

    root = copy(root)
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
    out = []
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
