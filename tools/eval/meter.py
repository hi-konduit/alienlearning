"""A money meter between the tests and OpenRouter. It is the only thing that holds the key.

    OPENROUTER_API_KEY=... METER_LOG=/path/spend.jsonl python tools/eval/meter.py 8431
    then use http://127.0.0.1:8431/v1 as the AI, without a key.  GET /spent shows the money.

Every call first sets aside the most it can cost. When that would pass the day's or the total cap, it is refused (402),
so calls that run at once can't pass a cap together. The real price comes from OpenRouter's own usage line.
The key and the words of a call are never logged."""
import json, os, sys, threading, time, urllib.error, urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

UP = "https://openrouter.ai/api/v1"
DAY, TOTAL = float(os.environ.get("METER_DAY", "1.50")), float(os.environ.get("METER_TOTAL", "4.00"))
LOG = Path(os.environ.get("METER_LOG", "spend.jsonl"))
lock, held, prices = threading.Lock(), {}, {}


def spent():
    today, day, total = datetime.now().strftime("%Y-%m-%d"), 0.0, 0.0
    if LOG.exists():
        for row in map(json.loads, LOG.read_text().splitlines()):
            total += row["cost"]
            day += row["cost"] if row["day"] == today else 0
    return day, total


def price(model):
    if not prices:
        with urllib.request.urlopen(UP + "/models", timeout=30) as r:
            for m in json.load(r)["data"]:
                p = m.get("pricing", {})
                prices[m["id"]] = (float(p.get("prompt") or 0), float(p.get("completion") or 0))
    return prices.get(model)


class Meter(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def reply(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path != "/spent":
            return self.reply(404, {"error": "nothing here"})
        with lock:
            day, total = spent()
        self.reply(200, {"today": round(day, 5), "dayCap": DAY, "total": round(total, 5), "totalCap": TOTAL})

    def do_POST(self):
        self.close_connection = True
        if not self.path.endswith("/chat/completions") or self.headers.get("Origin"):
            return self.reply(404, {"error": "nothing here"})
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        rate = price(body.get("model"))
        if not rate or min(rate) < 0:
            return self.reply(404, {"error": "unknown model or no price"})
        most = int(body.get("max_tokens") or body.get("max_completion_tokens") or 16000)
        body.setdefault("max_tokens", most)
        # 3 letters a token is on the safe side; a picture counts as 3000 tokens.
        shown = json.dumps(body["messages"], ensure_ascii=False)
        pics = shown.count('"image_url"') // 2
        worst = (min(len(shown), 400000) / 3 * rate[0] if not pics else (20000 + 3000 * pics) * rate[0]) + most * rate[1]
        with lock:
            day, total = spent()
            kept = sum(held.values())
            if day + kept + worst > DAY or total + kept + worst > TOTAL:
                return self.reply(402, {"error": "the test money cap is reached"})
            held[self] = worst
        cost, use, code, begin = worst, {}, 0, time.monotonic()
        body["usage"] = {"include": True}
        req = urllib.request.Request(UP + "/chat/completions", json.dumps(body).encode(),
                                     {"Content-Type": "application/json", "Authorization": "Bearer " + os.environ["OPENROUTER_API_KEY"]})
        try:
            try:
                r = urllib.request.urlopen(req, timeout=300)
            except urllib.error.HTTPError as e:
                code, cost = e.code, 0
                raw = e.read(20000)
                self.send_response(code)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                return self.wfile.write(raw)
            except OSError:
                cost = 0
                return self.reply(502, {"error": "OpenRouter can't be reached"})
            with r:
                code = r.status
                self.send_response(code)
                self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
                self.end_headers()
                gone, parts = False, []
                for line in r:  # keep reading when the app left: the price is in the last line
                    if body.get("stream"):
                        if line.startswith(b"data: {") and b'"usage"' in line:
                            use = json.loads(line[6:]).get("usage") or use
                    else:
                        parts.append(line)
                    if not gone:
                        try:
                            self.wfile.write(line)
                            self.wfile.flush()
                        except OSError:
                            gone = True
                if parts:
                    use = json.loads(b"".join(parts)).get("usage") or {}
                if use.get("cost") is not None:
                    cost = float(use["cost"])
        finally:
            with lock:
                held.pop(self, None)
                if code:
                    with LOG.open("a") as f:
                        f.write(json.dumps({"day": datetime.now().strftime("%Y-%m-%d"), "at": datetime.now().strftime("%H:%M:%S"), "model": body["model"], "code": code, "cost": cost,
                                            "in": use.get("prompt_tokens"), "out": use.get("completion_tokens"), "secs": round(time.monotonic() - begin, 1)}) + "\n")


if __name__ == "__main__":
    if not os.environ.get("OPENROUTER_API_KEY"):
        sys.exit("OPENROUTER_API_KEY is not set")
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Meter).serve_forever()
