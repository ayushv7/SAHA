# SAHA conventions

SPEC.md is the source of truth. Product facts come from /docs/*.pdf only; never invent them.

## Layout

- `apps/web`: React + Vite + TS strict PWA. Pages in `src/routes`, shared UI in `src/components`, logic in `src/lib` (keep it pure and unit-tested), zustand stores in `src/stores`.
- `apps/server`: FastAPI + SQLite (uv). Routes in `api.py`, SQL only in `repository.py`, providers in `providers/`.
- `packages/shared`: wire types. `apps/server/src/saha_server/schemas.py` mirrors them; change both together.
- `fixtures/`: the only demo content (1 chapter, 1 lecture, …). Keep it small. After changing the PDF, notes or chunker, run `apps/server/scripts/export_fixture_chunks.py`.

## Rules

- Hard capabilities go behind a provider interface (speech, tutor, diagram, storage), chosen via `.env`. Simulated providers set `simulated = True`, so the Demo mode badge shows.
- Honesty: label anything simulated in the UI and README. No fake testimonials, logos or user numbers.
- No `any`, no dead code, no `assert` in server code. Validate on both client and server.
- Every screen has loading, empty and error states. Every page renders `<PageHeader>` (h1 + document title).
- Accessibility: WCAG 2.2 AA. Use semantic HTML first, visible focus, 44px targets (inline chips ≥ 24px, WCAG 2.5.8), `aria-live` via `useAnnouncer`. Partial captions are never announced.
- Styling: follow DESIGN.md (subtle paper); use tokens from `styles/tokens.css` only, never hard-code colours. Teal is primary, orange is for limits and warnings. No gradients, glass, sparkles or icon-card grids.
- Copy: plain and specific, sentence case, left-aligned.
- Prefer mature libraries (pdfjs-dist, idb, workbox, minisearch, zustand, react-router) over hand-rolled code.

## Commands (from repo root)

- `npm run dev`: web on :5173 (proxies /api, /ws, /files) plus the server on :8000.
- `npm run ci`: lint, typecheck, Vitest, ruff, pytest, build. Run it before every commit.
- `npm run e2e`: build, then Playwright MVP steps 1–7 with axe (uses installed Chrome locally).
- `npm run format`: Prettier + ruff format.
- `docker compose up`: school-server mode on :8000.
