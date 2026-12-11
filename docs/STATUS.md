# SAHA implementation status

Working branch `feature/saha-production`, based on `f775aef` (`feature/local-ai-integration`). Nothing pushed.
Statuses: Implemented & verified / Implemented, needs hardware validation / Partial / Simulated / Missing /
Broken / Blocked. Each row names the file and the test or command used as evidence.

## Baseline (2026-12-12, before directive work)

The working tree held 2,094 lines of uncommitted hardening work (production profile, readiness, backups,
persistent upload jobs, limiters, deploy units). It was committed unchanged as `wip/local-snapshot-20261212-0033`
and cherry-picked onto this branch. `npm run ci`: Vitest web 181, Vitest teacher 21, pytest 83, all green (after
excluding `Spec2.md` and the audit from Prettier). `npm run e2e`: not run yet.

## Differences between the directive and the code (code followed)

| Directive                             | Code                                                                                                   | Decision                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `SAHA_ENV`                            | `APP_ENV` (`config.Settings.app_env`) already validated by `validate_production_settings`              | Keep `APP_ENV`                                                                      |
| Model `qwen3.5:4b`                    | Installed tag is `qwen3.5:4b-q4_K_M`                                                                   | Use the installed tag                                                               |
| `/api/health/ready`                   | `/api/ready` and `/api/teacher/ready` existed                                                          | Both kept; `/api/health/live` and `/api/health/ready` added as aliases on both apps |
| Migration v8 = drift repair if needed | WIP added v8 `_V8_PERSISTENCE` (upload_jobs, chapter_quizzes) and it is already applied to the real DB | v8 counts as shipped; next migration is v9                                          |

## Phase 1: database

| Capability                                                                  | Status                 | Evidence                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reported `no such column: label_short`                                      | Implemented & verified | Real DB `data/saha.sqlite3` is at v8, audit clean. `data/saha_backup.sqlite3` (v6) shows the drift: no `label_short`, `files` CHECK lacks `'shared'`. A copy of it upgrades to v8 with audit clean. Root cause: the DB was created by an earlier local v4/v6 variant; the servers had not restarted on code containing v7. |
| Schema audit                                                                | Implemented & verified | `db.schema_drift`, `Database.audit`; `saha-teacher check-db` (exit 1 on drift); `tests/test_db_repair.py::test_drifted_v6_upgrades_to_fresh_schema_with_all_rows`                                                                                                                                                          |
| Readiness includes drift and writable files dir                             | Implemented & verified | `observability.probe_readiness`; `test_readiness_reports_schema_drift_and_health_aliases`                                                                                                                                                                                                                                  |
| Diagram failure does not block chapter                                      | Implemented & verified | `test_diagram_sqlite_failure_logs_context_and_hides_raw_sql`; `DiagramVoice.test.tsx` "Diagrams could not be loaded right now"                                                                                                                                                                                             |
| JSON logs, request IDs, `{detail, code}` errors, no learner content in logs | Implemented & verified | `observability.JsonFormatter`, `app.py` handlers; `test_errors_carry_code_and_logs_hold_no_learner_content`                                                                                                                                                                                                                |

The schema audit compares columns and the quoted literals in each table's DDL (which covers CHECK lists). It does not
compare indexes or other CHECK text.

## §0.1 Pointer narration

| Capability                                                                                                      | Status                 | Evidence                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speak role, name and state under the pointer and on focus, after a 250 ms dwell, throttled at 150 ms (trailing) | Implemented & verified | `lib/speech/pointerNarration.ts`, `usePointerNarration.ts` (mounted in `AppShell`); `pointerNarration.test.tsx`; `e2e/pointer.spec.ts` (speech spy, axe) |
| On for Non-visual, off otherwise; Alt+Shift+P toggles and is announced; Escape silences                         | Implemented & verified | ALO supports `pointer-narration`, `explore-by-touch`; unit tests                                                                                         |
| DiagramVoice nodes speak `describeNode` text (unverified warning included)                                      | Implemented & verified | `data-narration` on SVG nodes; `DiagramVoice.test.tsx`                                                                                                   |
| Explore by touch (drag announces, double-tap activates)                                                         | Partial                | Implemented in `usePointerNarration`; no automated touch test; needs a real phone                                                                        |
| Spatial audio or landmark earcon on hover                                                                       | Missing                | Deliberately skipped (optional in spec)                                                                                                                  |

