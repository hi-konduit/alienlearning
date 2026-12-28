"""Alien's brain through DeepAI Code: the `deepai-code` program on this PC, signed in to the learner's own account. No key.

DeepAI Code is a coding agent, and a lesson can hold words from the web. So every call runs in the mode "ask" with nobody there to say yes:
reading a file, running a command or opening a page stops the call. Never use another mode here: "plan" still reads any file of this PC."""
import fcntl, json, os, pty, queue, re, select, shutil, signal, struct, subprocess, sys, termios, threading, time
from pathlib import Path

BASE = "deepai-code:"  # stands where the other services have an address
MODELS = ["Claude Haiku 5.5"]
ROOM = Path(os.environ.get("ALIEN_DEEPAI", Path.home() / ".cache/alien-learning/deepai"))  # an empty folder: the agent works in the folder it starts in
START = 200  # seconds on top of what a call may take. Starting takes 4 to 15, but on a slow day an answer needs minutes, and a call given up here runs on in DeepAI Code and holds up the next
USES = 12  # calls in one chat. Each NEW chat makes DeepAI Code write a title too; on a slow day that takes 8 minutes, and four of them fill its whole queue
QUIET = 240  # seconds without a letter after which a call is stopped and asked again. On a slow day a step takes 160, but now and then it thinks for 20 minutes about the same words
SPARE, SOON = 60, 25  # seconds without a letter after which a second call starts beside a silent one: for a step of a lesson, and for a question of a learner who waits
TRIES = 3  # calls for one answer at most
AGAIN = "This is a new task. Everything earlier in this chat is finished: use nothing from it. "
FIRST = "Everything after this line comes from an app. Answer it yourself, in one message, with the JSON it asks for and nothing around it. Never use a tool."
# It thinks without showing it, up to 15 times as long as its answer, and has no switch for that. These words do help: 33 seconds became 14.
QUICK = " Speed matters most: do not think first, not even briefly. Your first word is the start of the JSON."
BRIEF = " Think only briefly before you answer."
slots = threading.BoundedSemaphore(8)
spares = threading.BoundedSemaphore(2)  # second calls at the same time, for all answers together: on a slow day more would only make the queue longer
chats = []  # (id, calls so far) of the chats that are free: a chat does one call at a time


class Failed(Exception):
    """why: "missing", "signin", "model", "tool", "slow" or "broken"."""
    def __init__(self, why):
        super().__init__(why)
        self.why = why


def tool():
    return os.environ.get("ALIEN_DEEPAI_CODE") or shutil.which("deepai-code") or shutil.which("deepai-code", path=str(Path.home() / ".local/bin"))


# With a number of words to keep to, it counts every draft word by word, for minutes, also when it is told not to. So it gets no number.
SIZES = [(8, "a few words"), (14, "a short phrase"), (30, "one short sentence"), (45, "two short sentences"), (80, "three or four short sentences")]


# These words make a model without a switch for thinking think for minutes.
DROP = re.compile(r"Work things out before you write them down\. | Check each one before you write it\.| Work out each answer twice\.|Think first: what does a person .*? Change the plan where it is weak\. ")


def loose(s):
    """The text with its limits on words and letters in plain words, and without the words that ask for thinking."""
    def size(m):
        n = int(m[1]) // (6 if m[2] == "letters" else 1)
        return next((w for most, w in SIZES if n <= most), m[0])
    return re.sub(r"(?i)(?<!at least )(?<!\d )(?<!\d)(?:at most |max )?(?:\d+ to )?\b(\d+) (words|letters)\b", size, DROP.sub("", s))


def written(messages):
    """The chat as one text."""
    out = []
    for m in messages:
        c = m["content"]
        out.append(c if isinstance(c, str) else "\n\n".join(x["text"] for x in c if x.get("type") == "text"))
    return loose("\n\n".join(out))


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


def halt(chat):
    """Ends a call that was given up. Closing the program does not: the call runs on in DeepAI Code for up to 24 minutes and slows all others down. Only
    Escape in the open chat ends it, so this opens the chat in a make-believe terminal and presses it. True when DeepAI Code says it stopped."""
    here, there = pty.openpty()
    fcntl.ioctl(there, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0))  # without a size it draws nothing
    p = subprocess.Popen([tool(), "chat", "--resume", chat], cwd=ROOM, stdin=there, stdout=there, stderr=there, start_new_session=True, env={**os.environ, "TERM": "xterm-256color"})
    os.close(there)
    seen, pressed, until = b"", False, time.monotonic() + 60
    try:
        while time.monotonic() < until and p.poll() is None:
            if select.select([here], [], [], 0.5)[0]:
                seen = (seen + os.read(here, 65536))[-20000:]
            if not pressed and b"esc to stop" in seen:
                os.write(here, b"\x1b")
                seen, pressed = b"", True
            elif pressed and b"Stopped" in seen:
                return True
    except OSError:  # the program left
        pass
    finally:
        stop(p)
        os.close(here)
    return False


