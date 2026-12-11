# Local AI Tutor Setup (Ollama)

SAHA supports a real local LLM tutor on the school server via [Ollama](https://ollama.com/), behind the `TutorProvider` interface (`TUTOR=ollama`).

- **Default (`TUTOR=cached`)**: Uses pre-written demo answers (`CachedAnswers`, `simulated=True`) for tests and demo mode.
- **Local LLM (`TUTOR=ollama`)**: Uses `OllamaTutor` (`simulated=False`), which calls Ollama's native `/api/chat` and `/api/tags` endpoints on the school server and labels answers as **Local model**.

SAHA **never** falls back to an external cloud model. Cached answers are only used when the student is offline (via browser MiniSearch and IndexedDB) or when local generation is unavailable and a grounded cached answer exists for the chapter.

---

## 1. Install Ollama and pull a model

Install Ollama on the school server machine (or host machine running Docker), start the Ollama service, and pull a small instruction-following model that supports structured JSON outputs:

```sh
# Example lightweight model suitable for school hardware
ollama pull qwen2.5:3b
```

Verify Ollama is listening locally:

```sh
curl http://127.0.0.1:11434/api/tags
```

---

## 2. Configure environment variables

Copy the example environment file if you have not already:

```sh
cp apps/server/.env.example apps/server/.env
```

Set `TUTOR=ollama` and the Ollama options in `apps/server/.env`:

```env
TUTOR=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:3b
OLLAMA_CONTEXT_LENGTH=4096
OLLAMA_TIMEOUT_SECONDS=30
OLLAMA_KEEP_ALIVE=5m
```

### Configuration reference

| Variable                 | Default                  | Meaning                                                             |
| ------------------------ | ------------------------ | ------------------------------------------------------------------- |
| `TUTOR`                  | `cached`                 | `cached` (simulated demo fixtures) or `ollama` (real local LLM)     |
| `OLLAMA_BASE_URL`        | `http://127.0.0.1:11434` | Base URL of the local Ollama server (`http://` or `https://`)       |
| `OLLAMA_MODEL`           | `qwen2.5:3b`             | Installed Ollama model tag to run                                   |
| `OLLAMA_CONTEXT_LENGTH`  | `4096`                   | Context window passed to Ollama (`options.num_ctx`, `512`–`131072`) |
| `OLLAMA_TIMEOUT_SECONDS` | `30`                     | Explicit HTTP timeout for Ollama requests (`> 0`–`300` seconds)     |
| `OLLAMA_KEEP_ALIVE`      | `5m`                     | How long Ollama keeps the model loaded in memory (`keep_alive`)     |

---

## 3. Run SAHA with the local model

### Development mode

From the repository root:

```sh
npm run dev
```

- Student app: `http://localhost:5173` (API `:8000`)
- Teacher console: `http://localhost:5174` (API `:8001`)

### Docker Compose (school-server mode)

When running SAHA in Docker while Ollama runs on the host machine, pass `TUTOR=ollama` and point `OLLAMA_BASE_URL` at the host (on Linux you may also need Ollama bound to `0.0.0.0:11434` or `--add-host=host.docker.internal:host-gateway`):

```sh
LAN_HOST=192.168.1.20 TUTOR=ollama OLLAMA_BASE_URL=http://host.docker.internal:11434 docker compose up --build
```

---

## 4. How grounding, citations, and fallback work

1. **Retrieval & database validation**: When a student asks a question (`POST /api/chapters/{chapter_id}/tutor/ask`), the backend retrieves at most **3** relevant passages from SQLite using BM25 (any `passage_ids` sent by the browser are validated against the stored chapter's rows; client-supplied source text or citation metadata is never accepted).
2. **Evidence gating**: If no matching passages are found or term coverage is below `0.6`, the tutor abstains immediately (`I can't verify that from this chapter`) without calling Ollama.
3. **Model availability check & structured generation**: `OllamaTutor` checks `GET /api/tags` to confirm Ollama is reachable and `OLLAMA_MODEL` is installed locally, then calls `POST /api/chat` with a JSON schema (`sufficient_evidence`, per-sentence `text`, `passage_id`, and `quote`) and mode instructions (`standard`, `simpler`, `example`, `steps`).
4. **Citation validation**: Every returned `passage_id` and quote is verified against the stored chapter passages in SQLite. Page numbers, passage IDs, chapter IDs, and exact character spans (`start`/`end`) come strictly from the database. Unverified citations or ungrounded text cause the tutor to abstain rather than fabricate references.
5. **Origin & fallback honesty**:
   - **Local model** (`simulated=False`) is shown **only** when a real Ollama `/api/chat` request succeeds and passes citation validation. `Demo mode` no longer lists the AI tutor as simulated.
   - When Ollama is unreachable, times out, lacks the configured model, or when the student device is **offline**, SAHA falls back to pre-written cached answers (using browser-side MiniSearch + IndexedDB offline) if a grounded cached answer exists, labeled **Cached · offline**—or reports a clear unavailability error if no cached answer exists.

---

## 5. Verification

Check `/api/health` while the server is running:

```sh
curl http://127.0.0.1:8000/api/health
```

The `tutor` provider entry should show:

```json
{ "kind": "tutor", "name": "Local model", "simulated": false }
```

Automated tests use a mocked in-process Ollama HTTP endpoint and require **no** model downloads:

```sh
npm run ci
```
