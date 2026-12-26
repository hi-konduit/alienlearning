"""A small make-believe AI that speaks the OpenAI way, for tests and for trying the app with no money and no internet.

    python tests/fake_ai.py 8499 [mode ...] [--key sk-good]     then use http://127.0.0.1:8499/v1 in Settings ("Other")

From a test:  with Fake("think", key="sk-good") as ai: ... ai.url, ai.requests, ai.replies.append({...}), ai.modes
From another process:  GET /_requests, POST /_mode {"modes": [...], "replies": [...], "key": "..."}

A "stream" request gets its answer in small pieces. Sorting a wish and checking a step always get the canned answer, so "replies" are for the rest.
modes: no_stream, no_response_format, no_max_tokens, no_reasoning (400 naming it), 401, 402, 403, 404, 429, 500, slow, redirect,
       think, fence, broken, echo_key, huge_models, odd_models
replies, used before the canned ones: a dict (sent as JSON), a str (sent as it is) or [status, body].
"""
import json, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODELS = ["fake-small", "fake-vision", "fake-large"]


def steps(*rows):
    return [{"title": t, "say": s, "do": d} for t, s, d in rows]


GUITAR = {
    "title": "Tune your guitar", "why": "The microphone hears each string and I show how far off it is.",
    "needs": [{"kind": "mic", "streams": {"mic.pitch": {}}, "why": "to hear your strings", "must": True}],
    "backdrop": None, "setup": "Rest the guitar close to the microphone in a quiet room.",
    "steps": steps(("Low E", "Thickest string first!", "Pluck the thickest string and turn its peg until the needle is in the middle."),
                   ("A", "Next one down!", "Tune the fifth string."), ("D", "Halfway there!", "Tune the fourth string."),
                   ("G", "Listen closely!", "Tune the third string."), ("B", "Almost!", "Tune the second string."),
                   ("High E", "The tiny one!", "Tune the thinnest string. Turn slowly.")),
    "safety": "Turn pegs slowly and keep your face away: a tight string can snap.", "libs": [],
    "code": """const strings = [['E', 40], ['A', 45], ['D', 50], ['G', 55], ['B', 59], ['E', 64]];
let at = 0, off = null, since = 0, heard = 'Pluck a string';
live.step(0, 'now');
live.on('mic.pitch', e => {
  if (at >= strings.length) return;
  if (e.hz == null || !(e.clarity > 0.8)) { since = 0; return; }
  off = (e.midi + (e.cents || 0) / 100 - strings[at][1]) * 100;
  heard = e.note;
  if (Math.abs(off) < 8) {
    since = since || e.t;
    if (e.t - since > 600) {
      live.step(at, 'done'); at++; since = 0; off = null;
      live.stat('In tune', at + ' of 6');
      if (at === strings.length) return live.finish('All 6 strings are in tune.');
      live.step(at, 'now'); live.say('Yes! Now the next string.');
    }
  } else {
    since = 0;
    if (Math.abs(off) > 250) live.say('That sounds like another string. Pluck the ' + strings[at][0] + ' string.');
    else live.say(off < 0 ? 'Too low. Tighten it a little.' : 'Too high. Loosen it a little.');
  }
});
live.draw(g => {
  const x = live.w / 2, want = strings[Math.min(at, 5)][0];
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = 'bold 120px sans-serif'; g.fillText(want, x, 170);
  g.font = '32px sans-serif'; g.fillText(heard, x, 230);
  g.fillStyle = '#453c46'; g.fillRect(x - 320, 340, 640, 16);
  g.fillStyle = '#6ce600'; g.fillRect(x - 26, 320, 52, 56);
  if (off != null) { g.fillStyle = '#ff6b9d'; g.fillRect(x + Math.max(-320, Math.min(320, off * 3)) - 8, 300, 16, 96); }
});""",
}

