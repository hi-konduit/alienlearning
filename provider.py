"""The AI that Alien uses: any OpenAI-compatible service. This file keeps the keys and makes the calls.

Rules it keeps: a key only ever goes to the address it was saved for, no redirect is followed, http:// is only
for this PC or the home network, link-local (cloud "metadata") addresses are refused, and nothing a provider
says in an error reaches the page or the log."""
import http.client, ipaddress, json, os, re, socket, ssl, threading, time, urllib.error, urllib.request
from functools import partial
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import deepai

CONFIG = Path(os.environ.get("ALIEN_CONFIG", Path.home() / ".config/alien-learning"))
KEY_FILE = CONFIG / "hackclub.key"  # the old place, still the home of the Hack Club key
FILE = CONFIG / "provider.json"
API = os.environ.get("ALIEN_API", "https://ai.hackclub.com/proxy/v1")
MODEL = "deepseek/deepseek-v4.1-flash-1214"
ARTIST = "openai/gpt-6.1-terra"  # won our drawing contest: right places, about half a cent and 10 seconds a picture
EYES = "qwen/qwen4-35b-a3b"  # caught every wrong picture in the same contest, at a tenth of the price
MOST = 4 * 1024 * 1024  # the longest answer read
# base None: the learner types it. where: who gets the words. keys: where to get one.
PRESETS = {
    "hackclub": {"name": "Hack Club AI", "base": API, "where": "internet", "model": MODEL, "keys": "https://ai.hackclub.com/dashboard"},
    "openai": {"name": "OpenAI", "base": "https://api.openai.com/v1", "where": "internet", "keys": "https://platform.openai.com/api-keys"},
    "openrouter": {"name": "OpenRouter", "base": "https://openrouter.ai/api/v1", "where": "internet", "keys": "https://openrouter.ai/keys"},
    "ollama": {"name": "Ollama on this PC", "short": "Ollama", "base": "http://127.0.0.1:11434/v1", "where": "pc"},
    "lmstudio": {"name": "LM Studio on this PC", "short": "LM Studio", "base": "http://127.0.0.1:1234/v1", "where": "pc"},
    "deepai": {"name": "DeepAI Code", "base": deepai.BASE, "where": "internet", "model": deepai.MODELS[0], "nokey": True},  # a program on this PC that has its own sign-in
    "other": {"name": "Other", "base": None},
}
lock = threading.RLock()
quirks = {}  # (base, model) -> what this provider refuses


class Oops(Exception):
    """A problem the learner should see, in plain words."""
    def __init__(self, text, code=502, **more):
        super().__init__(text)
        self.code, self.more = code, more  # more: extra facts for the page
        self.status = None  # the provider's own HTTP status, when there was one


# ---------- addresses ----------
PC = [ipaddress.ip_network(n) for n in ("127.0.0.0/8", "::1/128")]
HOME = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7")]
# Link-local holds the cloud metadata services. The last two are metadata services that sit elsewhere.
NEVER = [ipaddress.ip_network(n) for n in ("169.254.0.0/16", "fe80::/10", "0.0.0.0/8", "::/128", "224.0.0.0/4", "ff00::/8", "fd00:ec2::254/128", "100.100.100.200/32")]


def kind(address):
    """'pc', 'home', 'internet' or 'never' for one IP address."""
    ip = ipaddress.ip_address(address.split("%")[0])
    if ip.version == 6:  # an IPv4 address written as IPv6 is still that IPv4 address
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip in ipaddress.ip_network("64:ff9b::/96"):
            ip = ipaddress.ip_address(int(ip) & 0xffffffff)
    for name, nets in (("never", NEVER), ("pc", PC), ("home", HOME)):
        if any(ip in n for n in nets if n.version == ip.version):
            return name
    return "internet"


def addresses(host):
    try:
        return [a[4][0] for a in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)]
    except (OSError, UnicodeError):
        return []


