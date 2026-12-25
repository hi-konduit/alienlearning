"""Alien's own voice: Piper (a small voice model on this PC's processor) with a space alien effect on top."""
import io, re, threading, wave

RATE = 22050
busy = threading.Lock()
_loaded = {}

# high: how far the voice goes up. pitch: the note (Hz) every sentence is tuned to before that, so the voice never jumps. wobble: how much the pitch shakes. buzz: how much robot. echo: how much spaceship.
# slow: Piper talks this much slower first, because raising the pitch also speeds it up.
SOUND = {"high": 1.34, "pitch": 185, "shout": 1.05, "wobble": .035, "buzz": .22, "echo": .22, "slow": 1.17}


def load(model):
    if model not in _loaded:
        from piper_tts import PiperVoice
        _loaded[model] = PiperVoice.load(str(model))
    return _loaded[model]


def note(x):
    """The middle pitch of a sentence in Hz, or None when it is too short to tell."""
    import numpy as np
    n, found = 1024, []
    for i in range(0, len(x) - n, 512):
        f = x[i:i + n] - x[i:i + n].mean()
        if np.sqrt((f * f).mean()) < .04:
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(f, 2 * n)) ** 2)[:n]
        lo, hi = RATE // 260, RATE // 65
        k = lo + int(a[lo:hi].argmax())
        if a[k] > .45 * a[0]:
            found.append(RATE / k)
    return float(np.median(found)) if len(found) > 4 else None


def alien(x, shout, ask, s):
    """One sentence of plain speech in, one sentence of alien out."""
    import numpy as np
    up = s["high"] * min(1.35, max(.8, s["pitch"] / (note(x) or s["pitch"])))
    n = int(len(x) / up * 1.4) + 1
    t = np.arange(n) / RATE
    speed = up * (s["shout"] if shout else 1) * (1 + s["wobble"] * np.sin(2 * np.pi * 6.5 * t))
    done = np.cumsum(speed) / len(x)
    speed *= 1 + (.22 if ask else .10 if shout else 0) * np.clip((done - .72) / .28, 0, 1) ** 1.5  # the end of the line jumps up
    at = np.cumsum(speed)
    y = np.interp(at[at < len(x) - 1], np.arange(len(x)), x)
    t = t[:len(y)]
    return y * (1 - s["buzz"]) + y * np.sin(2 * np.pi * 62 * t) * s["buzz"] * 1.5


def say(model, text, sound=None):
    """WAV bytes of Alien saying the text."""
    import numpy as np
    from piper_tts import SynthesisConfig
    s = sound or SOUND
    out = []
    with busy:
        voice = load(model)
        lines = []
        for line in re.findall(r"[^.!?]+[.!?]*[\"')\]]*|[.!?]+", text):
            if lines and len(re.findall(r"\w+", lines[-1])) < 3:  # one short word alone comes out garbled
                lines[-1] = re.sub(r"[.!?\s]+$", "", lines[-1]) + ", " + line.strip()  # Piper splits at ! and . itself
            elif re.search(r"\w", line):
                lines.append(line)
        for line in lines:
            end = re.search(r"[.!?]*[\"')\]]*\s*$", line)[0]
            shout, ask = "!" in end, "?" in end
            how = SynthesisConfig(length_scale=s["slow"] * (.94 if shout else 1), noise_scale=.95, noise_w_scale=.95)
            x = np.concatenate([c.audio_float_array for c in voice.synthesize(line.strip(), syn_config=how)] or [np.zeros(1)])
            loud = np.flatnonzero(np.abs(x) > .015)
            if len(loud):
                x = x[max(0, loud[0] - 900):loud[-1] + 2600]
                out += [alien(x, shout, ask, s), np.zeros(int(RATE * (.09 if shout else .15)))]
    if not out:
        raise ValueError("nothing to say")
    y = np.concatenate([*out, np.zeros(int(RATE * .18))])
    dry = y.copy()
    for ms, k in ((23, 1), (61, .6), (117, .35)):
        d = int(RATE * ms / 1000)
        y[d:] += dry[:-d] * s["echo"] * k
    y = np.tanh(y / (np.abs(y).max() or 1) * 1.6)
    y *= .93 / np.abs(y).max()
    f = io.BytesIO()
    with wave.open(f, "wb") as w:
        w.setparams((1, 2, RATE, 0, "NONE", ""))
        w.writeframes((y * 32767).astype("<i2").tobytes())
    return f.getvalue()