The setting is an ALO support with a manual override rather than a separate `pointerNarration` profile field, so
"Why this is on" and the profile page show it with no extra UI.

## §0.5 Local model base

| Capability                                                                        | Status                                 | Evidence                                                                                   |
| --------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| One priority gate for all local-LLM work (interactive first), wait timeout → busy | Implemented & verified                 | `limiters.BoundedSlotLimiter`, `app.state.llm_limiter`; `tests/test_limiters.py`           |
| `think: false`, cached model check (30 s), reset on errors                        | Implemented & verified                 | `providers/tutor.py`; `test_ollama_tutor.py` asserts the payload and one `/api/tags` call  |
| Default model `qwen3.5:4b-q4_K_M`                                                 | Implemented, needs hardware validation | Real smoke test in `docs/benchmarks/local-ai-smoke-2026-12-12.md`; no tutor benchmark yet  |
| Cross-process priority (student vs teacher server)                                | Missing                                | Each server has its own gate; Ollama queues between them (`shortcut:` comment in `app.py`) |

## §0.2 Student documents

| Capability                                                                                                                                          | Status                                            | Evidence                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Upload PDF, PNG/JPEG photo, DOCX, TXT/MD; magic bytes, size, encrypted PDF rejected                                                                 | Implemented & verified                            | `routes/student.py`, `ingest.py`; `tests/test_student_documents.py`                                                                            |
| Private to the uploading device (hashed 128-bit cookie); hidden from other devices, the class list and the teacher console; never taught to a class | Implemented & verified                            | `routes/deps.guard_owned_content` on every chapter router; ownership test                                                                      |
| Rate limit (per client address), retention prune on startup, teacher bulk delete                                                                    | Implemented & verified                            | `STUDENT_UPLOAD_RATE_PER_HOUR`, `STUDENT_LESSON_RETENTION_DAYS`; tests                                                                         |
| OCR of photos/scans with installed packs; "Auto" uses all installed packs; missing pack → exact install command                                     | Implemented & verified                            | `installed_ocr_languages`, `install_hint`; OCR photo test (skips without Tesseract)                                                            |
| Translation to English by local Qwen, original kept, numbers/units/formulas checked                                                                 | Implemented & verified (mocked) + real smoke test | `providers/translation.py`; tests with a fake translator; real run in `docs/benchmarks/`                                                       |
| "Show original" per paragraph with the machine-translation label                                                                                    | Implemented & verified                            | `ChapterText.tsx`; `DocumentsPage.test.tsx`                                                                                                    |
| "My documents" page: upload, announced progress, list, delete; offline message                                                                      | Implemented & verified                            | `routes/student/DocumentsPage.tsx`; Vitest with axe                                                                                            |
| Read aloud, ConceptFlow, key terms, tutor, practice questions on a student document                                                                 | Implemented (reused)                              | A student document is a chapter row, so `ChapterView` and the tutor work unchanged; tutor retrieval stays inside the document (ownership test) |
| Offline reading of a processed document                                                                                                             | Implemented (reused), not separately tested       | Opening a document saves it to IndexedDB like any chapter                                                                                      |
| Language detection                                                                                                                                  | Partial                                           | Script-based (Indian scripts); Latin-script languages other than English are not detected (`shortcut:` comment)                                |
| Vision OCR fallback (Qwen vision) for low-confidence pages                                                                                          | Missing                                           | Not built yet                                                                                                                                  |
| Audio/video lecture uploads → Whisper                                                                                                               | Missing                                           | Optional in spec; not built                                                                                                                    |
| Server TTS (Piper)                                                                                                                                  | Missing                                           | Optional; browser speech is the default. Disk is too full for voices (6.6 GB free)                                                             |
| Summary-first view for documents                                                                                                                    | Missing                                           | Not built                                                                                                                                      |

