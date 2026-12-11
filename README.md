# SAHA

Offline-first, accessible learning for Indian schools, by Team Orbis.

A teacher speaks and captions appear on students' own devices over the school network. The
transcript is saved into the chapter, next to a tutor that cites the textbook, a quiz that works
without internet, and DiagramVoice for exploring diagrams by keyboard and sound.

This is a demo build. Some capabilities are **simulated**. They are labelled in the app (the orange
**Demo mode** badge, plus "Simulated" and "Cached · offline" tags) and in the table below.

## The MVP journey

| Step                                                                      | In this build                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1. Teacher uploads a chapter (PDF + notes)                                | Real: pypdf extraction, chunking, stored in SQLite                                         |
| 2. Teacher starts a session; live captions on a second device             | Real delivery over a LAN WebSocket, QR join and device list; **simulated speech** (script) |
| 3. Transcript and files appear in the student's chapter view              | Real                                                                                       |
| 4. Screen reader + TTS setup, and caption/transcript setup                | Real: Listen and Captions views, browser text to speech, persistent settings               |
| 5. Tutor answers grounded in the chapter, with sources                    | Real BM25 retrieval and exact citations; **simulated answers** (12 pre-written)            |
| 6. Quiz, then disconnect: lesson and quiz still work                      | Real: service worker + IndexedDB, answers queue and sync when the server is back           |
| 7. DiagramVoice: circuit by keyboard, spoken warning for unverified label | Real navigation, speech and spatial audio; **simulated extraction** (pre-verified graph)   |

All seven steps run end to end in `e2e/mvp.spec.ts`, with an axe accessibility check at each step.

## Providers and roadmap

Each hard capability sits behind an interface. The provider is chosen in `apps/server/.env`.

| Capability      | This build (simulated)                                | Next, real implementations                                                           |
| --------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Speech to text  | `SPEECH=scripted`: `ScriptedLecture`                  | Browser Web Speech (Chrome mic); Whisper on the school server                        |
| Lesson tutor    | `TUTOR=cached`: `CachedAnswers` + real BM25 retrieval | Local LLM on the school server ("Local model"); Gemini or Groq when online ("Cloud") |
| Diagram reading | `DIAGRAM=preverified`: `PreVerifiedGraph`             | Gemini Vision + OCR; its labels arrive unverified until a teacher checks them        |
| Storage         | SQLite on the server, IndexedDB on devices (real)     | Sync of transcripts and progress between schools                                     |

Honesty rules (SPEC.md): offline AI is cached or local only; ISL means pre-recorded clips only;
Braille needs compatible hardware. There are no testimonials, logos or user numbers.

## Run it

