# Practice tools: the contract

A lesson step may carry one `tool`: a small piece of data from the AI, such as `{"type": "piano", "notes": ["C4", "E4", "G4"], "how": "together"}`.
Tested code of our own draws it inside the lesson. The AI never writes this code, so it can't break. Anything the AI got wrong in the data is found by `clean` before the learner sees it.

## One file per tool: `app/practice/<name>.js`
A classic script (no import, no build). It works in the page and in Node:
```js
(function (root) {
  const tool = {
    clean(spec) {},            // gives a tidy new object, or throws Error('plain reason'). Pure, no DOM. Never trusts a field: checks type, range and length
    async check(spec) {},      // optional. Runs the data for real (code against its tests, chess moves against the rules). Throws when it does not hold. At most 5 s
    mount(box, spec, ctx) {},  // draws into the element box. Gives { stop() }, which frees timers, microphone listeners, workers and sounds
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = tool;
  else (root.PracticeTools ??= {}).NAME = tool;
})(this);
```
A file may add more than one tool. `app/practice/core.js` holds the registry, and `Practice.kit`: what every tool shares (clean data, elements, timers that end with the tool, microphone buttons).

When `clean` or `check` throws, the page sends the step and the reason to `/api/mend` once. The repaired step takes its place. When that fails too, the lesson goes on without the tool.

Python is MicroPython (`app/practice/python/`). `code.js` adds small versions of functools, itertools, collections and typing. A function there can not carry attributes, and there are no dataclasses.

## ctx
- `ctx.say(text)`: Alien says it out loud. Short, plain words.
- `ctx.speak(text, lang)`: plays foreign words in that language's voice. Promise.
- `ctx.play(notes, { at, long, kind, loud })`: sound, the same as `live.play` in LAB.md.
- `ctx.look(images, question)`: Promise of `{ verdict: 'yes'|'not_yet'|'cant_tell', say, see }`. images: JPEG data URLs, at most 4. Only after a click.
- `ctx.done(words)`: the learner reached the goal of this tool. Call it once.
- `ctx.devices`: `window.Devices` (LAB.md section 2), or undefined. `connect` only from a click.

## Rules
- Text from the spec goes into the page with `textContent` or through an escape function. Never raw `innerHTML`.
- Learner's code and AI code run only in a Worker inside a sandboxed frame like `app/stage.html`, never in the page.
- Every action gives a visible result at once: right, wrong and why, or "I heard nothing".
- It must be usable with the mouse, with touch and with the keyboard, from 360 pixels wide. Buttons have a name. A result line has `role="status"`.
- A tool with a microphone or a camera also works without one (tap, click or type).
- Never claim to measure what can't be measured.
- Look: use the classes `btn`, `btn go`, `chip`, `field`, `row`, `note`, `err`, `panel` of `app/style.css`. Own CSS goes in `app/practice/practice.css`, with classes that start with `pt-`. Colours: #6ce600 green, #0a2100 ink, #ff6b9d pink, #ffc21a yellow, #2f9bff blue.
- Words on screen: everyday words, short sentences, no emoji.
- No new packages in the page unless the task names one.

## The data of each tool
| type | data |
|---|---|
| `code` | `lang`: 'js' or 'python'. `task`: at most 300 letters. `starter`: code, at most 2000. `solution`: code, at most 2000. `tests`: 1 to 5 of `{ "call": "add(2, 3)", "want": "5" }`: `call` is an expression, `want` is an expression in the same language whose value must be equal, lists and objects included. `hint`: at most 200 |
| `piano` | `notes`: 1 to 16 names like 'C4', 'F#3', 'Bb4'. `how`: 'together' (a chord) or 'in order' (a tune or scale). `fingers`: optional, one number 1 to 5 per note. Or `chords`: 2 to 8 lists of notes, to change between |
| `fretboard` | `instrument`: 'guitar' or 'ukulele'. `chords`: 1 to 4 names. The finger places come from our own checked table, never from the AI. A chord that is not in it: `clean` throws |
| `rhythm` | `bpm`: 40 to 200. `beats`: 2 to 8 in a bar. `hits`: where to clap, 1 to 16 numbers from 1 up to but not including beats + 1, halves and quarters allowed, such as [1, 2.5, 3]. `bars`: 1 to 4 |
| `pitch` | `notes`: 1 to 8 names to sing or play on any instrument, in order. `long`: seconds to hold each, 0.3 to 5 |
| `chess` | `before`: the moves already on the board (may be empty). `line`: 1 to 24 of `{ "move": "Nf3", "why": "..." }`, both sides in turn. `side`: 'white' or 'black', the learner's. `fen`: only for an endgame or a puzzle. Older lessons with `moves`, `from` and `why` still work. The server also checks the words of the step: a move called a check must be one, and an answer option must be a legal move |
| `speak` | `lang`: a code such as 'es-MX', 'fr-FR'. `lines`: 1 to 8 of `{ "say": "¿Cómo estás?", "means": "How are you?" }` |
| `sketch` | `task`: at most 300. `guide`: 'none', 'thirds', 'grid', 'circle', 'box' or 'horizon'. `look_for`: 1 to 4 short things a teacher would check |
| `timeline` | `task`. `shots`: 2 to 8 of `{ "name": "Close-up of the ball", "secs": 2.5 }`. `total`: the wanted length in seconds. `beats`: optional, seconds where a cut should land |
| `cards` | `cards`: 1 to 8 of `{ "q": "7 x 8", "a": ["56"], "why": "..." }`. The learner types the answer. `a`: every accepted answer, at least one of them at most 6 words long |
| `form` | `cues`: 2 to 5 of `{ "part": "Knees", "do": "Bend before the ball drops" }`. `mistakes`: 1 to 4 of `{ "see": "The ball spins", "fix": "Pull straight up" }`. `drill`: `{ "do": "...", "reps": 5, "goal": "3 clean ones in a row" }`. `film`: where to put the camera |
| `sandbox` | `inputs`: 1 to 3 sliders `{ "id": "F", "name": "Push", "min": 0, "max": 50, "start": 10, "unit": "N" }`. `outputs`: 1 to 3 of `{ "id": "a", "name": "Speed-up", "is": "F / 5", "unit": "m/s2" }`. `goals`: 1 to 3 of `{ "say": "...", "when": "a > 5" }`. Formulas are read by a small parser in `sim.js`, never run as code. A goal that is true at the start, or that no slider can reach: `clean` throws |
| `piston` | `scene`: 'piston' or 'contact'. For 'piston': `hold`: 'volume', 'pressure', 'temperature' or 'heat', and 0 to 3 `goals` with T (kelvin), V (litres) and P (bar). For 'contact': optional `hot`, `cold` (150 to 900 K) and `flip: false` to leave out the second goal |
| `diagram` | `layout`: 'chain', 'cycle' or 'hub'. `things`: 2 to 6 of `{ "id", "icon" (an emoji), "label", "tell" }`. `flows`: 1 to 8 of `{ "from", "to", "label" }`. Every thing needs a flow |
| `flash` | `cards`: 3 to 10 of `{ "front", "back", "trick" }`, no two the same. First every card until it is known, then a quick round with choices |
