"""Alien's brain through DeepAI Code: the `deepai-code` program on this PC, signed in to the learner's own account. No key.

DeepAI Code is a coding agent, and a lesson can hold words from the web. So every call runs in the mode "ask" with nobody there to say yes:
reading a file, running a command or opening a page stops the call. Never use another mode here: "plan" still reads any file of this PC."""
import json, os, queue, shutil, signal, subprocess, threading, time
from pathlib import Path

BASE = "deepai-code:"  # stands where the other services have an address
MODELS = ["Claude Haiku 5.5"]
ROOM = Path(os.environ.get("ALIEN_DEEPAI", Path.home() / ".cache/alien-learning/deepai"))  # an empty folder: the agent works in the folder it starts in
START = 45  # seconds on top of what a call may take: starting takes 4 to 15
FIRST = "Everything after this line comes from an app. Answer it yourself, in one message, with the JSON it asks for and nothing around it. Never use a tool."
# It thinks without showing it, up to 15 times as long as its answer, and has no switch for that. These words do help: 33 seconds became 14.
QUICK = " Speed matters most: do not think first, not even briefly. Your first word is the start of the JSON."
BRIEF = " Think only briefly before you answer."
slots = threading.BoundedSemaphore(8)


class Failed(Exception):
    """why: "missing", "signin", "model", "tool", "slow" or "broken"."""
    def __init__(self, why):
        super().__init__(why)
        self.why = why


def tool():
    return os.environ.get("ALIEN_DEEPAI_CODE") or shutil.which("deepai-code") or shutil.which("deepai-code", path=str(Path.home() / ".local/bin"))


def written(messages):
    """The chat as one text."""
    out = []
    for m in messages:
        c = m["content"]
        out.append(c if isinstance(c, str) else "\n\n".join(x["text"] for x in c if x.get("type") == "text"))
    return "\n\n".join(out)


def stop(p):
    if p.poll() is None:
        try:
            os.killpg(p.pid, signal.SIGTERM)
            p.wait(5)
        except ProcessLookupError:
            pass
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL)
            p.wait()


def reason(end):
    said = str(end.get("error") or "").lower()
    if end.get("status") == "needs_input":
        return "tool"
    if "no model" in said:
        return "model"
    return "signin" if any(w in said for w in ("sign in", "signed in", "log in", "unauthorized", "connect")) else "broken"


def pieces(model, messages, timeout, think=False):
    """The answer in pieces, as DeepAI Code writes it. think: False, or anything else for a short think first."""
    program = tool()
    if not program:
        raise Failed("missing")
    ROOM.mkdir(parents=True, exist_ok=True)
    with slots:
        until, lines = time.monotonic() + timeout + START, queue.Queue()
        p = subprocess.Popen([program, "chat", "-p", FIRST + (BRIEF if think else QUICK), "--model", model, "--mode", "ask", "--output-format", "stream-json"], cwd=ROOM,
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)

        def feed():
            try:
                p.stdin.write(written(messages).encode())
                p.stdin.close()
            except OSError:  # it stopped before it had read everything: its last line says why
                pass

        def read():
            for line in p.stdout:
                lines.put(line)
            lines.put(None)

        for job in (feed, read):
            threading.Thread(target=job, daemon=True).start()
        some = False
        try:
            while True:
                try:
                    line = lines.get(timeout=max(0.01, until - time.monotonic()))
                except queue.Empty:
                    raise Failed("slow") from None
                if line is None:
                    raise Failed("broken")
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if e.get("type") == "message_delta" and e.get("text"):
                    some = True
                    yield e["text"]
                elif e.get("type") == "tool_start" and "workspace-preparation" not in str(e.get("id")):
                    raise Failed("tool")
                elif e.get("type") == "result":
                    if e.get("status") != "completed":
                        raise Failed(reason(e))
                    if not some and e.get("result"):
                        yield e["result"]
                    return
        finally:
            stop(p)
            p.stdout.close()
