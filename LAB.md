# Live Lab: the contract between its parts

Goal: Alien can use whatever is connected to the computer or phone to teach ANY hobby. The learner says what they want to learn; Alien sees which devices are there, guides step by step, and runs a small live widget wired to the live stream.
Three rules above all: (1) nothing is hardcoded to one hobby outside `app/recipes/`; (2) no camera, microphone or device opens without a click by the learner, a visible "live" sign and a Stop button; (3) code written by the AI never runs outside the stage (below).

    app/devices.js  -> events ->  app/coach.js  -> postMessage -> app/stage.html (sandboxed frame) -> Worker (AI or recipe code)
                                       |  /api/coach/plan, /api/coach/look
                                  server.py + coach.py + provider.py -> any OpenAI-compatible AI

## 1. Events (made by devices.js, the only thing a widget sees)
Every event: `{ stream, t, ...data }`; `t` = ms (performance.now of the page). Coordinates 0..1 of the camera picture as SHOWN (mirrored when the front camera is mirrored; `side` is always the learner's real left/right).
| stream | data | options (from the plan) |
|---|---|---|
| `camera.pose` | `points: {nose, leftShoulder, rightShoulder, leftElbow, ... : {x,y,z,v}}` (33 MediaPipe names in camelCase, v = visibility), `angles: {leftElbow, rightElbow, leftShoulder, rightShoulder, leftHip, rightHip, leftKnee, rightKnee, leftBody, rightBody}` in degrees, null if a point has v < 0.5. leftBody = shoulder-hip-ankle. | |
| `camera.hands` | `hands: [{side:'left'|'right', points:[{x,y,z} x21], fingers:{thumb,index,middle,ring,pinky: true if straight}}]` | |
| `camera.grid` | `rows, cols, cells:[[r,g,b] ...]` row by row, median colour of the middle of each cell; `steady: ms the colours have not changed`; `box:{x,y,w,h}` | `rows, cols, box` (box default: centred square, 60% of height) |
| `camera.motion` | `level 0..1, x, y` (centre of what moved) | |
| `camera.pixels` | `w, h, data: Uint8ClampedArray RGBA`, at most 160x120, at most 10 a second | |
| `mic.level` | `rms 0..1, peak 0..1` | |
| `mic.pitch` | `hz, note 'A4', midi 69, cents, clarity 0..1`; hz null when there is no clear pitch | |
| `mic.onset` | `strength` (a clap, a hit, a plucked string) | |
| `midi.note` | `on, midi, note, velocity 0..127, channel, held:[midi...]` | |
| `midi.control` | `control, value, channel, pedal: true/false for control 64` | |
| `gamepad.state` | `index, buttons:[0..1], axes:[-1..1], pressed:[i], released:[i]` when something changed | |
| `serial.line` | `text (max 500), numbers:[...]` | `baud` (default 9600) |
| `hid.report` | `reportId, bytes:[...]` | |
| `ble.value` | `service, characteristic, bytes:[...], heartRate?, battery?` | `services:[...]` |
| `motion.tilt` | `alpha, beta, gamma, ax, ay, az` (phone or tablet) | |
| `keys.press` | `key, code, down` (computer keyboard; only while the stage page is open, never while typing in a box) | |
Input only: nothing is ever written to a device (no MIDI out, no HID output, no serial write, `sysex: false`).

## 2. devices.js (window.Devices)
- `Devices.KINDS`: camera, mic, midi, gamepad, serial, hid, ble, motion, keys: `{name, icon-free label, streams, why it may be missing}`.
- `await Devices.scan()` -> `[{kind, id, name, state:'ready'|'ask'|'blocked'|'none'|'unsupported', why}]`. Never opens a device or raises a permission window. `why` = one plain sentence with what to do ("Firefox can't read serial devices. Use Chrome or Edge.", "Phones only allow the camera on a secure (https) page.").
- `await Devices.connect(kind, {id, ...options})` -> `{kind, id, name, stop(), video?}`; must be called from a click. Fails with a plain-words Error. `video` = the live <video> element for the camera.
- `Devices.listen(stream, options, fn)` -> `off()`. Work for a stream (pose, hands...) runs only while someone listens. Heavy vision runs in a worker or skips frames; never more than one frame waiting.
- `Devices.snapshot({max:960, frames:1, every:400})` -> `[jpeg data URL]` for the vision AI.
- `Devices.on('change', fn)`: plugged, unplugged, permission changed, stopped. An unplugged device gives a plain message and can come back.
- `Devices.stopAll()`. Also on leaving the page and when the coach closes.
Pose and hands: MediaPipe Tasks Vision (Apache-2.0), files served by our own server from `ENGINE/vision/` as `/vision/...`, installed by `tools/get_vision.py` (exact version, exact URLs, sha256 checked). Never load anything from another site at run time. Not installed: `camera.pose`/`camera.hands` say so in plain words; the rest of the camera still works.

## 3. The stage (window.Stage in coach.js; app/stage.html)
The frame has `sandbox="allow-scripts"` only (opaque origin). `/stage.html` is sent with its own header: `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`. The page itself gets a CSP too (own files, YouTube player, no other place; `frame-src 'self'` + YouTube, so the frame can't be steered to another site).
Widget code runs only in a Worker made by the frame (blob), drawing on an OffscreenCanvas. No DOM, no network, no storage, no import. The page checks a heartbeat: no answer for 2 s = the worker is ended and a plain message with "Try again" shows. The page trusts nothing that comes out: every message is checked for type, length and rate, and words go on the page as text, never HTML.
Widget API inside the worker (this is also exactly what the AI is told):
```
live.w, live.h                         // canvas size, 960 x 540; transparent, the camera picture shows behind it when the plan says backdrop
live.on(stream, fn)                    // events of section 1, only streams the plan asked for
live.draw((g, t) => {})                // up to 30 times a second, g = 2D context, already cleared
live.say(text)                         // Alien says it (max 160 letters, the page drops repeats; within 3 s of a line only the newest waits)
live.step(i, 'now'|'done')             // moves the checklist
live.stat(name, value)                 // small numbers beside the stage, max 4
live.button(name, fn)                  // max 4, drawn by the page
live.look(question) -> Promise<{see, verdict, say}>  // sends pictures to the vision AI. The page asks the learner first, once per session, max one every 6 s and 12 a session. Rejects with a plain reason.
live.finish(summary)                   // the end screen
live.tap(fn), live.drag(fn), live.type(label, fn), live.play(notes, options)  // clicks, drawing, one text box, sound: the exact words are in coach.py, API
live.lib.X                             // the toolbelt, if the plan's libs ask for it
```
### The toolbelt
`TOOLBELT` in `coach.py` is the contract: it is exactly what the AI is told, and `app/tools/*.js` must do what it says. Every file is a classic script that sets one global (`chess`, `space`, `paint`, `flow`), runs in a worker with no DOM and no network, and never throws on odd input.
Files: `tools/chess.js` (chess.js 1.4.0, BSD-2, only wrapped), `tools/board.js`, `tools/space.js`, `tools/paint.js`, `tools/flow.js`, `recipes/music.js`. Sound is made by the page (`app/sound.js`), because a worker has none: the widget only sends note names, and the page checks and limits them.

## 4. Plan (from the AI or from app/recipes/*.js, the same shape)
```
{ title, why,                      // why = one sentence: what the devices do for this hobby
  needs: [{ kind:'camera', streams:{ 'camera.pose':{} }, why:'...', must:true }],
  backdrop: 'camera' | null,
  setup: 'where to put the camera / how to plug it in',
  steps: [{ title, say, do }],     // 2 to 8
  safety: '' | 'one line',         // for exercise, tools, heat, food...
  libs: ['music'],
  code: 'worker code using live.*' }
```
`/api/coach/plan` in: `{goal, devices:[{kind,name,state,streams}], learner, broken?: {code, error}}`. Out: a cleaned plan. `/api/coach/look` in: `{goal, step, question, images:[1..4 jpeg], facts}`; out: `{see, verdict:'yes'|'not_yet'|'cant_tell', say}`. The server checks shape, lengths (code up to 24,000 letters), known kinds and streams.
Before a plan is shown, the page runs its code in the stage, out of sight, for about 2.5 s (`Stage.tryOut`). It sends made-up events (also empty ones: nobody in the picture, no clear note), presses each button, taps, drags and types. These are faults: an error anywhere, a frozen or flooding worker, a picture that stays blank (nothing visible on the dark stage; over the camera picture nothing drawn is fine), `live.step` with a step or a state that is not there, `live.on` for a stream the plan did not ask for, a fifth button, and notes `live.play` can't play. The error says what was being done ("After a press on the button "Go on": ..."). One repair call with `broken`. Still broken: the setup screen says so, with the reason and "Build it again", and Start gives the AI's steps and a plain view of the live numbers. During the lesson a widget that has drawn nothing after 6 s says so in the stage, with "Start it again".
Every recipe runs in the same stage with the same rights as AI code. Recipes work without AI and without internet.

## 5. AI provider (provider.py)
`CONFIG/provider.json` (0600): `{active, list:[{id, name, base, model, vision, key}]}`; the old `hackclub.key` still works and is the preset "Hack Club AI". The key never goes to the page, a log, an error text or git. The page only learns `{id, name, base, model, vision, hasKey}`.
A key belongs to its base URL: changing the URL without a new key is refused. No redirects are followed. `http://` only for this PC or the home network; otherwise https. A key may be empty only for this PC or the home network (Ollama, LM Studio).
Some providers refuse `response_format`, `reasoning` or `max_tokens`: on a 400 that names one, drop or swap it, try once more and remember that for this provider.
All AI calls (lessons, drawings, look, coach) go through the one function `ask` in server.py.

## Files and owners
- A: `provider.py`, `coach.py`, `server.py`, the settings dialog in `app/app.js`, `tests/fake_ai.py`, `tests/test_provider.py`, `tests/test_coach.py`, README section "The AI".
- B: `app/devices.js`, `app/sense/*`, `tools/get_vision.py`, the `/vision/` route in server.py, `tests/devices.test.js`, `tests/test_devices.py`.
- C: `app/coach.js`, `app/stage.html`, `app/stage.js`, `app/recipes/*`, `app/lab.css`, the two CSP headers in server.py, a "Live Lab" tab on the home page, `tests/stage.test.js`, `tests/test_lab.py`, README section "Live Lab".
Keep the look, the words and the code style of the app: small, plain, few parts, no build step, no framework.

## Accepted changes (captain, after review)
- `GET /api/provider` gives `{active, ready, list, presets}`; list items also have `preset` and `where`. `/api/status` keeps `key` = the active AI can be used.
- A camera need may have `streams: {}` (only for `live.look`). A plan whose devices are all missing is asked for again. `http://` calls never use a proxy.
- `Devices.connect` gives `null` when the learner closes the picker. `scan` rows also have `connected` and `streams`.
- `Devices.snapshot` is not mirrored, so the vision AI sees true left and right and can read text. Stream coordinates stay as shown on screen.
