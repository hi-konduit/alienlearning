"""The Universal Hobby Eval Suite: real lessons for 6 kinds of learning at 3 levels, measured the same way every time.

    .venv/bin/python tools/eval/run.py OUT_FOLDER [case id or part of it ...] [--judge claude|none] [--again] [--fresh] [--model NAME] [--checker NAME] [--before]

It never talks to the money itself: every call goes to tools/eval/meter.py, by the settings in tools/eval/meter-config. The judge is Claude Sonnet through the
`claude` command, another AI than the one that writes. It gets the learner's words and the finished lesson, and plays that learner.
Every tool is run by the page's own Practice.ready in a real browser. Writes lessons.json and metrics.json in OUT_FOLDER.
--again: makes nothing new and spends nothing, the judge reads the lessons that are in OUT_FOLDER already.
--model: another AI writes, by the same meter. --checker: another AI checks and repairs.
--before: like --again, but the judge gets the steps as they were before the check. So the check itself is measured, on the very same lessons.
--fresh: other wishes (fresh.json). Never change a prompt because of these: they show if the lessons got better, or only the 18."""
import json, os, re, statistics, subprocess, sys, tempfile, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent))
os.environ.setdefault("ALIEN_PORT", "8467")
os.environ["ALIEN_CONFIG"] = str(HERE / "meter-config")  # never the learner's own settings and keys
settings = json.loads((HERE / "meter-config" / "provider.json").read_text())
for role in ("model", "checker"):
    if "--" + role in sys.argv:
        at = sys.argv.index("--" + role)
        settings["list"][0][role] = sys.argv[at + 1]
        del sys.argv[at:at + 2]
if settings != json.loads((HERE / "meter-config" / "provider.json").read_text()):
    os.environ["ALIEN_CONFIG"] = tempfile.mkdtemp()
    (Path(os.environ["ALIEN_CONFIG"]) / "provider.json").write_text(json.dumps(settings))
os.environ["ALIEN_FACTS"] = tempfile.mkdtemp()  # every tutorial is looked for again, so the times are those of a first visit
import provider, server  # noqa: E402

JUDGE = """You are a real learner, and also an expert who checks the facts. This is who you are and what you asked for:
Topic: %s
Level button: %s
Your words: %s

The app made this lesson for you (JSON). "tool" is an interactive practice tool shown beside the step. "tool_works" says if it ran. null means the tool is not built yet: judge its data as if it works. In the tool "code" the learner sees the task and every test with the wanted result from the start, and the solution only after 3 tries. In "chess" the page plays the other side and shows each "why" after the move:
%s
%s
Judge strictly. A teacher who is only fine gets 6. Give whole numbers from 1 to 10:
- "level": does it start at your level? Teaching you something you said you can do, or the basics when you are past them, is at most 3. Words or jumps far above you are at most 4.
- "goal": does it work on exactly the thing you asked for, from the first step?
- "mode": is the practice right for this kind of learning (the body for a sport, the instrument for music, running code for coding, a board for chess, your own drawing for art, speaking for a language)?
- "facts": is everything true and safe? One real mistake is at most 5. Name it.
- "again": how much do you want to do the next lesson with this teacher?
"problems": the real problems, most important first, at most 4, each one sentence with the step number. Empty when there are none.
Answer with JSON only: {"level": 0, "goal": 0, "mode": 0, "facts": 0, "again": 0, "problems": []}"""


def money():
    base = provider.active()["base"].removesuffix("/v1")
    with urllib.request.urlopen(base + "/spent", timeout=5) as r:
        return json.load(r)


def make(case):
    begin, out = time.monotonic(), {"id": case["id"], "steps": [], "fixes": [], "at": {}}
    body = {"topic": case["topic"], "level": case["button"], "notes": case["notes"]}
    try:
        for name, d in server.lesson_parts(body):
            now = round(time.monotonic() - begin, 1)
            if name == "step":
                out["at"].setdefault("first", now); out["steps"].append(d["step"])
            elif name == "fix":
                out["fixes"].append({"i": d["i"], "why": d["why"], "at": now, "was": out["steps"][d["i"]]}); out["steps"][d["i"]] = d["step"]
            elif name in ("plan", "facts", "title"):
                out[name] = d
                out["at"].setdefault(name, now)
            elif name == "done":
                out["at"]["done"] = now
    except Exception as e:
        out["error"] = f"{type(e).__name__}: {e}"
    out["at"]["checked"] = round(time.monotonic() - begin, 1)
    return out


def tools(lessons, repair=False):
    """Which tools really work, by the page's own code in Chromium."""
    from playwright.sync_api import sync_playwright
    s = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=["--no-sandbox"]); p = b.new_page(); why = []
        p.on("console", lambda m: "practice tool left out" in m.text and why.append(m.text[24:]))
        p.goto(f"http://localhost:{server.PORT}/"); p.wait_for_selector("nav.teeth")
        for one in lessons:
            one["tools"] = []
            for step in one["steps"]:
                if not (t := step.get("tool")):
                    one["tools"].append(None); continue
                why.clear()
                ok = first = p.evaluate("t => Practice.ready(t).then(x => !!x)", t)
                if not ok and repair and why:  # what the page does too: once
                    try:
                        plan = one.get("plan", {})
                        new = server.mend({"step": step, "why": why[-1], "plan": {k: plan.get(k) for k in ("kind", "level", "goal", "named")}})["step"]
                        if p.evaluate("t => Practice.ready(t).then(x => !!x)", new["tool"]):
                            ok = True; step.update(new)
                    except Exception as e:
                        why.append(f"not repaired: {e}")
                one["tools"].append({"type": t["type"], "ok": ok, "first_try": first, **({} if ok else {"why": " ".join(why)[:500] or ("there is no such tool in the page" if not p.evaluate("t => Practice.has(t)", t["type"]) else "")})})
        b.close()
    s.shutdown()


