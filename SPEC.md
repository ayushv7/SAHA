# SAHA — demo build spec (source of truth; product facts come from /docs/*.pdf)

## Product

Offline-first, AI-powered accessible learning platform for Indian schools. Team Orbis (Ayush, Joel Abraham, Neyaash, Srishanth).

- Classroom Connect: teacher speaks → captions on student devices over the school LAN → transcript saved to the chapter.
- Accessible Self-Learning: the same chapter, with accessibility settings, a grounded AI tutor, quizzes, and DiagramVoice (diagrams explored with arrow keys and audio).

## MVP journey the demo must complete end to end

1. Teacher uploads one chapter (PDF + notes) under subject and chapter.
2. Teacher starts a session → live captions appear on a second device or tab.
3. Transcript and files appear automatically in the student's chapter view.
4. Student switches between two accessibility setups: screen reader + TTS, and caption/transcript.
5. Student asks the tutor a lesson question → gets an answer grounded in the chapter, with sources shown.
6. Student takes the quiz → disconnects the internet → reopens the lesson and quiz, which still work.
7. DiagramVoice: navigate a circuit by keyboard; an unverified label triggers a spoken warning.

## Architecture (real structure, with simulated providers behind interfaces)

- Monorepo: /apps/web (React + Vite + TypeScript strict, PWA), /apps/server (Python FastAPI + SQLite), /packages/shared (types).
- Every "hard" capability sits behind an interface with a demo implementation now and a real one later:
  - SpeechProvider: ScriptedLecture (default) | BrowserWebSpeech (Chrome mic) | Whisper (later)
  - TutorProvider: CachedAnswers + keyword/BM25 retrieval over chapter chunks (default) | LocalLLM (later) | Gemini (online, later)
  - DiagramExtractor: PreVerifiedGraph JSON (default) | GeminiVision + OCR (later)
  - Storage: SQLite on the server, IndexedDB on the client; sync queue that flushes when online
- Captions over the LAN: WebSocket from server to clients. Server binds to 0.0.0.0 and prints its LAN URL.
- Provider choice via .env (SPEECH=scripted, TUTOR=cached …). A "Demo mode" badge shows whenever a simulated provider is active.

## Honesty rules

- Simulated is fine; misrepresented is not. Label simulated parts in the UI and README.
- No fake testimonials, school logos or user numbers.
- Offline AI = cached or local only; ISL = pre-recorded clips only; Braille = compatible hardware only.

## Design

- Light theme: paper #FAFAF7, ink #111827, slate #4B5563, teal #0A7F6F (primary), burnt orange #C2410C (limits/warnings).
- Fonts: Source Serif 4 for headlines; Atkinson Hyperlegible for body.
- Banned: purple/blue gradients, gradient text, glassmorphism, sparkle icons, three identical icon cards, Inter as the display font, fade-on-scroll everywhere.
- Real coded UI rather than illustrations. Editorial, left-aligned layouts. Plain, specific copy.
- Accessibility is the product: WCAG 2.2 AA, skip link, visible focus, full keyboard use, ARIA live regions, prefers-reduced-motion, and a site-wide settings panel (text size, contrast, spacing, read aloud) that persists.

## Quality bar (production-ready, not prototype-ready)

- ESLint + Prettier, TypeScript strict, Ruff on the server; no `any`, no dead code.
- Error boundaries; loading, empty and error states on every screen.
- Tests:
  - Vitest for core logic (retrieval, quiz scoring, graph navigation, sync queue)
  - pytest for the API
  - one Playwright end-to-end test of MVP steps 1–7, with an axe check
- `docker compose up` = the school-server mode. README covers run, demo script and the roadmap for swapping each provider.

## Token rules for Claude Code

- Read SPEC.md and CLAUDE.md once per session. Don't re-read files you just wrote; use grep for lookups.
- Plan in ≤15 lines and wait for "go" only at the start of a phase.
- Don't paste code into chat. Report in ≤5 lines per phase.
- Prefer mature libraries over hand-rolled code: pdfjs-dist, idb, workbox (vite-plugin-pwa), minisearch, zustand, react-router.
- Keep fixtures small: 1 chapter, 1 lecture script, 10 questions, 1 circuit graph, 12 cached answers.
- Run lint, typecheck and tests once at the end of each phase, fix them, then commit. Take screenshots only at the end of Phases 4 and 6.