def check_url(text):
    """(tidy base address, 'pc' | 'home' | 'internet') of what the learner typed, or Oops."""
    def no(why):
        return Oops(why, 400, field="base")
    text = str(text or "").strip()
    if not text or len(text) > 300 or re.search(r"[\s\\\x00-\x1f\x7f]", text):
        raise no("Type the address of your AI, like http://localhost:11434/v1.")
    guessed = "://" not in text
    try:
        u = urlsplit("https://" + text if guessed else text)
        host, port = u.hostname, u.port
    except ValueError:
        raise no("That address does not look right.")
    if u.scheme.lower() not in ("http", "https") or not host or "%" in host:
        raise no("The address has to start with http:// or https://.")
    if "@" in u.netloc:
        raise no("Take the name and password out of the address. Put the key in the key box.")
    if u.query or u.fragment:
        raise no("Take everything after ? or # out of the address.")
    kinds = {kind(a) for a in addresses(host)}
    if "never" in kinds:
        raise no("I won't connect to that address.")
    where = "internet" if not kinds or "internet" in kinds else "home" if "home" in kinds else "pc"
    scheme = u.scheme.lower()
    if guessed and where != "internet":
        scheme = "http"
    if scheme == "http" and where == "internet":
        raise no("I can't find that address." if not kinds else "http:// is only for this PC or your home network. Use an https:// address.")
    path = re.sub(r"/(chat/completions|completions|models)$", "", re.sub(r"/{2,}", "/", u.path).rstrip("/"))
    path = re.sub(r"(/v1)+$", "/v1", path)
    return urlunsplit((scheme, u.netloc.lower(), path, "", "")), where


def variants(base):
    """The address as typed, then with /v1 added or taken away: the two usual slips."""
    return [base, base[:-3] if base.endswith("/v1") else base + "/v1"]


# ---------- connections ----------
class Refused(OSError):
    pass


def guard(sock, plain):
    """Look at where the connection really went, before a single byte of the request is sent."""
    found = kind(sock.getpeername()[0])
    if found == "never" or (plain and found == "internet"):
        sock.close()
        raise Refused("that address is not allowed")


class Plain(http.client.HTTPConnection):
    def __init__(self, *a, trusted=False, **k):
        super().__init__(*a, **k)
        self.trusted = trusted

    def connect(self):
        super().connect()
        guard(self.sock, not self.trusted)


class Secure(http.client.HTTPSConnection):
    def connect(self):
        super().connect()
        guard(self.sock, False)


class PlainHandler(urllib.request.HTTPHandler):
    def http_open(self, req):
        # ALIEN_API is set by the person who starts the server, so it goes where it says.
        return self.do_open(partial(Plain, trusted="ALIEN_API" in os.environ and req.full_url.startswith(API)), req)


class SecureHandler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(Secure, req, context=ssl.create_default_context())


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None  # urllib then raises the 3xx as an error, and the key stays here


# No proxy for http://: it would carry the key in the open.
urllib.request.install_opener(urllib.request.build_opener(
    urllib.request.ProxyHandler({k: v for k, v in urllib.request.getproxies().items() if k == "https"}), PlainHandler, SecureHandler, NoRedirect))


# ---------- pictures ----------
IMAGE = re.compile(r"data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+\Z")


def pictures(items, most):
    out = [i for i in (items if isinstance(items, list) else []) if isinstance(i, str) and IMAGE.match(i)][:most]
    return [{"type": "image_url", "image_url": {"url": i}} for i in out]


# ---------- what is saved ----------
def read_key():
    try:
        return KEY_FILE.read_text().strip()
    except FileNotFoundError:
        return ""


def private(path, text):
    CONFIG.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    tmp.replace(path)


def save_key(key):
    private(KEY_FILE, key)


def load():
    try:
        d = json.loads(FILE.read_text())
        return {"active": str(d.get("active") or "hackclub"), "list": [e for e in d["list"] if isinstance(e, dict) and e.get("id")]}
    except FileNotFoundError:
        pass
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        try:
            FILE.replace(FILE.with_suffix(".broken"))  # never write over something I could not read
        except OSError:
            pass
    return {"active": "hackclub", "list": []}


def store(d):
    private(FILE, json.dumps(d, indent=1))


def full(e):
    """A saved line with everything filled in."""
    preset = e["id"] if e["id"] in PRESETS else "other"
    p = PRESETS[preset]
    model = str(e.get("model") or p.get("model") or "")
    out = {"id": e["id"], "preset": preset, "name": str(e.get("name") or p["name"]), "base": p["base"] or str(e.get("base") or ""),
           "model": model, "vision": str(e.get("vision") or model), "checker": str(e.get("checker") or model), "key": str(e.get("key") or ""), "where": p.get("where") or e.get("where") or "internet"}
    out["artist"], out["eyes"] = out["model"], out["vision"]
    if preset == "hackclub":
        out["key"] = read_key()
        if out["model"] == MODEL:  # the learner picked no model of their own, so drawings get the specialists
            out["artist"], out["eyes"] = ARTIST, EYES
    return out


