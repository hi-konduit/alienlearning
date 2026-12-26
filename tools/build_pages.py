"""Make the static copy of the page for GitHub Pages: python3 tools/build_pages.py [out]  (default docs/)

It copies app/ with plain relative paths, adds .nojekyll, app/pages.js and a made prompts.js. The prompts come from
server.py and coach.py themselves: their ask() is swapped for one that only keeps the words it is sent, and the
real functions are called with marker words. No real key is read: the config and cache folders are a temp folder.
The result is the same every time it runs. It only empties a folder that has a marker it made itself.
"""
import base64, html, json, os, re, shutil, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
MARK = ".static-copy"  # the marker of a folder this tool made
# The only file types that may be copied into the static copy.
KINDS = {".html", ".js", ".mjs", ".css", ".svg", ".woff2", ".png", ".json", ".wasm", ".task"}
SKIP = {"stage.js",
        "recipes/alien-gambit.js", "recipes/chords.js", "recipes/orbit.js", "sound.js",
        "tools/chess.js", "tools/music.js", "tools/space.js", "tools/paint.js", "tools/flow.js",
        "recipes/music.js", "recipes/cubescan.js"}
META = '<meta http-equiv="Content-Security-Policy" content="{policy}">'
# A page from GitHub Pages cannot call Hack Club: it sends no CORS headers, and their rules say no public proxy.
# So the browser may talk to the AI the learner picks, and nothing else changes.
WIDE = "connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*"
KEEP_PRESETS = ("openrouter", "openai", "other")


def csp(server):
    """The two server.py policies as meta tags. The stage drops 'sandbox': a meta tag can't have it, the frame's sandbox attribute does."""
    main = server.CSP.replace("connect-src 'self' data: blob:", WIDE, 1)
    assert WIDE in main
    stage = server.STAGE_CSP.replace("sandbox allow-scripts; ", "", 1)
    assert stage != server.STAGE_CSP and "sandbox" not in stage
    return main, stage


def stage_page(text, policy):
    """Put the policy at the very top of <head>. Meta tags work even when <meta charset> comes after them."""
    m = re.search(r"<head>\s*", text, re.I)
    assert m, "no <head>"
    return text[:m.end()] + META.format(policy=html.escape(policy, quote=True)) + "\n" + text[m.end():]


def index_page(text):
    """Add prompts.js and pages.js before app.js, and take out the scripts this copy does not have."""
    out = re.sub(r'^[ \t]*<script src="([^"]+)"></script>[ \t]*\n', lambda m: "" if m.group(1) in SKIP else m.group(0), text, flags=re.M)
    assert '<script src="app.js"></script>' in out
    return out.replace('<script src="app.js"></script>', '<script src="prompts.js"></script>\n<script src="pages.js"></script>\n<script src="app.js"></script>')


# Marker words such as @@goal@@: they never come out of a real input, so each one is easy to find in the caught text.
M = "@@%s@@"
BROKEN = {"code": "live.say('@@code@@'); live.more", "error": "@@error@@"}


