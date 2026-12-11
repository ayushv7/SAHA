"""HTTP and WebSocket routes."""

import hashlib
import uuid
from pathlib import Path
from typing import Annotated

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import FileResponse

from saha_server.chunking import TextChunk, chunk_notes, chunk_pages
from saha_server.config import Settings
from saha_server.pdf import UnreadablePdfError, extract_pages
from saha_server.providers.diagram import PreVerifiedGraph
from saha_server.providers.tutor import CachedAnswers
from saha_server.quiz import QuizBank
from saha_server.repository import NewFile, Repository, SessionAlreadyLiveError
from saha_server.schemas import (
    ChapterDetail,
    ChapterSummary,
    ChunkSource,
    DiagramSet,
    HealthResponse,
    ProviderStatus,
    Quiz,
    QuizAttempt,
    RejectedAttempt,
    SessionStatus,
    SessionSummary,
    StartSessionRequest,
    SyncResult,
    TutorPack,
)
from saha_server.sessions import Role, SessionHub

router = APIRouter()

NOTES_SUFFIXES = {".txt", ".md"}


def _repo(request: Request) -> Repository:
    repo: Repository = request.app.state.repo
    return repo


def _hub(request: Request) -> SessionHub:
    hub: SessionHub = request.app.state.hub
    return hub


def _tutor(request: Request) -> CachedAnswers:
    tutor: CachedAnswers = request.app.state.tutor
    return tutor


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


@router.get("/api/health")
def health(request: Request) -> HealthResponse:
    speech = request.app.state.speech_factory()
    return HealthResponse(
        lan_host=_settings(request).public_host,
        providers=[
            ProviderStatus(kind="speech", name=speech.name, simulated=speech.simulated),
            _tutor(request).status,
            _diagrams(request).status,
        ],
    )


# ---------- chapters ----------


async def _read_limited(upload: UploadFile, limit: int, label: str) -> bytes:
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"The {label} is larger than {limit // (1024 * 1024)} MB.",
        )
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"The {label} is empty.")
    return data


def _store(files_dir: Path, data: bytes, suffix: str) -> str:
    stored_name = f"{uuid.uuid4().hex}{suffix}"
    (files_dir / stored_name).write_bytes(data)
    return stored_name


@router.post("/api/chapters", status_code=status.HTTP_201_CREATED)
async def upload_chapter(
    request: Request,
    subject: Annotated[str, Form(min_length=1, max_length=80)],
    title: Annotated[str, Form(min_length=1, max_length=160)],
    pdf: Annotated[UploadFile, File()],
    notes: Annotated[UploadFile | None, File()] = None,
) -> ChapterDetail:
    settings = _settings(request)
    subject, title = subject.strip(), title.strip()
    if not subject or not title:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a subject and a chapter title."
        )

    pdf_name = Path(pdf.filename or "chapter.pdf").name
    if not pdf_name.lower().endswith(".pdf"):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The chapter file must be a PDF."
        )
    pdf_bytes = await _read_limited(pdf, settings.max_upload_bytes, "PDF")
    try:
        pages = extract_pages(pdf_bytes)
    except UnreadablePdfError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error

    chunks: list[tuple[ChunkSource, TextChunk]] = [("pdf", c) for c in chunk_pages(pages)]
    files_dir = settings.files_dir
    files_dir.mkdir(parents=True, exist_ok=True)
    new_files = [
        NewFile(
            kind="pdf",
            filename=pdf_name,
            stored_name=_store(files_dir, pdf_bytes, ".pdf"),
            media_type="application/pdf",
            size_bytes=len(pdf_bytes),
        )
    ]

    if notes is not None and notes.filename:
        notes_name = Path(notes.filename).name
        suffix = Path(notes_name).suffix.lower()
        if suffix not in NOTES_SUFFIXES:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Notes must be a .txt or .md file."
            )
        notes_bytes = await _read_limited(notes, settings.max_upload_bytes, "notes file")
        try:
            notes_text = notes_bytes.decode("utf-8")
        except UnicodeDecodeError as error:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Notes must be saved as UTF-8 text."
            ) from error
        chunks.extend(("notes", c) for c in chunk_notes(notes_text))
        new_files.append(
            NewFile(
                kind="notes",
                filename=notes_name,
                stored_name=_store(files_dir, notes_bytes, suffix),
                media_type="text/markdown" if suffix == ".md" else "text/plain",
                size_bytes=len(notes_bytes),
            )
        )

    repo = _repo(request)
    pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    chapter_id = repo.create_chapter(subject, title, pdf_sha256, new_files, chunks)
    detail = repo.chapter_detail(chapter_id)
    if detail is None:  # deleted between insert and read
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return detail


@router.get("/api/chapters")
def list_chapters(request: Request) -> list[ChapterSummary]:
    return _repo(request).list_chapters()