def hackclub(key=None):
    e = next((e for e in load()["list"] if e["id"] == "hackclub"), {"id": "hackclub"})
    out = full(e)
    if key:
        out["key"] = key
    return out


def find(d, pid):
    if pid == "hackclub":
        return hackclub()
    e = next((e for e in d["list"] if e["id"] == pid), None)
    return full(e) if e else None


def active():
    d = load()
    return find(d, d["active"]) or hackclub()


def ready(p):
    """Can it be called? A home AI may work without a key."""
    if p["preset"] == "deepai":
        return bool(deepai.tool())
    return bool(p["key"]) or (p["preset"] != "hackclub" and p["where"] != "internet")


def public(p):
    return {**{k: p[k] for k in ("id", "preset", "name", "base", "model", "vision", "checker", "where")}, "hasKey": bool(p["key"])}


def state():
    d, a = load(), active()
    ids = [e["id"] for e in d["list"] if e["id"] != "hackclub"]
    if read_key():
        ids.insert(0, "hackclub")
    return {"active": a["id"], "ready": ready(a), "list": [public(find(d, i)) for i in ids],
            "presets": [{"id": k, "name": v["name"], "base": v["base"], "where": v.get("where"), "model": v.get("model", ""), "keys": v.get("keys", ""), "nokey": bool(v.get("nokey"))} for k, v in PRESETS.items() if k != "deepai" or deepai.tool()]}


def use(pid):
    with lock:
        d = load()
        p = find(d, pid)
        if not p or not ready(p):
            raise Oops("That AI is not set up yet.", 400)
        d["active"] = p["id"]
        store(d)


def remove(pid):
    with lock:
        d = load()
        if pid == "hackclub":
            KEY_FILE.unlink(missing_ok=True)
        d["list"] = [e for e in d["list"] if e["id"] != pid]
        if d["active"] == pid:
            d["active"] = next((e["id"] for e in d["list"] if ready(full(e))), "hackclub")
        store(d)


def line(v, most=200):
    return re.sub(r"[\x00-\x1f\x7f]", "", str(v or "")).strip()[:most]


def wanted(b):
    """What the settings form asks for, checked, with the saved key only if the address is still its own."""
    d = load()
    pid = line(b.get("id"), 40)
    old = find(d, pid) if pid else None
    preset = old["preset"] if old else str(b.get("preset") or "")
    if preset not in PRESETS:
        raise Oops("Pick which AI to use.", 400)
    if preset != "other":
        pid, old = preset, find(d, preset)
    elif not old:
        pid = next(f"other-{n}" for n in range(1, 1000) if not find(d, f"other-{n}"))
    p = PRESETS[preset]
    base, where = (p["base"], p["where"]) if p["base"] else check_url(b.get("base"))
    key = "" if p.get("nokey") else str(b.get("key") or "").strip()
    if key and not re.fullmatch(r"[\x21-\x7e]{1,500}", key):
        raise Oops("That does not look like a key. Copy it again.", 400, field="key")
    if not key and old and old["key"]:
        if old["base"] not in variants(base):
            raise Oops("That is a new address, so paste the key again. A key only goes where it was saved for.", 400, field="key")
        key = old["key"]
    if not key and where == "internet" and not p.get("nokey"):
        raise Oops(f"{p.get('short', p['name']) if preset != 'other' else 'This AI'} needs a key. Paste it in the key box.", 400, field="key")
    name = (line(b.get("name"), 40) or (old or {}).get("name") or urlsplit(base).netloc[:40]) if preset == "other" else p["name"]
    return {"id": pid, "preset": preset, "name": name, "base": base, "where": where, "key": key,
            "model": line(b.get("model")), "vision": line(b.get("vision")), "checker": line(b.get("checker"))}