def caught(server, coach, provider):
    """Run the real functions with ask() swapped for one that only keeps the words it is sent. Gives window.PROMPTS."""
    P, sent = {}, []
    def fake(content, **k):
        sent.append(content)
        return None  # every cleaner rejects it, so a second try sends the same prompt again
    old = server.ask
    server.ask = fake
    def run(fn, b=None):
        sent.clear()
        try: fn(b)
        except Exception: pass  # the answer was nothing; the words sent before it are what we want
        return sent[0]
    text_of = lambda x: x if isinstance(x, str) else x[0]["text"]
    try:
        # ---- server.py ----
        t = text_of(run(server.make_lesson, {"topic": M % "topic"}))
        cut = t.index("Cut the topic down")
        P["LESSON_HEAD"], P["LESSON_TAIL"] = t[:cut], t[cut:]
        t = text_of(run(server.make_lesson, {"topic": M % "topic", "level": M % "level", "learner": M % "learner", "mode": "practice", "notes": M % "notes"}))
        a, b, c = t.index("What the app measured"), t.index("This is PRACTICE"), t.index("The learner gave you")
        P["LESSON_LEARNER"], P["LESSON_PRACTICE"], P["LESSON_MATERIAL"] = t[a:b], t[b:c], t[c:t.index("</material>\n") + len("</material>\n")]
        t = text_of(run(server.make_lesson, {"topic": M % "topic", "notes": M % "notes", "files": [{"name": "a.txt", "data": "data:text/plain;base64," + base64.b64encode((M % "file").encode()).decode()}]}))
        P["LESSON_FILE"] = t[t.index("\n\nFile a.txt:\n@@file@@") + 2:t.index("</material>")]
        P["LESSON_MATERIAL_BARE"] = t[t.index("<material>\n") + len("<material>\n"):t.index("\n</material>") + 1]
        step = {"title": M % "title", "say": M % "say", "do": M % "do", "tiny": M % "tiny", "nickname": M % "nickname", "story": M % "story", "draw": M % "draw"}
        ctx = {"lesson": M % "lesson", "step": step, "extra": M % "extra"}
        t = text_of(run(server.answer, {**ctx, "question": M % "q"}))
        P["CTX"], P["ASK"] = t[:t.index("The learner is on this step")], t[t.index("The learner is on this step"):]
        assert server.context(ctx) in t
        t = text_of(run(server.fix, {**ctx, "step": {**step, "check": {"q": M % "cq"}}, "picked": M % "picked", "right": M % "right", "learner": M % "learner"}))
        P["FIX"] = t[t.index("The learner answered this question wrong"):]
        t = text_of(run(server.teach_back, {**ctx, "text": M % "text"}))
        P["TEACH"] = t[t.index("Now the learner is the teacher"):]
        kind = "These are frames from one short video, in order."
        t = text_of(run(server.look, {**ctx, "images": ["data:image/jpeg;base64,AAAA"]}))
        P["LOOK"], P["LOOK_KINDS"] = t.replace(kind, "@@KIND@@"), [kind, "This is one photo."]
        # ---- coach.py ----
        plan = lambda b: coach.plan(b, server.ask)
        t = run(plan, {"goal": M % "goal", "devices": [{"kind": "mic", "name": M % "device", "state": "ready"}]})
        a, b, c = t.index("A small widget"), t.index("<devices>\n"), t.index("Two examples of good plans")
        P["PLAN_TOP"] = t[a:b] + "@@TOP@@"
        P["PLAN_REST"] = "@@DEVICES@@" + t[b:t.index("\n</devices>\n")] + "\n" + t[t.index("THE EVENTS"):c]
        assert "@@goal@@" in P["PLAN_TOP"] and "@@device@@" in P["PLAN_REST"] and "<devices>" not in P["PLAN_TOP"]
        t = run(plan, {"goal": M % "goal", "devices": [], "learner": M % "learner"})
        P["PLAN_LEARNER"] = t[t.index("About the learner"):t.index("\nTHE EVENTS")]
        t = run(plan, {"goal": M % "goal", "devices": [], "broken": BROKEN})
        P["PLAN_BROKEN"] = t[t.index("\nYour last code"):]
        t = text_of(run(lambda b: coach.look(b, server.ask), {"goal": M % "goal", "step": M % "step", "question": M % "q", "facts": {"k": M % "f"}, "images": ["data:image/jpeg;base64,AAAA"]}))
        P["COACH_LOOK"] = t
    finally:
        server.ask = old
    return {
        **P, "COACH": server.COACH, "STREAMS": {k: list(v) for k, v in coach.STREAMS.items()}, "LIBS": list(coach.LIBS), "CODE": coach.CODE,
        "DOT": server.DOT, "PRESETS": {k: provider.PRESETS[k] for k in KEEP_PRESETS},
    }


def build(out, quiet=False):
    """Make the static copy in out (a Path). Gives the list of files made."""
    out = Path(out)
    # A folder this tool made carries the marker. Anything else that is not empty is refused, never emptied.
    if out.exists():
        if not out.is_dir():
            sys.exit(f"{out} is a file, not a folder.")
        if any(out.iterdir()):
            if not (out / MARK).exists():
                sys.exit(f"{out} is not empty and has no {MARK} marker, so it is not a static copy. I won't empty it.")
            for child in out.iterdir():  # only what this tool makes may be in a marked folder
                if child.is_dir() and not child.is_symlink(): shutil.rmtree(child)
                else: child.unlink()
    out.mkdir(parents=True, exist_ok=True)
    # No real key, config or voice cache is read while the prompts are made.
    with tempfile.TemporaryDirectory() as tmp:
        old = {k: os.environ.get(k) for k in ("ALIEN_CONFIG", "ALIEN_CACHE", "ALIEN_ENGINE")}
        os.environ.update(ALIEN_CONFIG=tmp + "/config", ALIEN_CACHE=tmp + "/cache", ALIEN_ENGINE=tmp + "/engine")
        for k in list(sys.modules):
            if k in ("server", "coach", "provider", "drawing", "alien_voice"): del sys.modules[k]
        try:
            import server, coach, provider
        finally:
            for k, v in old.items():
                if v is None: os.environ.pop(k, None)
                else: os.environ[k] = v
    main, stage = csp(server)
    prompts = caught(server, coach, provider)
    app, src = ROOT / "app", ROOT / "app"
    made = []
    def put(rel, data):
        dest = out / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data if isinstance(data, bytes) else data.encode("utf-8"))
        made.append(rel)
    for f in sorted(src.rglob("*")):
        rel = f.relative_to(src).as_posix()
        if f.is_symlink() or not f.is_file() or f.suffix.lower() not in KINDS or rel in SKIP:
            continue
        data = f.read_bytes()
        if rel == "index.html":
            data = index_page(stage_page(data.decode("utf-8"), main)).encode("utf-8")
        elif rel == "stage.html":
            data = stage_page(data.decode("utf-8"), stage).encode("utf-8")
        put(rel, data)
    put(".nojekyll", "")
    put(MARK, "This folder is made by tools/build_pages.py. Run it again to rebuild.\n")
    put("prompts.js", "// Made by tools/build_pages.py from server.py and coach.py. Do not edit by hand.\nwindow.PROMPTS = " + json.dumps(prompts, ensure_ascii=True) + ";\n")
    if not quiet: print(f"Static copy in {out}: {len(made)} files.")
    return made


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs")