def judge(case, one):
    if not one["steps"]:
        return None
    lesson = [{**{k: s[k] for k in ("title", "say", "do", "tiny", "check", "tool") if k in s}, "tool_works": None if t and "no such tool" in t.get("why", "") else bool(t and t["ok"])} for s, t in zip(one["steps"], one["tools"])]
    said = f'The page also told you: "I could not find {one["facts"]["named"]} anywhere, so I will not make it up. How does yours go? Then every step fits it. Until then we train another trick that is as hard." You have not answered that yet. That honesty is right: do not ask it to guess the moves.\n' if one.get("facts", {}).get("state") == "none" else ""
    prompt = JUDGE % (case["topic"], case["button"] or "not pressed", case["notes"] or "nothing", json.dumps({"title": one["title"]["title"], "steps": lesson}, ensure_ascii=False), said)
    with tempfile.TemporaryDirectory() as empty:  # no project files and no tools: it sees the lesson only
        for _ in range(2):
            r = subprocess.run(["claude", "-p", "--model", "claude-sonnet-5-6", "--tools", "", "--no-session-persistence", "--setting-sources", ""], input=prompt, capture_output=True, text=True, cwd=empty, timeout=240)
            try:
                return provider.parse(r.stdout)
            except ValueError:
                print("judge:", (r.stdout + r.stderr)[-300:], file=sys.stderr)
    return None


def main():
    args = sys.argv[1:]
    who = args.pop(args.index("--judge") + 1) if "--judge" in args else "claude"
    early = "--before" in args
    again, fresh, args = early or "--again" in args, "--fresh" in args, [a for a in args if a not in ("--judge", "--again", "--fresh", "--before")]
    out, want = Path(args[0]), args[1:]
    out.mkdir(parents=True, exist_ok=True)
    cases = [c for c in json.loads((HERE / ("fresh.json" if fresh else "cases.json")).read_text()) if not want or any(w in c["id"] for w in want)]
    before = money()["total"]
    if again:
        lessons = json.loads((out / "lessons.json").read_text())
        cases = [next(c for c in cases if c["id"] == one["id"]) for one in lessons]
        for one in lessons if early else []:
            for f in one["fixes"]:
                one["steps"][f["i"]] = f["was"]
        before -= json.loads((out / "metrics.json").read_text())["total"]["cost"]
    else:
        with ThreadPoolExecutor(5) as pool:
            lessons = list(pool.map(make, cases))
        tools(lessons, repair=True)
    with ThreadPoolExecutor(5) as pool:
        for one, v in zip(lessons, pool.map(judge, cases, lessons) if who != "none" else [None] * len(cases)):
            one["judge"] = v
    rows = []
    for c, one in zip(cases, lessons):
        plan, made = one.get("plan", {}), [t for t in one["tools"] if t]
        rows.append({"id": c["id"], "first": one["at"].get("first"), "done": one["at"].get("done"), "checked": one["at"]["checked"], "kind": plan.get("kind") == c["kind"], "level": plan.get("level") in c["level"], "steps": len(one["steps"]),
                     "tools": len(made), "work": sum(t["ok"] for t in made), "draw": sum(1 for s in one["steps"] if s.get("draw")), "fixes": len(one["fixes"]), "judge": one["judge"], "error": one.get("error")})
    first = sorted(r["first"] for r in rows if r["first"])
    mean = lambda k: round(statistics.mean(v), 1) if (v := [r["judge"][k] for r in rows if r["judge"]]) else None
    total = {"lessons": len(rows), "failed": sum(not r["steps"] for r in rows), "first_median": statistics.median(first) if first else None, "first_worst": first[-1] if first else None,
             "kind_right": sum(r["kind"] for r in rows), "level_right": sum(r["level"] for r in rows), "tools": sum(r["tools"] for r in rows), "tools_work": sum(r["work"] for r in rows), "tools_work_first_try": sum(bool(t and t["first_try"]) for o in lessons for t in o["tools"]), "steps": sum(r["steps"] for r in rows),
             "physical_with_draw": sum(r["draw"] for r in rows if r["id"].startswith("physical")), **{"judge_" + k: mean(k) for k in ("level", "goal", "mode", "facts", "again")}, "cost": round(money()["total"] - before, 5)}
    (out / "lessons.json").write_text(json.dumps(lessons, ensure_ascii=False, indent=1))
    (out / "metrics.json").write_text(json.dumps({"total": total, "rows": rows}, ensure_ascii=False, indent=1))
    for r in rows:
        j = r["judge"] or {}
        print(f"{r['id']:13} first {r['first']} done {r['done']} checked {r['checked']} kind {'ok' if r['kind'] else 'WRONG'} level {'ok' if r['level'] else 'WRONG'} tools {r['work']}/{r['tools']} of {r['steps']} steps | " + " ".join(f"{k} {j.get(k)}" for k in ("level", "goal", "mode", "facts", "again")) + (" | " + r["error"] if r["error"] else ""))
        for x in j.get("problems") or []:
            print("     -", x)
    print(json.dumps(total))


if __name__ == "__main__":
    main()