def save(b, test):
    """Try it, and only when the try works, save it and use it. test(provider) raises Oops when it does not."""
    p = wanted(b)
    if not p["model"]:
        raise Oops("Type the name of a model, or pick one from the list.", 400, field="model")
    first = None
    for base in variants(p["base"]) if p["preset"] == "other" else [p["base"]]:
        t = {**p, "base": base, "vision": p["vision"] or p["model"], "checker": p["checker"] or p["model"]}
        try:
            test(t)
        except Oops as e:
            if e.status not in (404, 405):
                raise
            first = first or e
            continue
        break
    else:
        raise first
    with lock:
        d = load()
        e = {k: t[k] for k in ("id", "name", "base", "model", "where", "key")}
        e["vision"], e["checker"] = p["vision"], p["checker"]  # empty: the same as the model, also after the model changes
        if e["id"] == "hackclub":
            save_key(e.pop("key"))
        d["list"] = [x for x in d["list"] if x["id"] != e["id"]] + [e]
        d["active"] = e["id"]
        store(d)


# ---------- calls ----------
def short(p):
    return PRESETS[p["preset"]].get("short") or p["name"]


def fail(p, e):
    """Plain words for a call that did not work. The provider's own text is never passed on."""
    who, hack = short(p), p["preset"] == "hackclub"
    if isinstance(e, urllib.error.HTTPError):
        c = e.code
        words = {401: f"{who.removesuffix(' AI') if hack else who} says that key is not right. Copy it again and paste it in Settings.",
                 402: "Today's AI money is used up." if hack else f"{who} says there is no money left on your account.",
                 403: "Hack Club blocked this. Your account may need identity verification." if hack else f"{who} blocked this. Maybe the key reached its spending limit. Look in your account there.",
                 404: f"{who} does not know that model, or the address is wrong. Check both in Settings.",
                 413: "That file is too big for the AI. Try a smaller one.",
                 429: "Too many questions at once. Wait a minute and try again."}.get(c)
        if 300 <= c < 400:
            words = f"{who} tried to send me to another address, so I stopped. Check the address in Settings."
        out = Oops(words or f"{who} had a problem (error {c}). Try again.", c if c in (401, 402, 403, 413, 429) else 502)
        out.status = c
        return out
    reason = getattr(e, "reason", e)
    if isinstance(reason, Refused):
        return Oops(f"I won't connect to {who}: its address is not on your home network, or it is one I never use.")
    if isinstance(reason, TimeoutError):
        return Oops(f"{who} took too long. Try again.")
    if isinstance(reason, ssl.SSLError):
        return Oops(f"I can't make a safe connection to {who}. Check the address.")
    if p["where"] == "pc":
        return Oops(f"{who} is not running on this PC. Start it, then try again.")
    if p["where"] == "home":
        return Oops(f"I can't reach {who}. Check that it is running and that you are on your home network.")
    return Oops(f"I can't reach {who}. Check your internet and try again.")