Requirements: Node 22, [uv](https://docs.astral.sh/uv/), Python 3.12+.

```sh
npm install
cd apps/server && uv sync && cp .env.example .env && cd ../..
npm run dev
```

Open http://localhost:5173. For other devices, use the "Network" address that Vite prints. The
service worker (offline reloads) only runs in a production build.

### School-server mode

```sh
LAN_HOST=192.168.1.20 docker compose up --build   # this machine's LAN address
```

One container builds the PWA and serves it, the API and the caption WebSocket on port 8000. It
prints the LAN URL on start, and data persists in the `saha-data` volume. `LAN_HOST` is needed
because a container cannot see the host's network address; join links and the QR code use it.

## Demo script

1. **Teacher → Upload a chapter**: subject "Science", title "Electric circuits", PDF
   `fixtures/chapter/electric-circuits.pdf`, notes `fixtures/chapter/electric-circuits-notes.md`.
2. **Start a session** to open the **Classroom** screen. Scan the QR code with a phone on the same
   Wi-Fi (or open the link in a second tab). Captions appear word by word, and the phone shows up
   under **Connected devices**. Finished lines are announced to screen readers.
3. Let the lecture finish or press **End session**. Open the chapter as a student: the transcript
   is listed under "Class transcripts" with timestamps.
4. On the chapter, switch **Lesson view** between _Listen_ (chapter text first; turn on read aloud
   and use Play/Next) and _Captions and transcripts_ (transcripts first, large, searchable).
   **Settings** in the header sets text size, contrast, spacing, caption size, voice and speed.
5. In **Ask about this chapter**, ask "Explain Ohm's law". You'll see "Searched N passages → 3 used"
   with relevance bars, then the answer typed out with a **Cached · offline** badge (press **Stop**
   to halt it). Click a **p. 2** chip: the chapter opens beside the tutor, scrolled to the exact
   sentence, highlighted (Escape returns). Switch **Answer style** to Simpler, Example or Step by
   step. With read aloud on, **Read aloud** highlights each word as it is spoken (where the voice
   reports word positions). Ask something off-topic and the tutor says the chapter does not
   cover it instead of guessing.

6. Open **Take the quiz** and answer a few questions (each answer cites the exact sentence). Now
   cut the network: either pull the plug / airplane mode, or use the **demo network switch** in
   the header (Online / School LAN only / Offline). Reload the chapter and the quiz: both load
   from this device. Answer more questions and watch "**2 answers waiting to sync**". Switch back
   online and the counter drains one by one as each answer reaches the school server. The
   chapter's **Your progress** shows topic rings and **Revise next**.

7. Under **Diagrams**, choose **Explore**. Tab to the circuit and use the arrow keys: each part is
   spoken (turn on **Speak**) and, with **Sound** on, a short tone plays from the left or right
   matching its position, higher for parts near the top. A ring travels along the wire you
   follow. Go Up, Right, Right to reach R2: its label was never checked, so DiagramVoice warns
   you first. Enter gives details with a page citation, and **High-contrast diagram** switches
   to heavy black-on-white lines. The **Parts list** is a text version of the whole diagram.

### The demo network switch

It simulates network conditions _inside SAHA_ (labelled "Demo network switch"): Offline stops
all server calls, School LAN only marks internet features unavailable. Real conditions are
detected too and the app uses whichever is worse, so a real airplane-mode test behaves the same.
Offline reloads need the production build (`npm run build`, or `docker compose up`), because the
service worker is not active in the Vite dev server.

### How the simulated tutor stays honest

Answers in `fixtures/tutor/` are pre-written for the sample PDF and only load for a chapter whose
PDF has the same SHA-256. Each answer is shown only when the question closely matches (Dice
overlap of key terms ≥ 0.5). Its sources come from a real BM25 search of the chapter text. Any
other question gets "not covered" plus related passages. The tutor never generates text.

- **Typed out, not generated.** Cached answers are revealed word by word for readability. Every
  answer carries a **Cached · offline** badge saying it is pre-written. Typing is off under
  reduced motion and can be switched off in Settings.
- **Retrieval gates the answer.** A cached answer is shown only if the BM25 search for _this_
  question finds a passage on the answer's own pages. "N used" counts those passages.
- **Exact citations.** Each sentence is matched to the passage sentence it restates. A sentence
  with no clear match gets no chip rather than a weak one.
- **Answer styles stay grounded.** Simpler, Example and Step by step are written from the cited
  pages only. `tests/test_fixtures.py` checks each one's key terms against the page text, and a
  style the chapter cannot support (for example, an Example for "What is potential difference?")
  is simply not offered.
- **Badges for other sources** ("Local model", "Cloud · online") exist in code but are never shown
  until those providers are built.

## Checks

- `npm run ci`: ESLint, Prettier, TypeScript, Vitest (unit, component and axe), Ruff, pytest and
  the production build.
- `npm run e2e`: builds the app, starts the server on a fresh database and runs MVP steps 1–7 in
  Chrome with axe (colour contrast included). CI runs both.

Design: [DESIGN.md](DESIGN.md). Conventions for contributors and coding agents: [CLAUDE.md](CLAUDE.md).
