"""The notes of a chord, worked out by letters and half steps. The AI gets them as facts, and what it writes is held against them."""
import re

TONE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
KINDS = {"": (4, 7), "m": (3, 7), "dim": (3, 6), "aug": (4, 8), "7": (4, 7, 10), "maj7": (4, 7, 11), "m7": (3, 7, 10)}
WORDS = {"major": "", "maj": "", "minor": "m", "min": "m", "m": "m", "diminished": "dim", "dim": "dim", "augmented": "aug", "aug": "aug", "7": "7", "7th": "7", "seventh": "7", "dominant 7": "7",
         "dominant seventh": "7", "major 7": "maj7", "major seventh": "maj7", "maj7": "maj7", "minor 7": "m7", "minor seventh": "m7", "min7": "m7", "m7": "m7"}
NOTE = r"[A-G](?:[#♯♭]|b(?!(?!m|dim|aug)[a-z])|[ -](?:sharp|flat)\b)?"
NAME = re.compile(rf"(?<![\w#♯♭'’])({NOTE})(?:[ -]?({'|'.join(sorted(map(re.escape, WORDS), key=len, reverse=True))})(?![\w#]))?(?![\w#♯♭])( (?:chord|triad)\b)?")
LIST = re.compile(rf"(?<![\w#♯♭]){NOTE}(?:(?:\s*(?:,\s*(?:and|then|plus)|,|and|then|plus|[-–+&/])\s*|\s+){NOTE}(?![\w#♯♭])){{2,}}")
MUSIC = re.compile(rf"(?i:chord|triad|guitar|piano|ukulele)|\b{NOTE} (?:major|minor)\b")
# Between a chord and its notes stands one of these. Without it the letters may be other chords, strings or a tune.
LINK = re.compile(r"(?i)[:=]|\b(?:is|are|has|have|uses?|contains?|made|means?|notes?|spell(?:s|ed)?|consists?|makes?|forms?|gives?|builds?)\b")
OTHER = re.compile(r"(?i)\b(?:not|never|skips?|without|leaves?|scale|strings?|chords|keys?|instead|wrong|mix|tun(?:e|ing))\b|n['’]t\b")


def tidy(note):
    return note[0] + ("#" if re.search("#|♯|sharp", note) else "b" if re.search("b|♭|flat", note[1:]) else "")


def tone(note):
    return (TONE[note[0]] + note.count("#") - note.count("b")) % 12


def notes(root, kind=""):
    """The notes with their right letters: every second letter from the root on."""
    out = [root]
    for k, up in enumerate(KINDS[kind]):
        n = "CDEFGAB"[("CDEFGAB".index(root[0]) + 2 * k + 2) % 7]
        off = (tone(root) + up - TONE[n] + 6) % 12 - 6
        out.append(n + ("#" * off if off > 0 else "b" * -off))
    return out


def joined(row):
    return ", ".join(row[:-1]) + " and " + row[-1]


def named(text):
    """The chords a text names for sure, as (root, kind). A lone letter counts only in front of "chord": it may be a note, or the word A."""
    return list(dict.fromkeys((tidy(m[1]), WORDS.get(m[2] or "", "")) for m in NAME.finditer(text) if m[2] or m[3] and m[1] != "A"))


def facts(text):
    """The notes of all chords a text names, in one line, or "" when it is not about music."""
    if not MUSIC.search(text):
        return ""
    rows = [f"{root}{kind} = {' '.join(notes(root, kind))}" for root, kind in named(text)[:12]]
    return "The notes of the chords, by a computer, so this is true: " + "; ".join(rows) + "." if rows else ""


def right(text):
    """The text with the right notes where it gives a chord wrong ones. Only a sentence that names one chord and lists its notes is touched."""
    def one(m):
        said = m[0]
        lists = list(LIST.finditer(said))
        if len(lists) != 1 or OTHER.search(said):
            return said
        a, z = lists[0].span()
        found = [n for n in NAME.finditer(said) if (n.end() <= a or n.start() >= z) and (n[2] or n[3] and n[1] != "A")]
        if len({(tidy(n[1]), n[2]) for n in found}) != 1:
            return said
        n = found[0]
        between = said[n.end():a] if n.end() <= a else said[z:n.start()]
        if not LINK.search(between) or re.search(r"(?i)\b(?:then|after|before|next|to)\b", between):
            return said
        want = notes(tidy(n[1]), WORDS.get(n[2] or "", ""))
        have = [tidy(x) for x in re.findall(NOTE, lists[0][0])]
        return said if {tone(x) for x in have} <= {tone(x) for x in want} else said[:a] + joined(want) + said[z:]
    return re.sub(r"[^.!?\n]+", one, text) if isinstance(text, str) and MUSIC.search(text) else text
