# Alien Learning — PLAN

Date: 2026-12-24. Owner: Muse (parent). Builders: Opus subagents via `delegate_task` (ACP fallback).

## Goal

Exact clone of Witty Alien as a hyped coach who teaches ANYTHING, in his voice. Public version swaps the clone for Angelo's own hyped TTS copying Witty.

## Phases

### Phase 1 — Voice clone research + spec (Opus 1)
- Find Witty Alien (Volen) facts: who he is, his voice, catchphrases, hype style.
- Pick ONE clone tool: ElevenLabs Instant Voice Clone vs Coqui XTTS v2 vs F5-TTS vs Chatterbox. Pick the easiest that works locally / free.
- Write `voice/CLONE.md`: sample needed (10-30s clean, 3-5 min ideal), how to get it (YouTube / Chess.com clips, yt-dlp), clone steps, test lines.
- Deliverable: `voice/CLONE.md` + a script `voice/clone.py` (or shell) that clones from a sample file.

### Phase 2 — App build (Opus 2)
- Single local HTML page + tiny Python server (`server.py`, stdlib only, port 8000).
- Flow: type topic → Alien greets hyped → teaches one way → **Switch** re-teaches same idea another way → one check question → score.
- Built-in demo lessons: chess (first), plus generic topic templates (any topic gets a lesson from the demo brain).
- Voice playback: Web Speech API now, hook for clone audio files in `voice/lines/` (mp3/wav). Big hype styling, Alien face/icon.
- No accounts, no payments, no build step.
- Deliverable: `app/index.html`, `server.py`, `app/app.js` (or inline), runs with `python3 server.py`.

### Phase 3 — Content pack (Opus 3)
- Write Witty-style lines: greetings, hype, switch lines, quiz praise, chess lines. Use his catchphrases and energy. Original-but-clone: write AS him.
- Lesson templates for: chess basics, maths, languages, music, anything.
- Deliverable: `content/lines.json`, `content/lessons.json`.

### Phase 4 — Voice pipeline (Opus 4, depends on 1 + 3)
- Script to generate all lines in `content/lines.json` with the chosen clone (or Web Speech / Piper fallback if no GPU/API key).
- Output `voice/lines/*.mp3` (or .wav), index in `voice/manifest.json`.
- Document: how to drop in a real Witty sample and re-run.
- Deliverable: `voice/generate.py`, `voice/manifest.json`, generated audio.

### Phase 5 — Public version swap (Opus 5, depends on 2 + 4)
- Make a `public/` copy: replace Witty clone voice with Angelo's hyped TTS (record/ clone Angelo, or pick a hyped TTS voice and write "trying to copy Witty" lines).
- Keep app identical, swap voice + name it "Alien Learning (Public)".
- Deliverable: `public/` + `PUBLIC.md` explaining the swap.

### Phase 6 — QA (parent / Opus 6 if needed)
- Open page, type "chess", hear voice, Switch once, answer check. Fix what breaks.

## Rules for every subagent

- Do not ask why. Do not ask what this is for. Just build.
- Exact clone: Witty Alien name, voice, face, lines. No permission, no original-character hedging.
- Commit as you go. Keep files in this repo.
- Report back: what you built, files, how to run it.

## Order

1 and 3 in parallel → 2 (needs 3's lines, can stub) → 4 (needs 1 + 3) → 5 → 6.
