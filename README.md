<img src="assets/icon.svg" width="64" height="64" alt="">

# Alien Learning

A very hyped alien coach that teaches you anything. The first course is the Roux method for the Rubik's cube.

## Open it
Pick **Alien Learning** in the app menu, or run `./alien-learning`. It opens http://localhost:8420.

## What it does
- **Roux course:** 4 lessons with a turning cube, a scrambler, and helpers that give exact moves for the last six edges.
- **Any topic:** type it, or add photos, videos, PDFs, text, a YouTube link or notes. Alien turns it into a lesson. The first step is on the screen in a few seconds, the others come while you do it.
- **As long as it needs to be:** a quick idea takes 3 steps. A real project gets a step for every stage, up to 8: a whole origami crane, the Roux first block, a set of chess tactics. Say you know "quite a lot" and Alien leaves out the beginner words. The crane folds, the cube states and the chess positions come from tables in `projects.py`, not from the AI.
- **It starts where you are:** say what you can do already, and Alien skips it. Tricks and sports get form cues and drills you count. Music gets a keyboard, chords or a beat. Coding gets an editor that really runs JavaScript and Python with tests. Chess gets a board that knows the rules. Drawing, video cutting, languages and facts have their own tools.
- **Stuck?** Each step has 5 ways to learn it, a question box and a camera check.
- **You pick how you learn:** hands-on, visual, audio and story, or memorize. Alien asks once, before your first lesson, and makes only the parts that style needs. Switch any time with **Style**, or for one lesson with the buttons under the topic box. Thermodynamics is ready in all four, with no key.
- **It adapts to you:** Alien counts which way of teaching gets you right on the first try, and starts with it. A wrong answer gets a new step made for that exact mix-up. Three right in a row lets you skip ahead. New lessons use your likes and past mistakes. See or clear it under **About you**.
- **I teach Alien:** you explain the step, and Alien tells you what is missing.
- **Rematch:** questions you missed come back now, then after 1, 3 and 7 days.
- **Witty Alien clips** play in YouTube's own player. Alien himself is our own character.

## The AI
Alien works with any AI that speaks the OpenAI way. Pick one in **Settings**:

| Choice | Key | Where your words and pictures go |
|---|---|---|
| Hack Club AI (the one it starts with) | yes, from [ai.hackclub.com](https://ai.hackclub.com/dashboard) | Hack Club |
| OpenAI | yes | OpenAI |
| OpenRouter | yes | OpenRouter, then the company that runs the model |
| DeepAI Code | no, sign in once with `deepai-code connect` | DeepAI, through the `deepai-code` program on this PC |
| Ollama on this PC | no | they stay on this PC (with an Ollama "cloud" model they go to Ollama) |
| LM Studio on this PC | no | they stay on this PC |
| Other | only outside your home | the address you type |

With a Hack Club key there is nothing to choose: paste it on the first screen. It uses DeepSeek V4.1 Flash (`deepseek/deepseek-v4.1-flash-1214`). Hack Club does not allow public proxies, so keep this app local.

**Test and save** asks the AI one tiny question, and saves only when the answer works. Pick a model from **Show models** or type its name. If your model cannot see pictures, type a second one under **Model that looks at pictures** for the camera checks and drawings. A small model on your own computer may write weak or broken lessons.

"Your words and pictures" means what you type, your files, camera pictures, the notes about what works for you, and in the Live Lab the names of your connected devices.

**Where the key is:** in `~/.config/alien-learning`, in files only you can read: `hackclub.key` for Hack Club, `provider.json` for the others. The page never gets a key back. A key is only sent to the address it was saved for: a new address needs the key again, and Alien does not follow redirects. `http://` works only for this PC or your home network, everything else needs `https://`. Alien never connects to link-local addresses (`169.254.*`), where cloud computers keep their secrets.

`ALIEN_CONFIG` moves the folder. `ALIEN_API` changes the address the Hack Club choice calls.

To try the app with no key and no internet, run the pretend AI and pick **Other** with its address:
```
python3 tests/fake_ai.py 8499
```

**DeepAI Code** is only in the list when the program is installed. It was tested with Claude Haiku 5.5: step 1 comes after 25 to 40 seconds, the whole lesson after 1 to 2 minutes. It can't look at pictures, so the camera check, drawings and scanned files need another AI. It is a coding agent, so Alien runs it in a mode where nobody can say yes to its tools: when it tries to read a file or run a command, the call stops. Every call shows up as a chat in DeepAI Code, under the folder `~/.cache/alien-learning/deepai`.

## Live Lab
Say what you want to learn, and Alien coaches you live with what you have connected: camera, microphone, MIDI keyboard, game controller, Arduino or other serial board, USB controls, Bluetooth sensors, phone motion or the computer keyboard. The AI plans the steps and writes a small live widget for your goal.
- **Ready without AI:** scan a cube, the Alien Gambit in chess, your first chords on a piano, launch a moon, push-ups, play the keys, keep a beat, show your work.
- **No device needed:** you can also tap, drag and type on the picture itself.
- **The toolbelt:** the AI does not write the rules of chess or the maths of a 3D picture itself. It uses tested helpers that are in this repository (`app/tools`): chess (with [chess.js](https://github.com/jhlywa/chess.js), BSD-2), music and sound, 3D and falling things, graphs and drawings, quizzes and timers, and the cube.
- **Alien tests its own widget first:** it runs out of sight for a few seconds while the app presses, taps, drags and types. A crash, a freeze, a blank picture or a wrong step gets one repair by the AI. If that fails too, you are told what went wrong and can build it again.
- **You are in charge:** nothing opens before you press Connect, and Stop turns everything off. Alien only listens to devices and never sends anything to them.
- **Pictures:** body and hand tracking run on this computer. A picture goes to the AI only after you say yes.
- **The widget is locked in:** it runs in a sandbox with no internet, no files and no way to the rest of the app. Alien stops it when it freezes. The details are in [LAB.md](LAB.md).
- **Browsers:** Chrome and Edge can use all of it. Firefox and Safari can't use some devices, and Alien says which. Phones need a secure (https) page for the camera, which the app does not have.
- **Body and hand tracking** needs one download of 27 MB: `python3 tools/get_vision.py`

## The try-out copy for the web
`docs/` is a copy of the app without a server, for GitHub Pages: open it and the ready lessons work at once, with no key. `python3 tools/build_pages.py` makes it again after a change.
- **New lessons there need your own AI key**, from OpenRouter, OpenAI or another AI that answers web pages. The key stays in that browser tab, or in that browser if you tick "Remember the key in this browser". It is only sent to the AI you picked.
- **A Hack Club AI key does not work there.** Hack Club AI does not answer web pages, and its rules do not allow a public proxy. Use it in the app on your computer.
- Body and hand tracking, Alien's own voice, drawings, PDFs and YouTube lessons also need the app on a computer.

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
- The AI you pick gets your questions, files and pictures. Microsoft gets the words Alien says, but only when Alien's own voice fails.
- When you name a trick, a song or a style, the app searches YouTube for its name and reads the captions of one video, so it does not make things up. For a sport or trick it always looks for a tutorial. It finds nothing for your trick: it says so, asks you how it goes, and until then trains another one from a real tutorial.
- Uploaded videos become 6 pictures. Their sound is not used. YouTube links use the captions.
- The AI can be wrong. The Roux moves are not AI: the tests check them.

## Tests
```
node --test tests/
.venv/bin/python -m unittest discover -s tests
.venv/bin/python tests/all.py    # both, side by side: about three times as fast
```
`tests/test_page.py` drives the page in a real browser. It is skipped if Playwright is not installed.
`node tools/tactics_check.mjs PATH/stockfish-19-single.js` checks the chess positions in `projects.py` with Stockfish (install it apart, it is not in this repo). `tools/make_tables.js` makes `app/tables.js`. `IDEA.md` and `PLAN.md` are the first idea, from before this app was built.
