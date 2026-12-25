<img src="assets/icon.svg" width="64" height="64" alt="">

# Alien Learning

A very hyped alien coach that teaches you anything. The first course is the Roux method for the Rubik's cube.

## Open it
Pick **Alien Learning** in the app menu, or run `./alien-learning`. It opens http://localhost:8420.

## What it does
- **Roux course:** 4 lessons with a turning cube, a scrambler, and helpers that give exact moves for the last six edges.
- **Any topic:** type it, or add photos, videos, PDFs, text, a YouTube link or notes. Alien turns it into a lesson.
- **Stuck?** Each step has 5 ways to learn it, a question box and a camera check.
- **It adapts to you:** Alien counts which way of teaching gets you right on the first try, and starts with it. A wrong answer gets a new step made for that exact mix-up. Three right in a row lets you skip ahead. New lessons use your likes and past mistakes. See or clear it under **About you**.
- **I teach Alien:** you explain the step, and Alien tells you what is missing.
- **Rematch:** questions you missed come back now, then after 1, 3 and 7 days.
- **Witty Alien clips** play in YouTube's own player. Alien himself is our own character.

## The AI
It uses DeepSeek V4.1 Flash (`deepseek/deepseek-v4.1-flash-1214`) through [Hack Club AI](https://ai.hackclub.com). Paste your key in Settings.
The key is saved in `~/.config/alien-learning/hackclub.key`, only on this computer. Hack Club does not allow public proxies, so keep this app local.

## Alien's voice
Alien talks as a hyped Space Alien. The voice is Piper plus our own effect (`alien_voice.py`), made on this PC in well under a second. It needs one file:
```
mkdir -p ~/.local/share/alien-learning/models && cd ~/.local/share/alien-learning/models
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/medium/en_US-ryan-medium.onnx
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/medium/en_US-ryan-medium.onnx.json
```
The Ryan voice is CC BY-NC-SA 4.0: free, but not for selling. Without the file, Alien uses Microsoft's voice.

## Alien's drawings
Alien draws each step itself as an SVG, with its own shapes, arrows and ready-made stickers. Then it checks the drawing. First the computer looks for broken parts, text that is too small, off the paper or on top of other text. Then the AI looks at the finished picture and says what is wrong. A bad drawing is fixed or thrown away, and you only see one that passed. This takes 1 to 3 minutes, so Alien starts early. It needs `rsvg-convert` (package `librsvg`).
Stickers: [Twemoji](https://github.com/jdecked/twemoji), graphics CC BY 4.0.

## Your own voice (optional, slow)
Settings, then **Record my voice**. You can switch back to the Space Alien there. Change the words in the box to anything you want to yell. Alien then talks with your voice, made by Qwen3-TTS on this PC's graphics card. A new line takes about 4 seconds and 3.5 GB of graphics memory, only while it is being made. If it fails, Alien uses the Space Alien.
A new recording keeps the old one next to it. **Delete my voice** removes them all.
The recording is in `~/.config/alien-learning/voice` and never leaves this PC. Only record yourself.

The engine is not in this repository. To install it, you need cmake and the Vulkan headers:
```
cd ~/.local/share/alien-learning
git clone --recursive https://github.com/ServeurpersoCom/qwentts.cpp
cmake -S qwentts.cpp -B qwentts.cpp/build -DGGML_VULKAN=ON -DCMAKE_BUILD_TYPE=Release && cmake --build qwentts.cpp/build -j
```
Put `qwen-talker-1.7b-base-Q8_0.gguf` and `qwen-tokenizer-12hz-Q8_0.gguf` in `~/.local/share/alien-learning/models`.

## Good to know
- Hack Club gets your questions, files and pictures. Microsoft gets the words Alien says, but only when Alien's own voice fails.
- Uploaded videos become 6 pictures. Their sound is not used. YouTube links use the captions.
- The AI can be wrong. The Roux moves are not AI: the tests check them.

## Tests
```
node --test tests/
.venv/bin/python -m unittest discover -s tests
```
`tests/test_page.py` drives the page in a real browser. It is skipped if Playwright is not installed.
`tools/make_tables.js` makes `app/tables.js`. `IDEA.md` and `PLAN.md` are the first idea, from before this app was built.