@router.get("/api/chapters/{chapter_id}")
def get_chapter(request: Request, chapter_id: int) -> ChapterDetail:
    detail = _repo(request).chapter_detail(chapter_id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return detail


@router.get("/api/chapters/{chapter_id}/tutor")
def tutor_pack(request: Request, chapter_id: int) -> TutorPack:
    """Pre-written answers for this chapter (empty if it is not one we have answers for)."""
    exists, pdf_sha256 = _repo(request).pdf_fingerprint(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    tutor = _tutor(request)
    return TutorPack(provider=tutor.status, answers=tutor.answers_for(pdf_sha256))


def _diagrams(request: Request) -> PreVerifiedGraph:
    diagrams: PreVerifiedGraph = request.app.state.diagrams
    return diagrams


@router.get("/api/chapters/{chapter_id}/diagrams")
def chapter_diagrams(request: Request, chapter_id: int) -> DiagramSet:
    exists, pdf_sha256 = _repo(request).pdf_fingerprint(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    extractor = _diagrams(request)
    return DiagramSet(extractor=extractor.status, diagrams=extractor.diagrams_for(pdf_sha256))


def _quizzes(request: Request) -> QuizBank:
    quizzes: QuizBank = request.app.state.quizzes
    return quizzes


@router.get("/api/chapters/{chapter_id}/quiz")
def chapter_quiz(request: Request, chapter_id: int) -> Quiz:
    exists, pdf_sha256 = _repo(request).pdf_fingerprint(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return Quiz(questions=_quizzes(request).questions_for(pdf_sha256))


@router.post("/api/quiz-attempts")
def sync_attempts(request: Request, attempts: list[QuizAttempt]) -> SyncResult:
    """Accepts attempts queued on devices. Safe to retry: ids already stored are accepted again.

    Correctness is re-marked here from the quiz itself rather than trusted from the device.
    """
    repo = _repo(request)
    accepted: list[QuizAttempt] = []
    rejected: list[RejectedAttempt] = []
    questions: dict[int, dict[str, int]] = {}
    for attempt in attempts:
        if attempt.chapter_id not in questions:
            exists, pdf_sha256 = repo.pdf_fingerprint(attempt.chapter_id)
            bank = _quizzes(request).questions_for(pdf_sha256) if exists else []
            questions[attempt.chapter_id] = {q.id: q.answer_index for q in bank}
        answer_index = questions[attempt.chapter_id].get(attempt.question_id)
        if answer_index is None:
            rejected.append(RejectedAttempt(id=attempt.id, reason="Unknown chapter or question."))
            continue
        accepted.append(
            attempt.model_copy(update={"correct": attempt.chosen_index == answer_index})
        )
    repo.save_attempts(accepted)
    return SyncResult(accepted=[a.id for a in accepted], rejected=rejected)


@router.get("/files/{file_id}")
def download_file(request: Request, file_id: int) -> FileResponse:
    stored = _repo(request).stored_file(file_id)
    path = _settings(request).files_dir / stored.stored_name if stored else None
    if stored is None or path is None or not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    return FileResponse(path, media_type=stored.media_type, filename=stored.filename)


# ---------- sessions ----------


@router.post("/api/sessions", status_code=status.HTTP_201_CREATED)
async def start_session(request: Request, body: StartSessionRequest) -> SessionSummary:
    try:
        session = _repo(request).create_session(body.chapter_id)
    except SessionAlreadyLiveError as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A session is already live for this chapter. Open it from “Live now”.",
        ) from error
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    _hub(request).start(session.id)
    return session


@router.get("/api/sessions")
def list_sessions(request: Request, status: SessionStatus = "live") -> list[SessionSummary]:
    return _repo(request).list_sessions(status)


@router.get("/api/sessions/{session_id}")
def get_session(request: Request, session_id: int) -> SessionSummary:
    session = _repo(request).session(session_id)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return session


@router.post("/api/sessions/{session_id}/end")
async def end_session(request: Request, session_id: int) -> SessionSummary:
    repo = _repo(request)
    if repo.session(session_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    await _hub(request).end(session_id)
    ended = repo.session(session_id)
    if ended is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return ended


@router.websocket("/ws/sessions/{session_id}")
async def caption_socket(
    websocket: WebSocket,
    session_id: int,
    role: Annotated[Role, Query()] = "student",
    device: Annotated[str, Query(max_length=200)] = "",
) -> None:
    """Live captions. Teacher screens (role=teacher) also receive the connected-devices list."""
    hub: SessionHub = websocket.app.state.hub
    if hub.repo.session(session_id) is None:
        await websocket.close(code=4404, reason="Session not found")
        return
    await websocket.accept()
    if not await hub.subscribe(session_id, websocket, role, device):
        await websocket.close()
        return
    try:
        while True:
            await websocket.receive_text()  # clients only listen; this waits for disconnect
    except (WebSocketDisconnect, RuntimeError):
        # RuntimeError: the hub already closed the socket because the session ended.
        pass
    finally:
        await hub.unsubscribe(session_id, websocket)
