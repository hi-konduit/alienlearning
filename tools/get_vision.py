#!/usr/bin/env python3
"""Fetches the pose and hand tracker once, so the app can serve it from this computer.

    python3 tools/get_vision.py

It puts five files in ENGINE/vision (default ~/.local/share/alien-learning/vision, about 27 MB).
Every download has an exact version and a sha256 check. Nothing else runs, and the app never downloads them itself.
MediaPipe Tasks Vision and its pose and hand models are made by Google, under the Apache License 2.0.
"""
import hashlib, io, os, sys, tarfile, urllib.request
from pathlib import Path

ENGINE = Path(os.environ.get("ALIEN_ENGINE", Path.home() / ".local/share/alien-learning"))
# 0.10.21 on purpose: newer versions (1.5.0 was checked) send usage numbers to Google.
PACKAGE = ("https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.21.tgz", "343736570f433c0100ffc360dbe70f09cc502a5fc573f5cd95954692edc9cfde")
FROM_PACKAGE = {  # file we keep: (path in the package, sha256)
    "vision_bundle.mjs": ("package/vision_bundle.mjs", "40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c"),
    "vision_wasm_internal.js": ("package/wasm/vision_wasm_internal.js", "4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb"),
    "vision_wasm_internal.wasm": ("package/wasm/vision_wasm_internal.wasm", "f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7"),
}
MODELS = "https://storage.googleapis.com/mediapipe-models/"
FROM_MODELS = {
    "pose_landmarker_lite.task": ("pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"),
    "hand_landmarker.task": ("hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"),
}
NOTE = """MediaPipe Tasks Vision 0.10.21 and the pose_landmarker_lite and hand_landmarker models.
Copyright Google. Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0
From: {0} and {1}
""".format(PACKAGE[0], MODELS)


def fetch(url, sha):
    print("Downloading", url, flush=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "get-vision"}), timeout=120) as r:
        data = r.read(100 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != sha:
        raise SystemExit(f"STOPPED: {url} is not the file this tool expects (sha256 differs). Nothing from it was saved.")
    return data


def have(path, sha):
    return path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == sha


def save(path, data):
    part = path.with_name(path.name + ".part")
    part.write_bytes(data)
    part.replace(path)


def main():
    out = ENGINE / "vision"
    out.mkdir(parents=True, exist_ok=True)
    missing = {n: v for n, v in FROM_PACKAGE.items() if not have(out / n, v[1])}
    try:
        if missing:
            with tarfile.open(fileobj=io.BytesIO(fetch(*PACKAGE)), mode="r:gz") as tar:
                for name, (inside, sha) in missing.items():  # only these members, under our own names
                    data = tar.extractfile(inside).read()
                    if hashlib.sha256(data).hexdigest() != sha:
                        raise SystemExit(f"STOPPED: {name} in the package is not the expected file.")
                    save(out / name, data)
        for name, (where, sha) in FROM_MODELS.items():
            if not have(out / name, sha):
                save(out / name, fetch(MODELS + where, sha))
    except OSError as e:
        raise SystemExit(f"Could not finish: {e}. Check the internet connection and run this again.")
    save(out / "LICENCE.txt", NOTE.encode())
    print(f"Ready in {out}\nApache License 2.0, see {out / 'LICENCE.txt'}. Restart Alien Learning, or reload the page.")


if __name__ == "__main__":
    main()
