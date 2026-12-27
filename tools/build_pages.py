"""Makes the copy of the page for GitHub Pages: python3 tools/build_pages.py [folder]   (default: docs/)

It is app/ with app/pages.js in place of the server. The words for the AI come from server.py, coach.py and lesson.py themselves:
their functions run here with markers such as @@topic@@ as the learner's words, and what they would send is kept in
prompts.js. Nothing is sent, and no key or setting of this computer is read. The same files always give the same copy.
"""
import html, json, os, shutil, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARK = ".static-copy"  # only a folder with this file in it is ever emptied
KINDS = {".html", ".js", ".mjs", ".wasm", ".css", ".svg", ".woff2"}
PRESETS = ("openrouter", "openai", "other")  # not Hack Club: it does not answer web pages. app/pages.js says so.
PIC = "data:image/jpeg;base64,AAAA"


def load():
    """server, coach and provider, with empty folders in place of the real settings."""
    names = ("ALIEN_CONFIG", "ALIEN_CACHE", "ALIEN_ENGINE")
    if "server" not in sys.modules:
        with tempfile.TemporaryDirectory() as tmp:
            os.environ.update({n: f"{tmp}/{n}" for n in names})
            sys.path.insert(0, str(ROOT))
            import server  # noqa: F401
    import coach, lesson, provider, server
    return server, coach, provider, lesson


def prompts():
    server, coach, provider, lesson = load()

    def sent(fn, **body):
        """The first words this function would send for this body."""
        got = []

        def catch(content, **k):
            got.append(content if isinstance(content, str) else content[0]["text"])
            raise provider.Oops("caught")
        real, server.ask = server.ask, catch
        try:
            fn(body)
        except provider.Oops:
            pass
        finally:
            server.ask = real
        return got[0]

    def swap(text, old, new):
        assert text.count(old) == 1, f"{old[:60]} is there {text.count(old)} times"
        return text.replace(old, new)

    def added(short, long):
        """(where, what) was put into short to make it long."""
        at = next((i for i, (a, b) in enumerate(zip(short, long)) if a != b), len(short))
        what = long[at:at + len(long) - len(short)]
        assert short[:at] + what + short[at:] == long
        return at, what

    def parts(fn, base, **extra):
        """The prompt cut where the extra blocks go, and each block."""
        short = sent(fn, **base)
        found = {name: added(short, sent(fn, **base, **more)) for name, more in extra.items()}
        at = {where for where, _ in found.values() if where != len(short)}
        assert len(at) == 1, at
        at = at.pop()
        return {"head": short[:at], "tail": short[at:], **{name: what for name, (_, what) in found.items()}}

    fields = {k: f"@@{k}@@" for k in ("title", "say", "do", *server.WAYS)}
    here = {"lesson": "@@lesson@@", "step": {**fields, "check": {"q": "@@q@@"}}, "extra": "@@extra@@"}
    step = lambda text: swap(text, json.dumps(fields), "@@step@@")
    plan, look = (lambda b: coach.plan(b, server.ask)), (lambda b: coach.look(b, server.ask))
    device = [{"kind": "keys", "name": "@@name@@", "state": "ready"}]
    out = {
        "COACH": server.COACH, "DOT": server.DOT, "STREAMS": coach.STREAMS, "LIBS": coach.LIBS, "CODE": coach.CODE,
        "PRESETS": {k: {n: v for n, v in provider.PRESETS[k].items() if n in ("name", "base", "where", "keys")} for k in PRESETS},
        "LESSON": {"ROUTE": lesson.ROUTE, "FACTS": {k: lesson.FACTS[k] for k in ("opening", "next", "endgame", "chess", "chords", "piano", "told", "unsure")}, "SIZE": lesson.SIZE, "MOST": lesson.MOST, "TOO_EASY": lesson.TOO_EASY, "PROJECTS": lesson.projects.PROJECTS, "LESSON": lesson.LESSON, "CHECK": lesson.CHECK, "FIND": lesson.FIND, "PLAN": lesson.PLAN, "TONGUE": lesson.TONGUE,
                   "KINDS": {k: {"rules": v["rules"], "tools": v["tools"]} for k, v in lesson.KINDS.items()}, "LEVEL_RULES": lesson.LEVEL_RULES, "TOOLS": list(lesson.TOOLS),
                   "SHAPES": {"": server.STEP, **{k: lesson.step_shape(k) for k in lesson.KINDS}, **{f"{k}:{s}": lesson.step_shape(k, s) for k in lesson.KINDS for s in lesson.STYLES}, **{f"{k}:{s}:bare": lesson.step_shape(k, s, True) for k in lesson.KINDS for s in ("hands", "visual", "memorize")}, **{f"{k}:{s}{b and ':bare'}:asked": lesson.step_shape(k, s, bool(b), True) for k in lesson.KINDS for s in ("hands", "visual", "memorize") for b in ("", "bare")}},
                   "STYLES": {s: {**{k: v[k] for k in ("steps", "plan", "fields", "tools", "rules")}, "gone": {k: sorted(lesson.gone(k, s)) for k in lesson.KINDS}, "bare": {k: sorted(lesson.gone(k, s, True)) for k in lesson.KINDS}} for s, v in lesson.STYLES.items()}, "RULES_FIELD": lesson.RULES_FIELD, "OPENINGS": server.OPENINGS, "ENDGAMES": lesson.ENDGAMES, "CHORDS": lesson.CHORDS},
        "ASK": step(sent(server.answer, **here, question="@@question@@")),
        "FIX": swap(step(sent(server.fix, **here, picked="@@picked@@", right="@@right@@", learner="@@learner@@")), server.STEP, "@@shape@@"),
        "TEACH": step(sent(server.teach_back, **here, text="@@text@@")),
        "LOOK": [step(sent(server.look, **here, images=[PIC] * n)) for n in (1, 2)],
        "PLAN": parts(plan, {"goal": "@@goal@@", "devices": device}, learner={"learner": "@@learner@@"}, broken={"broken": {"code": "@@code@@", "error": "@@error@@"}}),
        "COACH_LOOK": [swap(sent(look, goal="@@goal@@", step="@@step@@", question="@@question@@", facts="@@facts@@", images=[PIC] * n), '"@@facts@@"', "@@facts@@") for n in (1, 2)],
    }
    out["PLAN"]["head"] = swap(out["PLAN"]["head"], json.dumps(coach.devices(device)), "@@devices@@")
    return out


