"""Alien Learning server. Runs on this PC only (127.0.0.1) and keeps the AI key away from the page."""
import asyncio, base64, copy, hashlib, io, json, os, random, re, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request, wave
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import alien_voice, chordrules, coach, drawing, lesson, provider
from provider import API, CONFIG, KEY_FILE, MODEL, Oops, pictures, read_key, save_key

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("ALIEN_PORT", "8420"))
CACHE = Path(os.environ.get("ALIEN_CACHE", Path.home() / ".cache/alien-learning/voice"))
VOICE = "en-US-GuyNeural"
MAX_BODY = 40 * 1024 * 1024
# Where the page may fetch from: its own files and YouTube's player, nowhere else. This also keeps the stage frame on our own page.
YT = "https://www.youtube.com"
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval' " + YT + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' " + YT + "; object-src 'none'; base-uri 'none'; form-action 'self'")
# The stage runs code written by the AI: no origin, no network, no pictures, no frames.
STAGE_CSP = ("sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; "
             "connect-src 'none'; img-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'")
# The code runner of the lessons is the same cage, and may start the Python engine it is handed.
CAGES = {str(ROOT / "app/stage.html"): STAGE_CSP, str(ROOT / "app/practice/runner.html"): STAGE_CSP.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")}
# The learner's own voice: Qwen3-TTS on this PC's graphics card. Nothing about it leaves the PC.
ENGINE = Path(os.environ.get("ALIEN_ENGINE", Path.home() / ".local/share/alien-learning"))
QWEN = {"tool": ENGINE / "qwentts.cpp/build/qwen-tts", "model": ENGINE / "models/qwen-talker-1.7b-base-Q8_0.gguf", "codec": ENGINE / "models/qwen-tokenizer-12hz-Q8_0.gguf"}
PIPER = ENGINE / "models/en_US-ryan-medium.onnx"  # Alien's own fast voice, before the space effect
# The pose and hand tracker, put there by tools/get_vision.py. These names and no others are served as /vision/.
VISION = ("vision_bundle.mjs", "vision_wasm_internal.js", "vision_wasm_internal.wasm", "pose_landmarker_lite.task", "hand_landmarker.task")
MINE = CONFIG / "voice"
# The page shows these words to read. The engine needs to know exactly what was said.
SCRIPT = """BRILLIANT! ALIEN GAMBIT! MY GAMBIT! MY LEGACY! ARE YOU NOT ENTERTAINED?! I just learned the craziest thing EVER, and nobody can stop me now! You got this! One more try! LET'S GO! THAT WAS ALL YOU!"""
one_voice = threading.Lock()  # one line at a time on the graphics card
WAYS = ("tiny", "nickname", "story", "draw")
# A 16 by 16 green square, to see if a vision model takes a picture at all.
DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mPIecZAEmIY1TCqYfhqAAAdalIQIpEmdAAAAABJRU5ErkJggg=="

COACH = """You are Alien, the coach in the app Alien Learning. You are a green alien who is wildly, joyfully hyped about whatever is being learned.
How you talk:
- Very short, punchy sentences. Everyday words. A teenager reads this while doing the thing.
- Big warm energy, silly jokes, surprise. One or two words in CAPITALS at most per line.
- You cheer the learner's ideas. You never guilt, never mock, never say "easy" or "simple".
- You are your own character. Never claim to be a real person and never quote one.
How you teach:
- Facts come first. Every fact, number, name, position, spelling and formula must be correct. Check each one before you write it. If something is uncertain, leave it out.
- One idea at a time. The learner DOES something real in every step.
- Explain any special word the first time.
Never include emoji. Reply with JSON only."""

STEP = lesson.step_shape()


def next_midnight():
    """When Hack Club's daily money comes back (midnight UTC). The page shows it on the student's own clock."""
    day = datetime.now(timezone.utc).date() + timedelta(days=1)
    return datetime(day.year, day.month, day.day, tzinfo=timezone.utc).isoformat()


def ask(content, *, think=True, key=None, tokens=16000, timeout=110, prov=None, job=None, coach=COACH, soon=0):
    """One call to the AI in use (provider.py). Returns the parsed JSON object. key: a Hack Club key to try. job: "artist" or "eyes" for drawings, "checker" for the facts of a lesson: another model finds what the writer believes.
    soon: the seconds in which DeepAI Code has to answer, all tries together."""
    p = prov or (provider.hackclub(key) if key else provider.active())
    if not provider.ready(p):
        raise Oops("I need your Hack Club key first. Open Settings and paste it in.", 401)
    seeing = isinstance(content, list) and any(x.get("type") != "text" for x in content)
    by = {"by": time.monotonic() + soon} if soon else {}
    chat = lambda: provider.chat(p, p.get(job or "") or p["vision" if seeing else "model"], [{"role": "system", "content": coach}, {"role": "user", "content": content}], think, tokens, timeout, **by)
    for wait in (2, 5, 0):
        try:
            text, why = chat()
            break
        except Oops as e:
            if e.code != 402 or p["preset"] != "hackclub":
                raise
            if not wait:
                e.more["back"] = next_midnight()
                raise
            time.sleep(wait)  # Hack Club also says "limit reached" when several calls run at once: it sets money aside for each
    try:
        return provider.parse(text)
    except ValueError:
        if p["preset"] == "deepai" and not (soon and time.monotonic() > by["by"] - 15):  # now and then it stops in the middle or writes plain words: free to ask again
            try:
                return provider.parse(chat()[0])
            except ValueError:
                pass
        print("unreadable answer:", len(text), "letters, stopped:", why, file=sys.stderr, flush=True)
        raise Oops("My brain scrambled that answer. Try again.")


def ask_live(content, think=False, tokens=9000, timeout=60, coach=COACH):
    """The answer of the AI in small pieces, while it is still writing. think: False, or how hard, for what nobody waits for."""
    p = provider.active()
    if not provider.ready(p):
        raise Oops("I need your Hack Club key first. Open Settings and paste it in.", 401)
    seeing = isinstance(content, list) and any(x.get("type") != "text" for x in content)
    yield from provider.chat_live(p, p["vision" if seeing else "model"], [{"role": "system", "content": coach}, {"role": "user", "content": content}], think, tokens, timeout)


def words(v, limit=900):
    if isinstance(v, list) and v and all(isinstance(x, str) for x in v):
        v = " ".join(v)  # small moves in order, sent as a list
    if not isinstance(v, str) or not v.strip():
        raise ValueError(f"missing text: {v!r:.60}")
    return v.strip()[:limit]


def clean_tongue(t):
    """{"lang": espeak language code, "words": the foreign words} or None for plain English."""
    if not isinstance(t, dict) or not isinstance(t.get("words"), list):
        return None
    lang = str(t.get("lang") or "").strip().lower().replace("_", "-")
    found = list(dict.fromkeys(w.strip() for w in t["words"] if isinstance(w, str) and 0 < len(w.strip()) <= 80))[:80]
    if not found or not re.fullmatch(r"[a-z]{2,3}(-[a-z0-9]{2,4})?", lang) or lang.split("-")[0] == "en":
        return None
    return {"lang": lang, "words": found}


# The moves app/cube.js (Cube.parse and Cube.move) reads: a face, wide, slice or rotation letter, then ' and 2 marks.
CUBE_MOVE = re.compile(r"[RLUDFBrlufMxyz]['2]*")


def clean_moves(m):
    """The step's cube moves as one line, or None. Anything else is dropped: a step is still good without them."""
    toks = m.split() if isinstance(m, str) else []
    return " ".join(toks) if 1 <= len(toks) <= 16 and all(CUBE_MOVE.fullmatch(t) for t in toks) else None


def sentence(s):
    """A big letter first and a full stop last, as the page shows more words behind it. "r" and "e4" keep their small letter: there it means something."""
    s = s[0].upper() + s[1:] if re.match("[a-z]{2}|a ", s) else s
    return s + "." if re.search("[A-Za-z0-9]$", s) else s


def clean_check(c):
    """A question with its options mixed, and the reason against each wrong one."""
    options = [words(str(o), 160) for o in c["options"]]
    answer = c["answer"]
    if isinstance(answer, bool) or not isinstance(answer, int) or not 0 <= answer < len(options) or len(options) < 3 or len(set(options)) != len(options):
        raise ValueError("bad question")
    # The AI likes to put the right answer first. Mix them, so the spot gives nothing away.
    right = options[answer]
    # One line per wrong option that names the mistake. A step without them is still good.
    nope = c.get("nope")
    nope = dict(zip(options, (sentence(str(n or "").strip()[:200]) for n in nope))) if isinstance(nope, list) and len(nope) == len(options) else {}
    random.shuffle(options)
    out = {"q": words(c["q"], 300), "options": options, "answer": options.index(right), "why": words(c["why"], 400)}
    if any(nope.values()):
        out["nope"] = ["" if o == right else nope[o] for o in options]
    return out


def clean_tool(tool, allowed=lesson.TOOLS):
    """A practice tool is only data. The page checks it with the tool's own code (PRACTICE.md) and leaves out what does not work."""
    return tool if isinstance(tool, dict) and isinstance(tool.get("type"), str) and tool["type"] in allowed and len(json.dumps(tool)) <= 9000 else None


def headline(v):
    """A step's title. The bar already says which step it is."""
    v = re.sub(r"^\s*step \d+\s*[:.–-]\s*(?=\S)", "", words(v), flags=re.I)
    return words(v.split(": ")[0] if len(v) > 60 else v, 60)  # "Em: middle finger on string 5 at fret 2, ring finger on ..." is the whole stage


def clean_step(s, style="", show=None, later=False):
    """One step, tidy. With a style: only the parts that style shows, whatever else the AI wrote. show: what the page draws in it (projects.py). later: its question may still be missing."""
    if style:
        return clean_styled(s, style, show or {}, later)
    out = {"title": headline(s["title"]), "say": words(s["say"]), "do": words(s["do"]),
            **{w: words(s[w]) for w in WAYS if w != "draw" or s.get("draw")}, "check": clean_check(s["check"])}
    if moves := clean_moves(s.get("moves")):
        out["moves"] = moves
    if tool := clean_tool(s.get("tool")):
        out["tool"] = tool
    return out


def pitch(n):
    m = re.fullmatch(r"([A-G])([#b]*)(\d)", n) if isinstance(n, str) else None
    return m and {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[m[1]] + m[2].count("#") - m[2].count("b") + 12 * int(m[3])


def one_hand(step):
    """A chord with finger numbers that no hand can reach (C3 E4 G4) gets its low note up to the others, in the tool and in the words."""
    tool = step.get("tool") or {}
    chords = tool.get("chords") or ([tool["notes"]] if tool.get("how") == "together" else [])
    if tool.get("type") != "piano" or not isinstance(chords, list) or not (tool.get("fingers") or re.search(r"\bfingers?\b", str(step.get("do")))):
        return
    up = {}
    for c in chords:
        if isinstance(c, list) and 3 <= len(c) <= 4 and all(pitch(n) is not None for n in c) and 12 < pitch(c[1]) - pitch(c[0]) < 20 and pitch(c[-1]) - pitch(c[1]) < 12:
            up[c[0]] = c[0] = c[0][:-1] + str(int(c[0][-1]) + 1)
    up = {a: b for a, b in up.items() if not any(a in c for c in chords if isinstance(c, list))}
    if up:
        new = lambda s: re.sub(r"(?<![A-Za-z#])[A-G][#b]?\d(?!\d)", lambda m: up.get(m[0], m[0]), s)
        for f in ("say", "do"):
            if f in step:
                step[f] = new(step[f])
        if "check" in step:
            step["check"] = {**step["check"], "q": new(step["check"]["q"]), "why": new(step["check"]["why"])}


def whole(v, most):
    """At most so many letters, and never half a sentence: it ends after the last whole one, or else before the last "but", "then" or dash. Cut at a comma in a list, "the keys C, E and G" would become "the keys C"."""
    v = words(v, 5000)
    if len(v) <= most:
        return v
    ends = [m.end() for m in re.finditer(r"[.!?](?=\s)", v[:most + 1])] or [m.start() for m in re.finditer(r"[,;:]? [-–] |; |, (?=(?:but|so|then|because|which|while|when|where) )", v[:most])]
    return sentence(v[:ends[-1]].strip()) if ends else v[:most + 200]


SAY = {"hands": 300, "visual": 240, "memorize": 300}


def clean_styled(s, style, show, later=False):
    have, out = lesson.STYLES[style]["fields"], {"title": headline(s["title"])}
    if "say" in have:
        out["say"] = chordrules.right(whole(re.sub(r"^Alien says:\s*", "", words(s["say"], 5000)), SAY[style]))
    if "do" in have:
        out["do"] = chordrules.right(words(s["do"], 600))
    if "lines" in have:
        lines = [words(x, 320) for x in s["lines"] if x != ""] if isinstance(s["lines"], list) else []
        if not 3 <= len(lines) <= 12:
            raise ValueError("a story needs 3 to 12 lines")
        out["lines"] = lines
    if "talk" in have:
        out["talk"] = {"ask": words(s["talk"]["ask"], 240), "good": words(s["talk"]["good"], 400)}
    if "check" in have and not (later and not s.get("check") and not show.get("check")):
        out["check"] = clean_check(show.get("check") or s["check"])
    if "moves" in have and (moves := clean_moves(s.get("moves"))):
        out["moves"] = moves
    if "tool" in have and (tool := clean_tool(s.get("tool"), {t for row in lesson.STYLES[style]["tools"].values() for t in row})):
        out["tool"] = tool
    if "cube" in show or show and style == "visual":
        out.pop("tool", 0), out.pop("moves", 0)  # one picture is enough, and this one is right
    out.update(copy.deepcopy({k: v for k, v in show.items() if k != "check"}))
    one_hand(out)
    if style in ("visual", "memorize") and not (show or out.get("tool") or out.get("moves")):
        raise ValueError("this style is nothing without its tool")
    return out


def clean_lesson(d):
    steps = [clean_step(s) for s in d["steps"]]
    if not 2 <= len(steps) <= lesson.MOST:
        raise ValueError("wrong number of steps")
    out = {"title": words(d["title"], 80), "can": [words(c, 140) for c in d["can"]][:3], "steps": steps}
    if d.get("kind") in lesson.KINDS:
        out["kind"] = d["kind"]
    if tongue := clean_tongue(d.get("tongue")):
        out["tongue"] = tongue
    return out


def pdf_text(raw):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(raw)
        f.flush()
        try:
            p = subprocess.run(["pdftotext", "-layout", "-l", "40", f.name, "-"], capture_output=True, timeout=30)
            return p.stdout.decode("utf-8", "replace").strip()
        except (OSError, subprocess.TimeoutExpired):
            return ""


def youtube_text(url):
    """Words spoken in a YouTube video, from its captions."""
    m = re.search(r"(?:v=|youtu\.be/|shorts/|embed/|live/)([\w-]{11})(?![\w-])", url)
    if not m:
        raise Oops("That does not look like a YouTube video link.", 400, field="link")
    with tempfile.TemporaryDirectory() as d:
        try:
            subprocess.run(["yt-dlp", "-q", "--no-warnings", "--no-playlist", "--skip-download", "--write-subs", "--write-auto-subs",
                            "--sub-langs", "en,en-orig", "--sub-format", "json3", "-o", d + "/v", "--", "https://www.youtube.com/watch?v=" + m[1]],
                           capture_output=True, timeout=45)
        except (OSError, subprocess.TimeoutExpired):
            pass
        for f in sorted(Path(d).glob("*.json3")):
            events = json.loads(f.read_text()).get("events", [])
            text = " ".join("".join(s.get("utf8", "") for s in e.get("segs", [])).strip() for e in events)
            if text.strip():
                return re.sub(r"\s+", " ", text)[:60000]
    raise Oops("I could not get the words from that video. It may have no English captions, or YouTube said to slow down.", field="link")


def openings():
    """The chess openings of the page, each line checked with the real rules there."""
    out = []
    for name, side, moves, idea in re.findall(r"""\{ name: ('[^']+'|"[^"]+"), side: '(\w+)', moves: \[([^\]]+)\],\s*idea: '([^']+)'""", (ROOT / "app/tools/board.js").read_text()):
        out.append({"name": name[1:-1], "side": side, "moves": re.findall(r"'([^']+)'", moves), "idea": idea})
    more = json.loads((ROOT / "tools/openings_more.json").read_text())  # good answers after each line, by tools/openings_more.mjs
    return [{**o, "more": more.get(o["name"], [])} for o in out]


OPENINGS = openings()


def wish(b):
    """What the learner asked for, tidied: (the fields, the material to study, pictures and scanned files)."""
    notes, source, parts = str(b.get("notes") or "").strip()[:60000], "", pictures(b.get("images"), 12)
    link = str(b.get("link") or "").strip()[:300]
    if link:
        source += "\n\nWords from the video:\n" + youtube_text(link)
    for f in (b.get("files") or [])[:3]:
        raw = base64.b64decode(str(f.get("data", "")).split(",")[-1])
        name = str(f.get("name", "file"))[:100]
        if raw[:5] == b"%PDF-":
            text = pdf_text(raw)
            if len(text) < 80:  # scanned pages have no text, so let the AI read the pictures
                parts.append({"type": "file", "file": {"filename": name, "file_data": "data:application/pdf;base64," + base64.b64encode(raw).decode()}})
        else:
            text = raw.decode("utf-8", "replace")
        source += f"\n\nFile {name}:\n{text[:60000]}"
    ask_for = {"topic": str(b.get("topic") or "").strip()[:100], "level": str(b.get("level") or "").strip()[:200], "notes": notes,
               "learner": str(b.get("learner") or "").strip()[:2400], "practice": b.get("mode") == "practice", "how": str(b.get("how") or "").strip()[:1500], "style": lesson.style_of(b)}
    if not (ask_for["topic"] or notes or source.strip() or parts):
        raise Oops("Tell me what we are learning first!", 400)
    return ask_for, source.strip(), parts


BATCH = 3  # steps in one answer: a long lesson is written in short calls
THINK = 2500  # the most tokens the check and the writer may think: with only "low" one in four answers was never written


def mistakes(prompt):
    """What is wrong with a step, in words, or ''. Only looking, without repairing, finds twice as many mistakes."""
    try:
        return lesson.found(ask(prompt, think=THINK, tokens=9000, timeout=60, job="checker"))
    except Oops as e:
        if e.code != 502:
            raise
    return lesson.found(ask(prompt, think=False, tokens=2000, timeout=40, job="checker"))


def doubt(step):
    """The check for DeepAI Code, where the big one above thinks for 20 minutes and never answers: the question alone, without the marked answer."""
    c = step.get("check")
    if not c:
        return ""
    d = ask("A learner just read this:\n" + "\n".join(str(step[f]) for f in ("say", "do") if step.get(f)) + f"\n\nQuestion: {c['q']}\n" + "\n".join(f"{i}: {o}" for i, o in enumerate(c["options"]))
            + '\n\nJSON: {"right": the number of the right option, "also": the number of another option that is just as right, or -1}', think=False, tokens=2000, timeout=60)
    right, also = d.get("right"), d.get("also")
    if right != c["answer"] and right in range(len(c["options"])):
        return f'"check": the marked answer is "{c["options"][c["answer"]]}", but "{c["options"][right]}" looks right'
    return f'"check": "{c["options"][also]}" looks just as right as the marked answer' if also in range(len(c["options"])) and also != c["answer"] else ""


def quiz(step, route, wrong=""):
    """The question for a step that came without one, in its own small call: Claude Haiku in DeepAI Code loses itself when it writes both at once. None when no good one came."""
    said = "\n".join([step["title"], *(step[f] for f in ("say", "do") if step.get(f)), *step.get("lines", [])])
    if step.get("tool"):
        said += "\nOn the screen: " + json.dumps(step["tool"], ensure_ascii=False)[:1500]
    prompt = f"""Write one question for a learner ({route["level"]}) who just did this step of a lesson:
<step>
{said}
</step>
It asks what happens, what to do or what goes wrong in one small new case that the step does not mention, so they have to use the idea and not repeat a sentence. The words above, or plain common knowledge, make exactly one answer right. All the case needs is in the question: they see no picture now. The three wrong answers are mistakes that learners really make, about as long as the right one. Take the first good question.{" An earlier try was wrong: " + wrong if wrong else ""}
JSON: {{"q": "the question, 1 or 2 short sentences", "right": "the right answer, a few words", "why": "why it is right, one short sentence", "wrong": [{{"answer": "a wrong answer, a few words", "because": "what is wrong with it, one short sentence that does not give the right answer away"}}, and two more]}}"""
    for _ in range(2):
        try:
            d = ask(prompt, think=False, tokens=2000, timeout=60, coach=lesson.SMALL["coach"])
            bad = d["wrong"][:3]
            return clean_check({"q": d["q"], "options": [d["right"], *(w["answer"] for w in bad)], "answer": 0, "why": d["why"], "nope": ["", *(w.get("because") for w in bad)]})
        except (Oops, KeyError, TypeError, ValueError, AttributeError) as e:
            print("no question came:", type(e).__name__, e, file=sys.stderr, flush=True)
    return None


def outline(prompt, need=3):
    """A better plan for the steps after the first, or [] when none came: then the writer has its own."""
    try:
        return lesson.planned(ask(prompt, think=THINK, tokens=9000, timeout=35, job="checker"), need)
    except Oops as e:
        print("no plan was made:", e, file=sys.stderr, flush=True)
        return []


def look_again(prompt):
    """The strict check of a step. When thinking takes all the room, or the repaired step is missing, it is asked once more without."""
    try:
        d = ask(prompt, think=THINK, tokens=9000, timeout=60, job="checker")
        if not d.get("wrong") or isinstance(d.get("new"), dict):
            return d
    except Oops as e:
        if e.code != 502:
            raise
    return ask(prompt, think=False, tokens=5000, timeout=40, job="checker")


def mend(b):
    """The page ran the practice tool of a step for real and it did not hold up: the step comes back repaired. {step, why, plan}"""
    route = lesson.clean_route(b.get("plan") if isinstance(b.get("plan"), dict) else {}, str(b.get("lesson") or "")[:100])
    try:
        step = clean_step(b["step"], route["style"], later=True)
    except (KeyError, TypeError, ValueError, AttributeError):
        raise Oops("I need a whole step to repair.", 400) from None
    why = words(b.get("why"), 600)
    facts = lesson.strategy_facts(route, OPENINGS, route["goal"])
    known = f"the page ran the practice tool and it failed: {why}"
    try:
        new = clean_step(look_again(lesson.check_prompt(route, facts, [step], 0, known))["new"], route["style"], later="check" not in step)
    except (KeyError, TypeError, ValueError, AttributeError):
        raise Oops("I could not repair that step.") from None
    if wrong := lesson.problem(new, route["kind"], route["style"]):
        raise Oops("I could not repair that step: " + wrong[:200])
    return {"step": new}


def lesson_parts(b):
    """Makes a lesson and gives every part the moment it is there: ("stage" | "plan" | "title" | "step" | "done" | "fix", data)."""
    begin = time.monotonic()
    yield "stage", {"now": "read"}
    w, source, parts = wish(b)
    r, deepai = {}, provider.active()["preset"] == "deepai"
    sort, voice = (lesson.small_route, {"coach": lesson.SMALL["coach"]}) if deepai else (lesson.route_prompt, {})
    if deepai and not (source or parts or w["practice"] or w["how"]):
        r = lesson.ready_route(w["topic"], w["level"], w["notes"]) or {}
    for _ in range(0 if r else 2):  # now and then the answer is garbled, and a wrong kind gives the wrong tools
        try:
            r = ask(sort(w["topic"], w["level"], w["notes"], w["learner"], bool(source or parts)), think=False, tokens=700, timeout=25, **voice)
        except Oops as e:
            if e.code != 502 or e.status:
                raise
        if r.get("kind") in lesson.KINDS:
            break  # else: the lesson can still be made from the words themselves
    route = {**lesson.clean_route(r, w["topic"], w["level"]), "style": w["style"]}
    style = w["style"]
    if w["practice"]:
        route["named"] = ""
    if w["notes"] and route["notes_are"] in ("material", "both") and len(w["notes"]) > (0 if route["notes_are"] == "material" else 600):
        source = (w["notes"] + "\n\n" + source).strip()
    facts = None if w["how"] else lesson.strategy_facts(route, OPENINGS, w["topic"], w["notes"][:3000])
    project = facts.get("project") if facts else None
    route = lesson.settle(route, project, w["topic"], own=bool(w["practice"] or w["how"] or source or parts))
    total = route["total"]
    small = deepai and bool(style) and not (w["practice"] or w["how"] or source or parts)
    route["later"] = deepai and bool(style) and "check" in lesson.STYLES[style]["fields"] and not route["asked"]
    asks = project["asks"] if small and project and project.get("asks") and route["stages"] == project["parts"] and route["later"] else []  # questions that are ready
    yield "plan", {k: route[k] for k in ("kind", "level", "goal", "knows", "named", "hello")}
    if w["how"]:  # the learner told Alien how the trick goes
        facts = {"state": "told", "words": w["how"]}
    elif not facts and (route["kind"] == "physical" or route["named"] and route["kind"] in ("creative", "music")) and not w["practice"] and not source and not parts:
        yield "stage", {"now": "search", "named": route["named"] or route["hobby"]}
        facts = lesson.find_videos(route)
        if facts["state"] == "found" and "words" not in facts:
            yield "stage", {"now": "watch", "named": route["named"], "video": facts["video"]}
            facts = lesson.read_videos(route, facts)
        elif facts.get("maybe"):  # the titles do not settle it: the AI chooses, and then the lesson has real words to stand on
            try:
                facts = lesson.chosen(route, facts, ask(lesson.choose_prompt(route, facts), think=False, tokens=200, timeout=12))
            except Oops as e:
                print("no tutorial was chosen:", e, file=sys.stderr, flush=True)
        yield "facts", {"state": facts["state"] if route["named"] else "found" if facts.get("video") else "", "named": route["named"], "skill": facts.get("skill", ""), **({"video": facts["video"], "used": bool(facts.get("words"))} if facts.get("video") else {})}
    yield "stage", {"now": "write"}
    pool, checks, steps, can, tongue = ThreadPoolExecutor(5), {}, [], [], None

    def check(steps, i):
        """A second, slower look at one step while the learner is busy. It finds what a fast writer gets wrong."""
        step, why = steps[i], ""
        try:
            for _ in range(2):
                known = lesson.problem(step, route["kind"], style) or lesson.stranger(step, facts) or (not why and lesson.repeated(step, steps[:i])) or ""
                if not known and not why and not ((route["asked"] or asks) and deepai):  # nothing to doubt: that question is from projects.py
                    known = doubt(step) if deepai else mistakes(lesson.find_prompt(route, facts, [*steps[:i], step], i))
                if not known:
                    break
                if route["later"] and known.startswith('"check"'):  # only the question is wrong
                    if new := quiz(step, route, known):
                        step, why = {**step, "check": new}, "The question of this step had a mistake."
                    continue
                d = look_again(lesson.check_prompt(route, facts, [*steps[:i], step], i, known))
                if not d.get("wrong"):
                    break
                new = clean_step(d["new"], style, shown(i), route["later"])
                if step.get("check"):
                    new.setdefault("check", step["check"])
                step, why = lesson.set_board(new, facts), why or words(d.get("why"), 200)
            return {"i": i, "step": step, "why": why} if why and not lesson.problem(step, route["kind"], style) else None
        except (Oops, KeyError, TypeError, ValueError, AttributeError) as e:
            print(f"step {i} was not checked: {type(e).__name__} {e}", file=sys.stderr, flush=True)
            return None

    def shown(i):
        return route["shows"][i] if i < len(route["shows"]) else {}

    def write(think, most, **more):
        """Asks for steps and gives each one when it is complete, then what else the answer said."""
        prompt, got = lesson.small_prompt(w, route, facts, steps) if small else lesson.lesson_prompt(w, route, facts, source, bool(parts), most=most, **more), lesson.Parts()
        for piece in ask_live([{"type": "text", "text": prompt}, *parts] if parts else prompt, think, 9000 if think else 6000, 50 if think else 60, **(voice if small else {})):
            for s in got.feed(piece):
                try:
                    s = lesson.set_board(clean_step(s, style, shown(len(steps)), route["later"]), facts)
                    if route["later"] and (c := clean_check(asks[len(steps)]["check"]) if len(steps) < len(asks) else quiz(s, route)):
                        s["check"] = c
                except (KeyError, TypeError, ValueError) as e:
                    print("a step was left out:", type(e).__name__, e, "| fields:", list(s) if isinstance(s, dict) else type(s).__name__, file=sys.stderr, flush=True)
                    continue
                if len(steps) < most:
                    steps.append(s)
                    yield got
        try:
            whole.update(provider.parse(got.text))
        except ValueError:
            print(f"an answer was not whole: {len(got.text)} letters, it ends with {got.text[-80:]!r}", file=sys.stderr, flush=True)

    def added():
        i = len(steps) - 1
        checks[i] = pool.submit(check, list(steps), i)
        return "step", {"i": i, "step": steps[i]}

    whole = {}
    for attempt in range(3):  # step 1, fast
        for got in write(False, 1):
            tongue = clean_tongue(got.tongue())
            name = got.title()
            if steps and name.strip().lower() == str(steps[0].get("title") or "").strip().lower():
                name = ""  # that names only the first step, not the lesson
            yield "title", {"title": str(name or w["topic"] or route["goal"])[:80], "kind": route["kind"], "level": route["level"], "count": total, **({"style": style} if style else {}), **({"tongue": tongue} if tongue else {}), "seconds": round(time.monotonic() - begin, 1)}
            yield added()
        if steps:
            break
        if attempt == 2:
            raise Oops("That lesson came out weird. Try again, or say the topic another way.")
    plan = [p.strip()[:300] for p in whole.get("plan") or [] if isinstance(p, str) and p.strip()][:total - 1] if isinstance(whole.get("plan"), list) else []
    if route["shows"]:
        plan = lesson.ready_plan(route)
    elif not small and not w["practice"] and not source and not parts and (not style or lesson.STYLES[style]["plan"]):  # with their own material the plan is the material
        plan = outline(lesson.plan_prompt(route, facts, w["notes"], steps[0]), total - 1) or plan
    failed, batch = 0, 1 if deepai else BATCH  # Haiku there loses itself in thoughts about three steps, never about one
    while len(steps) < total and failed < 3:  # the others, a few at a time, with time to think, unless every stage is known. What is still missing is asked for again without it
        upto = min(total, len(steps) + batch)
        try:
            for got in write(False if failed or route["shows"] or small else THINK, upto, had=list(steps), plan=plan):
                yield added()
        except Oops as e:
            print("the other steps:", e, file=sys.stderr, flush=True)
            if failed and len(steps) == 1:
                raise
        failed += len(steps) < upto
    if isinstance(whole.get("can"), list):
        can = [c.strip()[:140] for c in whole["can"] if isinstance(c, str) and c.strip()][:3]
    more = clean_tongue(whole.get("tongue"))
    tongue = clean_tongue({"lang": tongue["lang"], "words": [*tongue["words"], *more["words"]]}) if tongue and more else tongue or more
    rules = [x.strip()[:140] for x in whole["rules"] if isinstance(x, str) and x.strip()][:3] if style == "hands" and isinstance(whole.get("rules"), list) else []
    yield "done", {"can": can or [re.sub("^(to )?be able to ", "", route["goal"], flags=re.I)[:140]], **({"rules": rules} if rules else {}), **({"tongue": tongue} if tongue else {}), "seconds": round(time.monotonic() - begin, 1)}
    pool.shutdown(wait=False)
    for f in as_completed(checks.values()):
        if f.result():
            yield "fix", f.result()


def make_lesson(b):
    """The whole lesson at once, for a page that can't read it part by part."""
    out = {"steps": []}
    for name, d in lesson_parts(b):
        if name == "title":
            out.update({k: d[k] for k in ("title", "kind", "level", "style") if k in d})
        elif name == "step":
            out["steps"].append(d["step"])
        elif name == "done":
            out.update({k: d[k] for k in ("can", "rules", "tongue") if k in d})
            return out


def context(b):
    step = b.get("step") or {}
    keep = {k: str(step.get(k, ""))[:900] for k in ("title", "say", "do", *WAYS)}
    if isinstance(step.get("lines"), list):  # an audio step says it all in its lines
        keep["say"] = " ".join(map(str, step["lines"]))[:900]
    extra = str(b.get("extra") or "")[:1500]
    return f"Lesson: {str(b.get('lesson', ''))[:120]}\nThis step: {json.dumps(keep, ensure_ascii=False)}\n{extra}"


CUBE_RULE = "If this is about a Rubik's cube: never invent an algorithm. Only use moves that are written in this step."


PEN = f"""Draw it as ONE SVG on a canvas of {drawing.W} wide and {drawing.H} high (viewBox="0 0 {drawing.W} {drawing.H}"). The paper is already there: cream, {drawing.PAPER}.
How to draw:
- A real picture first: the actual things, big, recognised at once. Never text art, never only boxes with words.
- You have stickers: a clean ready-made picture for every emoji up to Unicode 17. Use one for each real thing that has an emoji (mouth, lungs, animal, tool, instrument, food, person, planet...). It looks far better than your own shapes. Newer ones you may not know: 🪊 trombone, 🪉 harp, 🪏 shovel, 🫆 fingerprint, 🫍 orca. Write <sticker e='👄' x='60' y='180' size='200'/> where x and y are the top left corner. Add flip='1' to mirror it left to right. Three extra ones: e='trombone-side' (use it whenever lips, air or sound matter: the emoji hides its mouthpiece), e='closed-lips' (a mouth that is shut; the emoji mouth is OPEN) and e='face' (a front face with closed lips and flat cheeks). Never use an emoji for a thing it does not show (a look-alike such as another instrument, animal or tool is a different thing: draw it instead), or one that shows a wrong fact.
{drawing.facts()}
- Draw with shapes only what has no sticker, and the parts that explain: arrows, waves, a cut-open view, highlights, zoom circles. Your shapes go on top of or beside the stickers.
- Arrows are ready-made too: <arrow points='120,300 260,300 260,180' color='#2f9bff' width='12'/>. It bends at each point with round corners, and the head is at the last point. Always use it for arrows, never draw your own heads.
- "draw" is a wish list, not an order. Leave out everything that is hard to recognise or that the idea does not need. Two or three big clear things beat six small ones.
- Places are facts. Where each thing sits, which side of a part each tube, wire, arrow or line joins it (top, bottom, left, right), what is inside what and in what order: draw it as the standard textbook picture does, not as is handy for the layout. A body seen from the front has its own left on the RIGHT side of the page. Lay out the real places first, then route arrows around them.
- One idea, not the whole step: skip counts, practice orders and side facts. Show what causes what. Fill the canvas. Leave a free edge of 24.
- Flat bright fills with thick dark outlines: stroke="#0a2100" stroke-width="5". Good colours: #6ce600 green, #ff6b9d pink, #2f9bff blue, #ffc21a yellow, #ff7a1a orange, #ffffff white.
- Name a sticker, a shape (curves too), an arrow or a <g> of shapes with id='horn'. Never put a turn or a scale on it. The named parts are listed above; every sticker also has left, right, top, bottom and center.
- Put lips on a mouthpiece with <sticker e='closed-lips' size='90' touch='horn.mouthpiece'/>: no x or y needed, the computer puts its edge on the part.
- Every label that belongs to a part goes in <label to='horn.bell' x='620' y='120' size='28'>Bell</label>, never in <text>. The computer makes it bold and dark, centres it and draws the thin line to the part (no line when it is within 30); if the text would leave the canvas it moves it inside.
- Use <label> for every label that belongs to a part. Never draw your own leader line. Keep <text> only for plain words with no part.
- An arrow point may be id.part, or id (the side that faces the rest of the arrow), or plain x,y; a named point is moved 14 out from the part, so arrows start and end on free paper.
- 3 to 7 short labels, 1 to 4 words each, font-size 24 or more. If a label has no free spot its line crosses another label: move it with x and y. Text is about 0.58 x font-size wide per letter.
- Leave space between things. Keep one clear reading order, left to right or in a loop.
- When the important part is small or hidden, draw it big, or in a zoom circle beside the whole thing.
- Only these tags: sticker arrow label svg g path rect circle ellipse line polyline polygon text tspan defs marker linearGradient radialGradient stop. Attributes only: no style, class, image, use, comments, or emoji inside text. Never rotate or scale text. Use single quotes for the attributes."""
ROUNDS, PAIR, CLOCK = 3, 3, 150  # three artists at a time, at most three tries each, no new try after this many seconds


def try_draw(prompt, idea, think="low"):
    """One drawing, checked by the computer and then by Alien's own eyes. Gives {svg, alt, wrong, clear}; no wrong means good."""
    out = {"svg": "", "alt": "", "wrong": [], "clear": 0, "source": ""}
    try:
        d = ask(prompt + PEN_SHAPE, think=think, tokens=8000, job="artist")
        out["source"] = str(d.get("svg") or "")
        out["alt"], root = words(d.get("alt"), 300), drawing.clean(re.sub(r"<!--.*?-->", "", out["source"], flags=re.S))  # a comment is no reason to throw a drawing away
        out["svg"], out["wrong"] = drawing.text(root), drawing.problems(root)
        png = drawing.picture(out["svg"])
        if out["wrong"]:
            return out
        look_at = [{"type": "text", "text": EYES.replace("STEP_HERE", idea) + drawing.facts(out["source"])},
                   {"type": "image_url", "image_url": {"url": "data:image/png;base64," + base64.b64encode(png).decode()}}]
        try:
            v = ask(look_at, think="low", tokens=6000, job="eyes")
        except Oops as e:  # the check could not be read: the drawing may be fine, so look once more
            if e.code != 502:
                raise
            v = ask(look_at, think="low", tokens=6000, job="eyes")
        clear = v.get("clear")
        out["clear"] = clear if isinstance(clear, (int, float)) and not isinstance(clear, bool) else 0
        found = v.get("problems") if isinstance(v.get("problems"), list) else []
        if v.get("ok") is not True or out["clear"] < 8:
            out["wrong"] = [str(p)[:300] for p in found if str(p).strip()][:8] or ["A beginner can not tell what it shows. Make the main thing bigger and clearer."]
    except ValueError as e:
        out["wrong"] = [str(e)]
    except RuntimeError as e:
        print("drawing check failed:", e, file=sys.stderr, flush=True)
        raise Oops("I can't check my drawings on this computer, so I won't show one.", 501)
    except Oops as e:
        if e.code != 502:  # no key, no money left or too many questions: trying again does not help
            raise
        out["wrong"] = ["The answer could not be read. Send valid JSON."]
    return out


PEN_SHAPE = """JSON: {"alt": "one sentence that says what the picture shows", "svg": "<svg ...>...</svg>"}"""
EYES = """You are now a strict picture checker, not the artist. This drawing should teach the main idea here:
STEP_HERE
First write down what you really see: every thing, every arrow and every label. Do not guess from the step.
Then, for every place where one thing joins, enters, leaves, holds or sits beside another, write in "places" two things: what the drawing shows (which side: top, bottom, left of the page, right of the page) and what the standard textbook picture of the real thing shows. Recall the textbook one from your own knowledge, not from the drawing. Seen from the front, a body's own left is on the right side of the page. Any difference is a problem, even if every label is right and the arrows run in the right order.
Then check:
1. Does a beginner know at once what each main thing is? A strange blob is a problem. So is a look-alike: a picture of a different instrument, animal, tool or part than its label says.
2. Is every label readable, not cut off, and not covered by a line, a shape or another label? Check each label in turn: a label with a line, tube or edge running through or behind its letters is a problem.
3. Does every label belong to the right part, and does every arrow go the right way between the right things?
4. Is everything in it true, places and connections included, and does it explain the main idea, not only decorate it? One picture can not say everything: a missing detail is NOT a problem. Something wrong or misleading is.
"ok" is true only if all four are yes and no place differs. "clear" is how well a beginner gets the idea from the picture alone, 1 to 10. List only problems that would confuse or mislead a beginner. No matters of taste. Emoji-style things and instruments are ready-made pictures and are right as they are: never ask to redraw one or to change its shape. Judge only what is said about it and what joins it where.
JSON: {"see": "...", "places": ["drawn: ... / textbook: ... / same or different"], "problems": ["each real problem, with what to change"], "clear": 1, "ok": true or false}"""


def draw(b):
    """Draw the step, look at the drawings, and fix them until one is right. Never shows one that failed."""
    if not str((b.get("step") or {}).get("say") or "").strip():
        raise Oops("I need a step to draw.", 400)
    base = f"""{context(b)}
Make the picture that teaches this step to someone who has never seen it. "draw" above says what to show. If it is text art, ignore how it looks and draw its idea properly.
{PEN}
"""
    # The checker gets the idea only. With the whole step it asks for every practice detail in one picture.
    idea = f"{str(b['step'].get('title', ''))[:60]}: {str(b['step']['say'])[:900]}"
    begin, done = time.monotonic(), threading.Event()

    def artist(think):
        """Draws, hears what was wrong and draws again, never waiting for the other artists."""
        best = None
        for turn in range(ROUNDS):
            if done.is_set() or (turn and time.monotonic() - begin > CLOCK):
                break
            prompt = base
            if turn and turn == ROUNDS - 1:  # patching did not work: start again, smaller
                prompt += "Earlier drawings were too crowded or unclear. Start fresh with the simplest picture that still shows the idea: at most 3 big things, at most 4 labels, stickers wherever you can. These things went wrong before:\n- " + "\n- ".join(best["wrong"] if best else ["it could not be read"]) + "\n"
            elif best:
                prompt += "Your last drawing:\n" + best["source"][:14000] + "\nIt was checked and these things are wrong. Fix every one, and keep what was good:\n- " + "\n- ".join(best["wrong"]) + "\n"
            m = try_draw(prompt, idea, think)
            print(f"drawing round {turn + 1}, {time.monotonic() - begin:.0f} s: clear {m['clear']}, wrong {m['wrong']}", file=sys.stderr, flush=True)
            if not m["wrong"]:
                return {"svg": m["svg"], "alt": m["alt"], "rounds": turn + 1}
            best = m if m["source"] else best

    pool, refused = ThreadPoolExecutor(PAIR), None
    try:
        # One draws without thinking: a few seconds a try, good enough for plain subjects. The others think.
        for f in as_completed([pool.submit(artist, "low" if i else False) for i in range(PAIR)]):
            try:
                if made := f.result():  # the first one that passes wins, nobody waits for the others
                    return made
            except Oops as e:  # one artist was refused, often because the others were running: theirs may still pass
                refused = e
    finally:
        done.set()
        pool.shutdown(wait=False, cancel_futures=True)
    if refused:
        raise refused
    raise Oops("I drew it, looked at it, and it was not good enough to teach you. So I won't show it.")


def light(b):
    """How DeepAI Code gets a question about one step: no thinking, few rules, or it thinks for minutes. All others get what they always got."""
    return {"think": False, "coach": lesson.SMALL["coach"], "soon": 100} if provider.active()["preset"] == "deepai" else {}


def cube_rule(b):
    return CUBE_RULE if not light(b) or "cube" in context(b).lower() else ""


def answer(b):
    q = str(b.get("question") or "").strip()[:1500]
    if not q:
        raise Oops("Ask me something first!", 400)
    try:
        truth = lesson.board(b.get("step") or {})[1]  # where every piece stands, worked out by the rules and not by the AI
    except (AttributeError, KeyError, TypeError, ValueError, IndexError):
        truth = ""
    chords = chordrules.facts(f"{context(b)}\n{q}")
    prompt = f"""{context(b)}
{f"The board of this step. The rules of chess, by a computer, so this is true: {truth}" if truth else ""}{chords}
The learner is on this step and asks: {q}
Answer the actual question first, then give one tiny thing to try. At most 70 words. {cube_rule(b)}
If you do not know, say so. JSON: {{"say": "..."}}"""
    begin, say = time.monotonic(), ""
    for again in (False, True):
        try:
            say = words(ask(prompt, **{**light(b), **({"soon": 100 - int(time.monotonic() - begin)} if again and light(b) else {})})["say"])
            bad = hollow(say, q) or ("it gives a chord wrong notes" if chordrules.right(say) != say else "")
        except (KeyError, TypeError, ValueError):
            say, bad = "", "it had no answer in \"say\""
        except Oops:
            if not say:
                raise
            break  # the first answer only had a wrong chord, and that is put right below
        if not bad:
            return {"say": say}
        if again or time.monotonic() - begin > 40:
            break
        prompt += f"\nAn earlier try was no good: {bad}. Do better."
    if hollow(say, q):
        raise Oops("My brain scrambled that answer. Try again.")
    return {"say": chordrules.right(say)}


def hollow(say, q):
    """Why these words are no answer, or ""."""
    said = re.findall(r"\w+", say.lower())
    if not said:
        return "it was empty"
    if said == re.findall(r"\w+", q.lower()):
        return "it only said the question again"
    if len(said) >= 12 and len(set(said)) < len(said) / 4:
        return "it said the same words again and again"
    return ""


def fix(b):
    """A wrong answer becomes one new step, made for that exact mix-up."""
    step = b.get("step") or {}
    c, style = step.get("check") or {}, lesson.style_of(step)
    prompt = f"""{context(b)}
The learner answered this question wrong.
Question: {str(c.get("q", ""))[:300]}
They picked: {str(b.get("picked") or "")[:160]}
Right answer: {str(b.get("right") or "")[:160]}
About them: {str(b.get("learner") or "nothing yet")[:1500]}
Work out the most likely wrong idea behind that pick. Write ONE small new step that fixes exactly that idea from a fresh angle, not the same words again. "say" starts by showing why that pick is tempting, kindly.
"do" and the new check question practise the exact skill of the missed question with other numbers, words or cases: the same kind of problem with the same difficulty, never a simpler kind that skips the hard part. If the missed question joins two things that differ, the new ones must differ in the same way. The new question tests that same skill.
State no new fact you are not sure of; if you calculate, work it out twice. Check every position twice. {cube_rule(b)}
JSON shape of the step: {lesson.step_shape(step.get("kind"), style)}"""
    for attempt in range(2):
        try:
            return clean_step(ask(prompt, **light(b)), style)
        except (KeyError, TypeError, ValueError):
            if attempt:
                raise Oops("My new idea came out weird.")


def teach_back(b):
    """The learner explains the step to Alien."""
    text = str(b.get("text") or "").strip()[:3000]
    if not text:
        raise Oops("Explain it to me first!", 400)
    d = ask(f"""{context(b)}
Now the learner is the teacher. They explain this step to you, in their own words:
<explanation>
{text}
</explanation>
Judge the idea, not the spelling or the style. First say the best thing they got right, naming it. Then, if something is wrong or missing, ask ONE curious question that leads them to it. Do not give the answer. If it is right and complete, say so. {cube_rule(b)}
JSON: {{"verdict": "yes" | "not_yet", "say": "at most 55 words"}}""", **light(b))
    try:
        if d["verdict"] not in ("yes", "not_yet"):
            raise ValueError
        return {"verdict": d["verdict"], "say": words(d["say"])}
    except (KeyError, ValueError):
        raise Oops("My brain scrambled that. Try again.")


def look(b):
    """Camera check: one photo, or a few frames from a short video, in order."""
    pics = pictures(b.get("images"), 8)
    if not pics:
        raise Oops("I did not get a picture. Try again.", 400)
    kind = "These are frames from one short video, in order." if len(pics) > 1 else "This is one photo."
    d = ask([{"type": "text", "text": f"""{context(b)}
The learner just tried this step and is showing you. {kind} The camera may mirror left and right.
First write what you can really see. Then judge the task in "do".
- "yes" only if the picture clearly shows it is done right.
- "not_yet" only if you can clearly see what is off. Name that one thing and how to fix it.
- "cant_tell" if it is blurry, hidden, too far away, or the task cannot be judged from a picture. Say what to show instead.
Never say where a hidden side or part is, and never praise something you cannot see.
Do not comment on the person's looks. {CUBE_RULE}
JSON: {{"see": "...", "verdict": "yes" | "not_yet" | "cant_tell", "say": "what Alien says, at most 45 words"}}"""}, *pics])
    try:
        verdict = d["verdict"]
        if verdict not in ("yes", "not_yet", "cant_tell"):
            raise ValueError
        return {"verdict": verdict, "say": words(d["say"]), "see": words(d["see"])}
    except (KeyError, ValueError):
        raise Oops("I could not read that picture. Try again.")


def voice_state():
    return {"engine": all(p.exists() for p in QWEN.values()), "mine": (MINE / "me.wav").exists(), "script": SCRIPT, "ownWords": True, "alien": PIPER.exists()}


def set_voice(b):
    """Save or delete the learner's own voice recording."""
    if b.get("delete") is True:
        shutil.rmtree(MINE, ignore_errors=True)
        shutil.rmtree(CACHE / "mine", ignore_errors=True)
        return voice_state()
    # The voice engine needs the exact words of the recording.
    words = " ".join(str(b.get("text") or "").split())
    if not 5 <= len(words.split()) or len(words) > 1000:
        raise Oops("Put the words you said in the box. At least 5 words.", 400)
    try:
        raw = base64.b64decode(str(b.get("wav") or ""), validate=True)
        with wave.open(io.BytesIO(raw)) as w:
            good = (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (1, 2, 24000)
            seconds = w.getnframes() / w.getframerate()
    except (ValueError, wave.Error, EOFError):
        raise Oops("I could not read that recording. Try again.", 400)
    if not good or not 6 <= seconds <= 45:
        raise Oops("That recording has to be 6 to 45 seconds long. Go again!", 400)
    MINE.mkdir(parents=True, exist_ok=True, mode=0o700)
    if (MINE / "me.wav").exists():  # a new recording never destroys the old one
        old = time.strftime("old-%Y%m%d-%H%M%S")
        for end in (".wav", ".txt"):
            if (MINE / ("me" + end)).exists():
                (MINE / ("me" + end)).replace(MINE / (old + end))
    for name, data in (("me.txt", words.encode()), ("me.wav", raw)):
        tmp = MINE / (name + ".tmp")
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
            f.write(data)
        tmp.replace(MINE / name)
    shutil.rmtree(CACHE / "mine", ignore_errors=True)
    return voice_state()


def my_speech(text):
    """WAV of the line in the learner's own voice, or None when that can't work right now."""
    state = voice_state()
    if not (state["engine"] and state["mine"]):
        return None
    ref = MINE / "me.wav"
    path = CACHE / "mine" / (hashlib.sha256(ref.read_bytes() + (MINE / "me.txt").read_bytes() + text.encode()).hexdigest()[:32] + ".wav")
    with one_voice:
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            tmp = path.with_suffix(".tmp")
            try:
                # 12.5 frames make one second. The cap stops a line that never ends.
                subprocess.run([QWEN["tool"], "--model", QWEN["model"], "--codec", QWEN["codec"], "--ref-wav", ref, "--ref-text", MINE / "me.txt",
                                "--lang", "English", "--seed", "7", "--max-new", str(min(2000, 80 + int(len(text) * 1.4))), "-o", tmp],
                               input=text.encode(), capture_output=True, timeout=60, check=True)
                tmp.replace(path)
            except (OSError, subprocess.SubprocessError) as e:
                tmp.unlink(missing_ok=True)
                print("own voice failed:", type(e).__name__, file=sys.stderr, flush=True)
                return None
    return path.read_bytes()


# Real speakers for the lines a learner repeats. Alien's own voice has an accent in every language but English.
SPEAKERS = {"es-MX": "Jorge", "es-ES": "Alvaro", "fr-FR": "Henri", "de-DE": "Conrad", "it-IT": "Diego", "pt-BR": "Antonio", "pt-PT": "Duarte", "ja-JP": "Keita", "ko-KR": "InJoon", "zh-CN": "Yunxi",
            "nl-NL": "Maarten", "pl-PL": "Marek", "ru-RU": "Dmitry", "uk-UA": "Ostap", "sv-SE": "Mattias", "tr-TR": "Ahmet", "hi-IN": "Madhur", "ar-EG": "Shakir", "el-GR": "Nestoras", "vi-VN": "NamMinh", "id-ID": "Ardi", "fil-PH": "Angelo"}


def native(text, lang):
    """One line in the voice of a speaker of that language, by Microsoft."""
    import edge_tts
    text, code = str(text or "").strip()[:300], str(lang or "").replace("_", "-").lower()
    known = next((k for k in SPEAKERS if k.lower() == code), None) or next((k for k in SPEAKERS if k.split("-")[0] == code.split("-")[0]), None)
    if not text or not known:
        raise Oops("I have no speaker for that language.", 400)
    voice = f"{known}-{SPEAKERS[known]}Neural"
    path = CACHE / (hashlib.sha256(f"{voice}|{text}".encode()).hexdigest()[:32] + ".mp3")
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(f".{threading.get_ident()}.tmp")
        try:
            asyncio.run(asyncio.wait_for(edge_tts.Communicate(text, voice, rate="-8%").save(str(tmp)), 15))
            tmp.replace(path)
        except Exception:
            tmp.unlink(missing_ok=True)
            raise Oops("That speaker is offline.")
    return path.read_bytes(), "audio/mpeg"


def speech(text, mine=False, tongue=None):
    """Alien talking: the fast space alien voice, or the learner's own slow one if they picked it. Microsoft's voice is the backup."""
    import edge_tts
    # A cube move like R' is said "R tick", the words the lessons explain. Not the l in a word like l'eau.
    text = re.sub(r"\b([RLUDFBMrl])'(?![^\W\d_])", r"\1 tick", str(text))[:1200].strip()
    # Say shouted words as words. Short ones like DNA and USA stay as letters.
    text = re.sub(r"\b(?:[A-Z]{4,}|YES|YOU|NOT|ANY|ALL|NOW|TWO|ONE|BIG|GO|NO|DO|IT|THE)\b", lambda m: m[0].capitalize(), text)
    if not text:
        raise Oops("Nothing to say.", 400)
    if mine and (own := my_speech(text)):
        return own, "audio/wav"
    if PIPER.exists():
        try:
            return alien_voice.say(PIPER, text, tongue=clean_tongue(tongue)), "audio/wav"
        except Exception as e:
            print("alien voice failed:", type(e).__name__, e, file=sys.stderr, flush=True)
    path = CACHE / (hashlib.sha256(f"{VOICE}|1|{text}{json.dumps(clean_tongue(tongue), sort_keys=True) if tongue else ''}".encode()).hexdigest()[:32] + ".mp3")
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(f".{threading.get_ident()}.tmp")
        try:
            asyncio.run(asyncio.wait_for(edge_tts.Communicate(text, VOICE, rate="+14%", pitch="+18Hz", volume="+0%").save(str(tmp)), 25))
            tmp.replace(path)
        except Exception:
            tmp.unlink(missing_ok=True)
            raise Oops("My voice is offline.")
    return path.read_bytes(), "audio/mpeg"


def set_key(b):
    key = str(b.get("key") or "").strip()
    if not re.fullmatch(r"[\x21-\x7e]{10,300}", key):
        raise Oops("That does not look like a key. Copy it again from ai.hackclub.com.", 400)
    ask('Reply with {"ok": true}', think=False, key=key, tokens=50, timeout=30)
    save_key(key)
    provider.use("hackclub")
    return {"ok": True}


def test_provider(p):
    """A tiny real question. A vision model of its own gets a tiny picture too."""
    ask('Reply with {"ok": true}', think=False, tokens=1000, timeout=40, prov=p)
    if p["vision"] != p["model"]:
        try:
            ask([{"type": "text", "text": 'Reply with {"ok": true}'}, {"type": "image_url", "image_url": {"url": DOT}}], think=False, tokens=1000, timeout=40, prov=p)
        except Oops as e:
            raise Oops(f"The vision model did not work. {e}", e.code, field="vision")
    if p["checker"] != p["model"]:
        try:
            ask('Reply with {"ok": true}', think=False, tokens=1000, timeout=40, prov=p, job="checker")
        except Oops as e:
            raise Oops(f"The model that checks did not work. {e}", e.code, field="checker")


def set_provider(b):
    provider.save(b, test_provider)
    return provider.state()


def use_provider(b):
    provider.use(str(b.get("id") or ""))
    return provider.state()


def remove_provider(b):
    provider.remove(str(b.get("id") or ""))
    return provider.state()


def status():
    p = provider.active()
    return {"app": "alien-learning", "key": provider.ready(p), "model": p["model"], "voice": voice_state(),
            "ai": {"name": p["name"], "model": p["model"], "vision": p["vision"]}}


ROUTES = {"/api/lesson": make_lesson, "/api/ask": answer, "/api/fix": fix, "/api/mend": mend, "/api/teach": teach_back, "/api/look": look, "/api/draw": draw, "/api/key": set_key, "/api/voice": set_voice,
          "/api/provider": set_provider, "/api/provider/use": use_provider, "/api/provider/remove": remove_provider,
          "/api/provider/models": lambda b: {"models": provider.models(b)},
          "/api/coach/plan": lambda b: coach.plan(b, ask), "/api/coach/look": lambda b: coach.look(b, ask)}


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".task": "application/octet-stream", ".woff2": "font/woff2"}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT / "app"), **k)

    def log_message(self, *a):
        pass

    def translate_path(self, path):
        path = path.split("?")[0].split("#")[0]
        if path.startswith("/vision/"):
            name = path.removeprefix("/vision/")
            return str(ENGINE / "vision" / (name if name in VISION else "not-served"))
        return super().translate_path(path)

    def do_HEAD(self):
        if not self.local():
            return self.reply(403, {"error": "Not allowed."})
        super().do_HEAD()

    def local(self):
        """Only pages from this app on this PC may talk to the server."""
        hosts = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (origin is None or origin.removeprefix("http://") in hosts)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        # By the file that is served, so no other spelling of its path gets the softer rules.
        self.send_header("Content-Security-Policy", CAGES.get(self.translate_path(getattr(self, "path", "/")), CSP))
        super().end_headers()

    def reply(self, code, body, kind="application/json"):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def live(self, parts):
        """One JSON line per part. Leaving the page ends the work."""
        first = next(parts)
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.end_headers()

        def line(name, d):
            self.wfile.write(json.dumps({"part": name, **d}).encode() + b"\n")
            self.wfile.flush()
        try:
            line(*first)
            for part in parts:
                line(*part)
        except (BrokenPipeError, ConnectionResetError):
            parts.close()
        except Oops as e:
            line("error", {"error": str(e), **e.more})
        except Exception as e:
            print("error:", type(e).__name__, e, file=sys.stderr, flush=True)
            line("error", {"error": "Something broke on my side. Try again."})

    def do_GET(self):
        if not self.local():
            return self.reply(403, {"error": "Not allowed."})
        if self.path == "/api/status":
            return self.reply(200, status())
        if self.path == "/api/provider":
            return self.reply(200, provider.state())
        super().do_GET()

    def do_POST(self):
        self.close_connection = True
        if not self.local() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.reply(403, {"error": "Not allowed."})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if size > MAX_BODY:
                raise Oops("That is too big. Keep files under 25 MB in total.", 413)
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError
            if self.path == "/api/say" and body.get("lang"):
                return self.reply(200, *native(body.get("text"), body["lang"]))
            if self.path == "/api/say":
                return self.reply(200, *speech(body.get("text", ""), body.get("mine") is True, body.get("tongue")))
            if self.path == "/api/lesson" and body.get("live") is True:
                return self.live(lesson_parts(body))
            if self.path not in ROUTES:
                return self.reply(404, {"error": "Nothing here."})
            self.reply(200, ROUTES[self.path](body))
        except Oops as e:
            self.reply(e.code, {"error": str(e), **e.more})
        except (ValueError, AttributeError, TypeError):
            self.reply(400, {"error": "I could not read that."})
        except Exception as e:
            print("error:", type(e).__name__, e, file=sys.stderr, flush=True)
            self.reply(500, {"error": "Something broke on my side. Try again."})


if __name__ == "__main__":
    if PIPER.exists():  # wake the voice up now, so the first line is fast too
        threading.Thread(target=speech, args=("Hi!",), daemon=True).start()
    print(f"Alien Learning: http://localhost:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