GAMEPAD = {
    "title": "Faster thumbs", "why": "The gamepad tells me which button you press and when.",
    "needs": [{"kind": "gamepad", "streams": {"gamepad.state": {}}, "why": "to time your button presses", "must": True}],
    "backdrop": None, "setup": "Plug in your gamepad and press any button once.",
    "steps": steps(("Warm up", "Press what you see!", "Press the button that lights up, 3 times."),
                   ("Speed round", "Now FAST!", "Hit 7 more buttons as quickly as you can.")),
    "safety": "", "libs": [],
    "code": """const names = ['A', 'B', 'X', 'Y'];
let want = -1, shown = 0, wait = 800, now = 0, done = 0, times = [];
live.step(0, 'now');
live.draw((g, t) => {
  now = t;
  if (want < 0 && done < 10) { if (!shown) shown = t + wait; if (t >= shown) { want = Math.floor(Math.random() * 4); shown = t; } }
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '32px sans-serif';
  g.fillText(want < 0 ? 'Wait for it...' : 'Press', live.w / 2, 120);
  if (want >= 0) { g.fillStyle = '#6ce600'; g.beginPath(); g.arc(live.w / 2, 300, 120, 0, 7); g.fill(); g.fillStyle = '#0a2100'; g.font = 'bold 130px sans-serif'; g.fillText(names[want], live.w / 2, 345); }
});
live.on('gamepad.state', e => {
  for (const b of e.pressed || []) {
    if (b > 3 || done >= 10) continue;
    if (want < 0) { live.say('Too soon! Wait for the letter.'); shown = 0; continue; }
    if (b !== want) { live.say('That was ' + names[b] + '. Look for ' + names[want] + '.'); continue; }
    times.push(e.t - shown); done++; want = -1; shown = 0; wait = 400 + Math.random() * 900;
    live.stat('Hits', done + ' of 10');
    live.stat('Last', Math.round(times[times.length - 1]) + ' ms');
    if (done === 3) { live.step(0, 'done'); live.step(1, 'now'); }
    if (done === 10) { live.step(1, 'done'); live.finish('10 hits. Best time ' + Math.round(Math.min(...times)) + ' ms.'); }
  }
});""",
}

DRAWING = {
    "title": "Draw a face that fits", "why": "The camera lets me look at your drawing when you ask.",
    "needs": [{"kind": "camera", "streams": {}, "why": "to look at your paper", "must": True}],
    "backdrop": "camera", "setup": "Point the camera at your paper, with good light and no shadow from your hand.",
    "steps": steps(("The egg shape", "Start with an egg!", "Draw a big egg shape, lightly."),
                   ("Guide lines", "Two helper lines!", "Draw one line down the middle and one across the middle."),
                   ("Eyes and mouth", "Eyes ON the line!", "Put both eyes on the middle line and the mouth below.")),
    "safety": "", "libs": [],
    "code": """const asks = ['Is there one big egg shape, drawn lightly?', 'Is there one line down the middle and one across the middle of the egg?', 'Are both eyes on the across line, with a mouth below them?'];
let at = 0, busy = false, note = 'Draw, then press the button.';
live.step(0, 'now');
live.button('Look at my drawing', async () => {
  if (busy || at >= asks.length) return;
  busy = true; note = 'Looking...';
  try {
    const r = await live.look(asks[at]);
    note = r.see; live.say(r.say);
    if (r.verdict === 'yes') {
      live.step(at, 'done'); at++;
      if (at === asks.length) live.finish('You drew a face with the parts in the right places.');
      else live.step(at, 'now');
    }
  } catch (x) { note = String(x.message || x); }
  busy = false;
});
live.draw(g => {
  g.fillStyle = 'rgba(10,33,0,.8)'; g.fillRect(0, live.h - 80, live.w, 80);
  g.fillStyle = '#fff'; g.font = '26px sans-serif'; g.textAlign = 'center'; g.fillText(note.slice(0, 70), live.w / 2, live.h - 32);
});""",
}