def call(p, path, body=None, timeout=30):
    """One request to the provider. Gives the parsed reply, or raises HTTPError, OSError or ValueError."""
    headers = {"Content-Type": "application/json", **({"Authorization": "Bearer " + p["key"]} if p["key"] else {})}
    req = urllib.request.Request(p["base"] + path, None if body is None else json.dumps(body).encode(), headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read(MOST + 1)
    except urllib.error.HTTPError as e:
        try:  # take what it said and close the connection
            e.said = e.read(20000).decode("utf-8", "replace")
            e.close()
        except Exception:
            e.said = ""
        raise
    if len(raw) > MOST:
        raise ValueError("answer too long")
    return json.loads(raw)


def hide(p, text):
    return text.replace(p["key"], "[key]") if len(p["key"]) >= 6 else text


def refused(e, body):
    """What to leave out next time, from the words of a 400."""
    new, said = set(), e.said
    if e.code in (400, 422):
        if "response_format" in said and "response_format" in body:
            new.add("no_response_format")
        if "reasoning" in said and "reasoning" in body:
            new.add("no_reasoning")
        if "max_completion_tokens" in body and "max_completion_tokens" in said:
            new.add("no_tokens")
        elif "max_tokens" in body and "max_tokens" in said:
            new.add("swap_tokens")
    return new


def lines(p, body, timeout):
    """The lines of a streamed answer. timeout: the longest wait for the next line."""
    headers = {"Content-Type": "application/json", **({"Authorization": "Bearer " + p["key"]} if p["key"] else {})}
    req = urllib.request.Request(p["base"] + "/chat/completions", json.dumps(body).encode(), headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            read = 0
            while line := r.readline(MOST):
                read += len(line)
                if read > MOST * 4:
                    raise ValueError("answer too long")
                yield line
    except urllib.error.HTTPError as e:
        try:
            e.said = e.read(20000).decode("utf-8", "replace")
            e.close()
        except Exception:
            e.said = ""
        raise


def effort(think):
    """How to ask for thinking: False, True, "low" or a number, the most tokens it may think. Without a limit some models think until no room is left for the answer."""
    if not think:
        return {"enabled": False}
    return {"effort": "high" if think is True else think} if think is True or isinstance(think, str) else {"max_tokens": think}


DEEPAI = {"missing": "DeepAI Code is not on this PC.", "signin": "DeepAI Code is not signed in. Run: deepai-code connect", "slow": "DeepAI Code took too long. Try again.",
          "model": "DeepAI Code does not know that model. Check the name in Settings.", "tool": "DeepAI Code tried to do something else than answer, so I stopped it. Try again.",
          "broken": "DeepAI Code stopped in the middle. Try again."}


def deepai_live(model, messages, timeout, think, by=None):
    """chat_live for DeepAI Code. It is asked once more when nothing came yet: the program it talks to may just have closed."""
    if any(isinstance(m["content"], list) and any(x.get("type") != "text" for x in m["content"]) for m in messages):
        raise Oops("DeepAI Code can't look at pictures or files for me. Pick another AI in Settings for that.", 501)
    for again in (False, True):
        some = False
        try:
            for piece in deepai.pieces(model, messages, timeout, think, by):
                some = True
                yield piece
            return
        except deepai.Failed as e:
            if some or again or e.why not in ("broken", "tool") or by and time.monotonic() > by:
                raise Oops(DEEPAI[e.why]) from None


def chat_live(p, model, messages, think=False, tokens=9000, timeout=60):
    """One chat call that gives the answer in pieces, without thinking first unless think says how hard. A service that can't do that gives one big piece."""
    if p["preset"] == "deepai":
        yield from deepai_live(model, messages, timeout, think)
        return
    if p["where"] != "internet":
        timeout *= 3
    fixes = set(quirks.get((p["base"], model), ()))
    for _ in range(5):
        body = {"model": model, "messages": messages, "stream": True}
        if "no_response_format" not in fixes:
            body["response_format"] = {"type": "json_object"}
        if "no_reasoning" not in fixes:
            body["reasoning"] = effort(think)
        if "no_tokens" not in fixes:
            body["max_completion_tokens" if "swap_tokens" in fixes else "max_tokens"] = tokens
        whole, held = b"", ""
        try:
            for line in lines(p, body, timeout):
                if not line.startswith(b"data:"):
                    whole += b"" if line.startswith(b":") else line
                    continue
                if line[5:].strip() == b"[DONE]":
                    break
                d = json.loads(line[5:])
                if not isinstance(d, dict) or d.get("error"):
                    raise Oops(f"{short(p)} stopped in the middle. Try again.")
                c = (d.get("choices") or [{}])[0].get("delta") or {}
                if isinstance(c.get("content"), str) and c["content"]:
                    held += c["content"]
                    keep = len(p["key"]) if len(p["key"]) >= 6 else 0  # a key could be cut in two by the pieces
                    out = hide(p, held)
                    if len(out) > keep:
                        yield out[:len(out) - keep]
                        held = out[len(out) - keep:]
            if held:
                yield hide(p, held)
            if whole.strip():  # it answered in one go
                text = json.loads(whole)["choices"][0]["message"]["content"]
                yield hide(p, "".join(x.get("text", "") for x in text) if isinstance(text, list) else text or "")
            break
        except urllib.error.HTTPError as e:
            new = refused(e, body)
            if not new:
                raise fail(p, e)
            fixes |= new
        except (OSError, http.client.HTTPException) as e:
            raise fail(p, e)
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise Oops(f"{short(p)} sent something I could not read. Try again.")
    else:
        raise Oops(f"{short(p)} does not accept what I send. Try another model.")
    if fixes:
        quirks[(p["base"], model)] = fixes


def chat(p, model, messages, think=True, tokens=16000, timeout=110, by=None):
    """One chat call. Gives (text of the answer, why it stopped). by: only for DeepAI Code, the moment the answer has to be there."""
    if p["preset"] == "deepai":
        return "".join(deepai_live(model, messages, timeout, think, by)), "stop"
    if p["where"] != "internet":
        timeout *= 3  # a model on a home computer loads and thinks slowly
    fixes = set(quirks.get((p["base"], model), ()))
    for _ in range(5):
        body = {"model": model, "messages": messages}
        if "no_response_format" not in fixes:
            body["response_format"] = {"type": "json_object"}
        if "no_reasoning" not in fixes:
            # Without thinking the default model gets details wrong (it misplaced guitar fingers), so lessons think.
            body["reasoning"] = effort(think)
        if "no_tokens" not in fixes:
            body["max_completion_tokens" if "swap_tokens" in fixes else "max_tokens"] = tokens
        try:
            data = call(p, "/chat/completions", body, timeout)
            break
        except urllib.error.HTTPError as e:
            new = refused(e, body)
            if not new:
                out = fail(p, e)
                if e.code in (400, 422) and any(isinstance(m["content"], list) and any(x.get("type") != "text" for x in m["content"]) for m in messages):
                    out = Oops(f"{short(p)} could not take that picture or file. Pick a vision model in Settings that can see pictures.")
                raise out
            fixes |= new
        except (OSError, http.client.HTTPException) as e:
            raise fail(p, e)
        except ValueError:
            raise Oops(f"{short(p)} sent something I could not read. Check the address in Settings.")
    else:
        raise Oops(f"{short(p)} does not accept what I send. Try another model.")
    if fixes:
        quirks[(p["base"], model)] = fixes
    try:
        choice = data["choices"][0]
        text = choice["message"]["content"]
        if isinstance(text, list):  # some send the answer in parts
            text = "".join(x.get("text", "") for x in text)
        return hide(p, text or ""), str(choice.get("finish_reason"))[:30]
    except (KeyError, IndexError, TypeError, AttributeError):
        return "", "no answer"


def parse(text):
    """The JSON object in an answer, also when it comes with thinking out loud or a code fence around it."""
    reader = json.JSONDecoder(strict=False)
    text = text.strip()
    if not text.startswith("{"):
        text = re.sub(r"(?s)^<(think|thinking|reasoning)>.*?</\1>", "", text).strip()
        if "</think>" in text and "<think>" not in text.split("</think>", 1)[0]:  # the opening tag can be missing
            text = text.split("</think>", 1)[1].strip()
        if re.match(r"<(think|thinking|reasoning)>", text):  # it was cut off while still thinking
            raise ValueError("no answer after the thinking")
    for part in [*re.findall(r"(?s)```(?:json)?[ \t]*\n(\{.*?\})\s*```", text), text]:
        at = part.find("{")
        if at >= 0:
            try:
                out = reader.raw_decode(part[at:])[0]
            except (ValueError, RecursionError):
                continue
            if isinstance(out, dict):
                return out
    raise ValueError("no JSON object")


def models(b):
    """The model names the provider offers, for a pick list."""
    p = wanted(b)
    if p["preset"] == "deepai":
        return deepai.MODELS
    first = None
    for base in variants(p["base"]) if p["preset"] == "other" else [p["base"]]:
        try:
            data = call({**p, "base": base}, "/models")
            found = data.get("data", data.get("models")) if isinstance(data, dict) else data
            if not isinstance(found, list):
                raise TypeError
            names = [m.get("id") or m.get("name") if isinstance(m, dict) else m for m in found]
            break
        except urllib.error.HTTPError as e:
            if e.code not in (404, 405):
                raise fail(p, e)
        except (OSError, http.client.HTTPException) as e:
            raise fail(p, e)
        except (ValueError, TypeError, RecursionError):
            pass
        first = first or Oops(f"{short(p)} has no list I can read. Type the model name yourself.")
    else:
        raise first or Oops(f"{short(p)} has no list I can read. Type the model name yourself.")
    return sorted({n for n in names if isinstance(n, str) and 0 < len(n) <= 200 and n.isprintable() and not (p["key"] and p["key"] in n)})[:500]