def rules():
    """The server's security rules as meta tags, by file. The page may also call the AI the learner picked."""
    server = load()[0]
    own, cage = "connect-src 'self' data: blob:", "sandbox allow-scripts; "
    assert own in server.CSP and all(cage in rule for rule in server.CAGES.values())
    # A meta tag can't hold "sandbox". The frame's own sandbox attribute in app/coach.js and app/practice/code.js does that job.
    return {"index.html": server.CSP.replace(own, own + " https: http://localhost:* http://127.0.0.1:*"),
            **{Path(name).relative_to(ROOT / "app").as_posix(): rule.replace(cage, "") for name, rule in server.CAGES.items()}}


def build(out):
    out = Path(out)
    if out.exists() and any(out.iterdir()):
        if not (out / MARK).is_file():
            sys.exit(f"{out} is not empty and was not made by this tool, so I leave it alone.")
        shutil.rmtree(out)
    files = {f.relative_to(ROOT / "app").as_posix(): f.read_bytes() for f in sorted((ROOT / "app").rglob("*")) if f.is_file() and f.suffix in KINDS}
    for name, rule in rules().items():
        head = '<head>\n<meta charset="utf-8">\n'
        page = files[name].decode()
        assert head in page
        files[name] = page.replace(head, f'{head}<meta http-equiv="Content-Security-Policy" content="{html.escape(rule, quote=False)}">\n').encode()
    last = b'<script src="app.js"></script>'
    assert last in files["index.html"]
    files["index.html"] = files["index.html"].replace(last, b'<script src="prompts.js"></script>\n<script src="pages.js"></script>\n' + last)
    files["prompts.js"] = ("// Made by tools/build_pages.py from server.py, coach.py and lesson.py.\nwindow.PROMPTS = " + json.dumps(prompts(), indent=1) + ";\n").encode()
    files[".nojekyll"] = b""
    files[MARK] = b"Made by tools/build_pages.py, which empties this folder each time. Change app/ instead.\n"
    for name, data in files.items():
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        (out / name).write_bytes(data)
    return sorted(files)


if __name__ == "__main__":
    where = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs"
    print(f"{len(build(where))} files in {where}")