PLANT = {
    "title": "Water your plant right", "why": "Your sensor board sends how wet the soil is. It can't tell if the plant is ill.",
    "needs": [{"kind": "serial", "streams": {"serial.line": {"baud": 9600}}, "why": "to read the soil sensor", "must": True}],
    "backdrop": None, "setup": "Push the sensor into the soil and plug the board in with its USB cable.",
    "steps": steps(("Read the soil", "Let us see how thirsty it is!", "Leave the sensor still and watch the number."),
                   ("Water slowly", "Little sips! Not a flood.", "Pour a little water, wait, and stop inside the green band.")),
    "safety": "Keep water away from the board and the cable.", "libs": [],
    "code": """let wet = null, since = 0, past = [];
live.step(0, 'now');
live.on('serial.line', e => {
  const n = e.numbers && e.numbers[0];
  if (n == null || n < 0 || n > 100) return;
  if (wet === null) { live.step(0, 'done'); live.step(1, 'now'); }
  wet = n; past.push(n); if (past.length > 60) past.shift();
  live.stat('Soil', Math.round(n) + '% wet');
  if (n >= 55 && n <= 70) {
    since = since || e.t;
    live.say('Stop there! That is just right.');
    if (e.t - since > 1500) { live.step(1, 'done'); live.finish('The soil settled at ' + Math.round(n) + '% wet, inside the 55 to 70 band.'); }
  } else { since = 0; live.say(n < 55 ? 'Still dry. Pour a little more, then wait.' : 'Too wet! Stop and let it drain.'); }
});
live.draw(g => {
  const y = v => 480 - v * 4;
  g.fillStyle = '#2d272e'; g.fillRect(60, 80, 620, 400);
  g.fillStyle = 'rgba(108,230,0,.35)'; g.fillRect(60, y(70), 620, y(55) - y(70));
  g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.textAlign = 'left'; g.fillText('just right', 72, y(62));
  g.strokeStyle = '#ffd600'; g.lineWidth = 8; g.beginPath();
  past.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](70 + i * 10, y(v))); g.stroke();
  g.textAlign = 'center'; g.font = 'bold 90px sans-serif'; g.fillText(wet === null ? '...' : Math.round(wet) + '%', 820, 270);
  g.font = '28px sans-serif'; g.fillText('soil wetness', 820, 320);
});""",
}

PLANS = {"plant": PLANT, "guitar": GUITAR, "gamepad": GAMEPAD, "drawing": DRAWING}
LOOK = {"see": "A sheet of paper with a light egg shape on it.", "verdict": "yes", "say": "I see it! That egg is a great start."}


ROUTE = {"kind": "knowledge", "hobby": "knots", "level": "beginner", "goal": "Tie a knot that holds.", "knows": [], "named": "", "notes_are": "about_me", "search": "", "hello": "Knots! I will show you one that HOLDS."}
FINE = {"wrong": False}


def quiz(title, say, do):
    return {"title": title, "say": say, "do": do, "tiny": "Bend it, push it, pull it.", "nickname": "The sleepy snake", "story": "A snake crawls out of its hole, walks around the tree and goes back in.",
            "check": {"q": "What makes a knot hold?", "options": ["Rubbing", "Colour", "Luck"], "answer": 0, "why": "The rope rubs on itself.", "nope": ["", "Any colour holds.", "Not needed!"]}}


LESSON = {"title": "A knot that holds", "can": ["Tie a bowline", "Say why it holds", "Untie it again"], "steps": [
    quiz("Make the hole", "Every good knot starts with a small LOOP.", "Make a small loop in a rope."), quiz("Up and around", "Now the end goes for a walk!", "Push the end up through the loop and around the rope."),
    quiz("Back down", "Home again, little snake.", "Push the end back down and pull."), quiz("Test it", "Pull like you MEAN it!", "Hang a bag on it.")]}


def always(words):
    return ROUTE if words.startswith("Sort this learning wish") else FINE if words.startswith(("You are now the strict fact checker of one step", "You are the strict fact checker of one step", "You are the best teacher there is")) else None


def canned(words):
    """A sensible answer for what the app asked."""
    if words.startswith("Make one lesson."):
        return LESSON
    if "Plan a live lesson" in words:
        goal = words.split("<goal>\n", 1)[-1].split("\n</goal>", 1)[0].lower()
        if any(w in goal for w in ("plant", "soil", "garden")):
            return PLANT
        if any(w in goal for w in ("guitar", "tune", "string", "music")):
            return GUITAR
        if any(w in goal for w in ("game", "react", "thumb", "button")):
            return GAMEPAD
        return DRAWING
    if "wants you to look" in words:
        return LOOK
    return {"ok": True, "say": "Zorp! I am a pretend brain, and I am HERE.", "verdict": "yes", "see": "something green"}


class Fake:
    def __init__(self, *modes, port=0, key=None):
        self.modes, self.key, self.requests, self.replies, self.models = set(modes), key, [], [], list(MODELS)
        self.redirect, self.delay = "", 3.0
        self.server = ThreadingHTTPServer(("127.0.0.1", port), type("H", (Handler,), {"ai": self}))
        self.server.daemon_threads = True
        self.port = self.server.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}/v1"

    def start(self):
        threading.Thread(target=self.server.serve_forever, args=(.05,), daemon=True).start()
        return self

    def stop(self):
        self.server.shutdown(); self.server.server_close()

    __enter__ = start

    def __exit__(self, *a):
        self.stop()