Directive difference: uploads are not encrypted at rest. Device ownership is a cookie, so clearing site data loses
access to one's own documents (they expire with retention).

## §0.3 Record → transcript → notes

| Capability                                                                                                 | Status                                            | Evidence                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Teacher: "Make class notes" after a class; notes attach to the chapter and students see them               | Implemented & verified                            | `POST /api/teacher/sessions/{id}/notes`, `LiveClass.tsx`; `tests/test_notes.py`                                                         |
| Student: "Record this lesson" (push to start/stop, visible indicator, "Ask your teacher before recording") | Implemented, needs hardware validation            | `components/notes/RecordLesson.tsx` using the shared `@saha/ui/microphone` (moved from the teacher app); Vitest; no real-microphone run |
| Student transcript via local Whisper under `AudioLimiter`; audio never stored                              | Implemented & verified (stand-in Whisper)         | `POST /api/student/recordings/{id}/audio`; test asserts nothing under `audio/`                                                          |
| Recording private to the device; teacher switch (default on)                                               | Implemented & verified                            | `server_settings.student_recording_allowed`; Dashboard toggle; tests                                                                    |
| Notes: strict schema, every point cites transcript lines, ungrounded points dropped                        | Implemented & verified (mocked) + real smoke test | `notes.py::validate_notes`; real Qwen run in `docs/benchmarks/` (11/11 points grounded)                                                 |
| Notes label, cited lines, Markdown download                                                                | Implemented & verified                            | `NotesPanel.tsx`; Vitest with axe                                                                                                       |
| PDF export, translating notes, notes in tutor/quiz                                                         | Missing                                           | Markdown only; notes are not indexed for the tutor yet                                                                                  |
| Long recordings                                                                                            | Partial                                           | Prompt keeps the last ~9,000 characters (`shortcut:` comment in `notes.py`)                                                             |

Migration v10 adds `notes` and `server_settings`. Notes are generated synchronously in the request (up to 120 s)
rather than as a persisted job.

## §0.4 Experimental sign view

| Capability                                                                                                                       | Status                          | Evidence                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Label "Experimental sign view (machine-generated) — may be inaccurate." on every render; never called an interpreter             | Implemented & verified          | `components/sign/SignView.tsx`; `SignView.test.tsx`; Accessibility page, README, SPEC updated                                                       |
| Finished caption lines only, one line behind; partials never sent                                                                | Implemented & verified          | `lineToSign`; unit test                                                                                                                             |
| Gloss by local Qwen (strict schema) or English word order, labelled which; cached per line, shared by all devices                | Implemented & verified (mocked) | `providers/sign.py`; `tests/test_sign.py`                                                                                                           |
| Gloss quality                                                                                                                    | **Unvalidated**                 | Real Qwen returned English word order with articles for both ISL and ASL (`docs/benchmarks/`). Quality is unvalidated until Deaf signers review it. |
| Teacher-verified lexicon clips (upload, replace, remove), teacher-protected; fingerspelling for everything else                  | Implemented & verified          | `/api/teacher/sign-lexicon`, `routes/SignLexicon.tsx`; tests (404 on :8000, 401 without login, magic bytes)                                         |
| Player: play/pause, speed 0.5–1.5×, show gloss text; Motion Off shows still text keyframes                                       | Implemented & verified          | `SignView.tsx`; Motion Off test                                                                                                                     |
| ALO `sign-view`: offered to Deaf & HoH with a reason, off until the learner turns it on; ISL default, ASL selectable per learner | Implemented & verified          | ALO rule + test; settings select                                                                                                                    |
| Sign view in the transcript (chapter) view                                                                                       | Missing                         | Only on the live caption page                                                                                                                       |
| Fingerspelling handshape images                                                                                                  | Missing                         | Letters are shown as text; no licensed alphabet assets are bundled (`docs/THIRD_PARTY.md`)                                                          |
| sign.mt renderer                                                                                                                 | Not integrated                  | Licence decision in `docs/THIRD_PARTY.md`                                                                                                           |

Migration v11 adds `sign_lexicon`.
