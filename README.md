# SAHA

Offline-first, accessible learning for Indian schools, by Team Orbis.

This is a demo build. Some capabilities are **simulated** and labelled as such, both in the app
(the orange "Demo mode" badge) and in the table below.

## What works today

| Step                                                                                      | Status                                                                        |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1. Teacher uploads a chapter (PDF + notes)                                                | Real: text is extracted with pypdf and chunked for retrieval                  |
| 2. Live captions on a second device over the school network                               | Real delivery (WebSocket); **simulated speech**: a scripted lecture is played |
| 3. Transcript saved into the student's chapter view                                       | Real                                                                          |
| 4. Two accessibility setups: Listen (screen reader + read aloud) and Captions/transcripts | Real: browser text to speech (on-device voices), settings persist per device  |
| 5–7. Tutor, offline quiz, DiagramVoice                                                    | Not built yet                                                                 |

## Providers

| Capability     | Default (this build)                                                | Planned                                            |
| -------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Speech to text | `SPEECH=scripted`: `ScriptedLecture` (simulated)                    | Browser Web Speech (Chrome mic), Whisper           |
| Lesson tutor   | `TUTOR=cached`: `CachedAnswers` (simulated) + BM25 retrieval (real) | Local LLM on the school server; Gemini when online |

## Run it

Requirements: Node 22, [uv](https://docs.astral.sh/uv/), Python 3.12+.

```sh
npm install
cd apps/server && uv sync && cp .env.example .env && cd ../..
npm run dev
```

Open http://localhost:5173. To use a second device, open the "Network" address Vite prints, on
any device on the same network.

### School-server mode

```sh
LAN_HOST=192.168.1.20 docker compose up --build   # use this machine's LAN address
```

One container serves the app and the API on port 8000. Data persists in the `saha-data` volume.

## Demo script (steps 1–3)

1. **Teacher → Upload a chapter**: subject "Science", title "Electric circuits", PDF
   `fixtures/chapter/electric-circuits.pdf`, notes `fixtures/chapter/electric-circuits-notes.md`.
2. **Start a session**. Open the join link on a second device or tab. Captions appear word by word;
   finished lines are announced to screen readers.
3. Let the lecture finish or press **End session**. Open the chapter as a student: the transcript
   is listed under "Class transcripts" with timestamps.
4. On the chapter, switch **Lesson view** between _Listen_ (chapter text first; turn on read aloud
   and use Play/Next) and _Captions and transcripts_ (transcripts first, large, searchable).
   **Settings** in the header sets text size, contrast, spacing, caption size, voice and speed.
5. In **Ask about this chapter**, ask "Explain Ohm's law": the answer cites page 2 and the link
   jumps to that passage. Ask something off-topic ("What is the capital of France?") and the tutor
   says the chapter does not cover it instead of guessing.

### How the simulated tutor stays honest

Answers in `fixtures/tutor/` are pre-written for the sample PDF and only load for a chapter whose
PDF has the same SHA-256. Each answer is shown only when the question closely matches (Dice
overlap of key terms ≥ 0.5). Its sources come from a real BM25 search of the chapter text. Any
other question gets "not covered" plus related passages. The tutor never generates text.

## Checks

`npm run ci` runs ESLint, Prettier, TypeScript, Vitest, Ruff, pytest and the production build.