def free(chat, used):
    """Stops a call that was given up. Its chat can be used again then."""
    if halt(chat) and used + 1 < USES:
        chats.append((chat, used + 1))


def reason(end):
    said = str(end.get("error") or "").lower()
    if end.get("status") == "needs_input":
        return "tool"
    if "no model" in said:
        return "model"
    return "signin" if any(w in said for w in ("sign in", "signed in", "log in", "unauthorized", "connect")) else "broken"


def pieces(model, messages, timeout, think=False, by=None):
    """The answer in pieces, as DeepAI Code writes it. think: False, or anything else for a short think first. by: the moment (time.monotonic) it has to be ready, for a learner who waits.
    Now and then a call never says a word, a new chat most of all. So a silent call gets a second one beside it: the first that speaks is taken, the others are stopped."""
    wait, end = SOON if by else SPARE, by or time.monotonic() + 3 * (timeout + START)
    said, runs, over, why = queue.Queue(), [], 0, "slow"

    def run(gone, quiet, extra):
        try:
            for piece in once(model, messages, timeout, think, quiet, gone):
                said.put((gone, piece))
            said.put((gone, None))
        except Failed as e:
            said.put((gone, e))
        except Exception as e:  # nobody may wait for a call that is gone
            print("DeepAI Code:", type(e).__name__, e, file=sys.stderr, flush=True)
            said.put((gone, Failed("broken")))
        finally:
            if extra:
                spares.release()

    def start(extra=False):
        runs.append(threading.Event())
        threading.Thread(target=run, args=(runs[-1], QUIET if len(runs) < TRIES else None, extra), daemon=True).start()

    winner = None
    try:
        start()
        look = time.monotonic() + wait
        while True:
            now = time.monotonic()
            more = not winner and len(runs) < TRIES
            try:
                gone, piece = said.get(timeout=max(0.01, min(end, look if more else end) - now))
            except queue.Empty:
                if time.monotonic() >= end:
                    raise Failed("slow") from None
                if more and time.monotonic() >= look:
                    if spares.acquire(blocking=False):
                        start(True)
                    look = time.monotonic() + wait
                continue
            if winner and gone is not winner:
                continue
            if isinstance(piece, Failed):
                over, why = over + 1, piece.why
                if winner or over == len(runs) and (why != "slow" or len(runs) == TRIES):
                    raise piece
                if over == len(runs):
                    start()
                    look = time.monotonic() + wait
                continue
            if not winner:
                winner = gone
                for other in runs:
                    if other is not winner:
                        other.set()
            if piece is None:
                return
            yield piece
    finally:
        for gone in runs:
            gone.set()


def once(model, messages, timeout, think, quiet, gone):
    """One try. quiet: the seconds in which the first letter has to come, or None for all the time there is. gone: set when nobody waits for it any more."""
    program = tool()
    if not program:
        raise Failed("missing")
    ROOM.mkdir(parents=True, exist_ok=True)
    with slots:
        if gone.is_set():
            return
        begin, lines = time.monotonic(), queue.Queue()
        until = begin + timeout + START
        try:
            chat, used = chats.pop()
        except IndexError:
            chat, used = "", 0
        p = subprocess.Popen([program, "chat", *(["--resume", chat] if chat else []), "-p", (AGAIN if chat else "") + FIRST + (BRIEF if think else QUICK), "--model", model, "--mode", "ask", "--output-format", "stream-json"], cwd=ROOM,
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
        some = done = False
        try:
            while True:
                try:
                    line = lines.get(timeout=max(0.01, min(0.3, (last := until if some or not quiet or not chat else min(until, begin + quiet)) - time.monotonic())))
                except queue.Empty:
                    if time.monotonic() >= last:
                        raise Failed("slow") from None
                    line = b""
                if gone.is_set():
                    return
                if line is None:
                    raise Failed("broken")
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if not chat and (m := re.search(r"thread(?:%3A|:)([0-9a-f-]{36})", str(e.get("id")))):
                    chat, begin = m[1], time.monotonic()  # a new chat can stand in the queue for minutes: only now it is at work
                if e.get("type") == "message_delta" and e.get("text"):
                    some = True
                    yield e["text"]
                elif e.get("type") == "tool_start" and "workspace-preparation" not in str(e.get("id")):
                    raise Failed("tool")
                elif e.get("type") == "result":
                    done = True
                    if e.get("status") != "completed":
                        raise Failed(reason(e))
                    if e.get("threadId") and used + 1 < USES:  # a call that failed or was given up may still run: free() sees to its chat
                        chats.append((e["threadId"], used + 1))
                    if not some and e.get("result"):
                        yield e["result"]
                    return
        finally:
            stop(p)
            p.stdout.close()
            if chat and not done:
                threading.Thread(target=free, args=(chat, used), daemon=True).start()