class Handler(BaseHTTPRequestHandler):
    ai = None

    def log_message(self, *a):
        pass

    def send(self, code, body, **headers):
        raw = body if isinstance(body, bytes) else (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(code)
        for k, v in {"Content-Type": "application/json", "Content-Length": str(len(raw)), **headers}.items():
            self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def error(self, code, message):
        self.send(code, {"error": {"message": message, "type": "fake"}})

    def handle_any(self, body):
        ai, auth = self.ai, self.headers.get("Authorization", "")
        if self.path == "/_requests":
            return self.send(200, ai.requests)
        if self.path == "/_mode":
            ai.modes, ai.key = set(body.get("modes", ai.modes)), body.get("key", ai.key)
            ai.replies += body.get("replies", [])
            return self.send(200, {"modes": sorted(ai.modes)})
        ai.requests.append({"method": self.command, "path": self.path, "auth": auth, "body": body})
        if "redirect" in ai.modes:
            return self.send(302, b"", Location=(ai.redirect or f"http://127.0.0.1:{ai.port}/elsewhere") + self.path)
        if self.path not in ("/v1/chat/completions", "/v1/models"):
            return self.error(404, "Nothing here.")
        if "slow" in ai.modes:
            time.sleep(ai.delay)
        if "echo_key" in ai.modes:
            return self.error(401, f"Incorrect API key provided: {auth.removeprefix('Bearer ')}. response_format max_tokens")
        if ai.key is not None and auth != "Bearer " + ai.key:
            return self.error(401, "Incorrect API key provided.")
        for code in (401, 402, 403, 404, 429, 500):
            if str(code) in ai.modes:
                return self.error(code, f"pretend error {code}")
        if self.path == "/v1/models":
            names = ai.models
            if "huge_models" in ai.modes:
                names = [f"model-{n:05d}" for n in range(20000)]
            data = [{"id": n, "object": "model"} for n in names]
            if "odd_models" in ai.modes:
                data += [{"id": 7}, {"name": "named-only"}, None, "bare-string", {"id": "x" * 999}, {"id": "line\nbreak"}, {"id": auth.removeprefix("Bearer ")}]
            return self.send(200, {"object": "list", "data": data})
        for mode, field in (("no_response_format", "response_format"), ("no_reasoning", "reasoning"), ("no_max_tokens", "max_tokens")):
            if mode in ai.modes and field in body:
                return self.error(400, f"Unsupported parameter: '{field}' is not supported with this model." + (" Use 'max_completion_tokens' instead." if field == "max_tokens" else ""))
        content = body.get("messages", [{}])[-1].get("content", "")
        content = content if isinstance(content, str) else " ".join(p.get("text", "") for p in content)
        reply = always(content)
        if reply is None and ai.replies:
            reply = ai.replies.pop(0)
            if isinstance(reply, list):
                return self.send(*reply)
        elif reply is None:
            reply = canned(content)
        text = reply if isinstance(reply, str) else json.dumps(reply)
        if "broken" in ai.modes:
            text = text[:len(text) // 2]
        if "fence" in ai.modes:
            text = f"Here you go:\n```json\n{text}\n```"
        if "think" in ai.modes:
            text = f"<think>\nThe learner wants {{something}}.\n</think>\n\n{text}"
        if body.get("stream") and "no_stream" not in ai.modes:
            pieces = [text[i:i + 40] for i in range(0, len(text), 40)]
            return self.send(200, ": hello\n\n" + "".join(f"data: {json.dumps({'choices': [{'delta': {'content': p}}]})}\n\n" for p in pieces) + "data: [DONE]\n\n", **{"Content-Type": "text/event-stream"})
        self.send(200, {"choices": [{"message": {"role": "assistant", "content": text}, "finish_reason": "stop"}]})

    def do_GET(self):
        self.handle_any(None)

    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            return self.error(400, "not JSON")
        self.handle_any(body)


if __name__ == "__main__":
    args = sys.argv[1:]
    key = args[args.index("--key") + 1] if "--key" in args else None
    if key is not None:
        del args[args.index("--key"):args.index("--key") + 2]
    ai = Fake(*args[1:], port=int(args[0]) if args else 8499, key=key)
    print(f"Fake AI: {ai.url}", flush=True)
    ai.server.serve_forever()
