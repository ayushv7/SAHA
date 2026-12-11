"""Teacher server only (SPEC "Servers"): sign-in, uploads, classes, review and insights.

Everything except health and sign-in needs a teacher login; writes also need the CSRF token.
"""

import asyncio
import contextlib
import hashlib
import uuid
from pathlib import Path
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)

from saha_server.auth import (
    LoginLimiter,
    current_csrf,
    end_login,
    hash_pin,
    pin_matches,
    require_teacher,
    start_login,
    teacher_websocket_allowed,
)
from saha_server.chunking import TextChunk, chunk_notes, chunk_pages
from saha_server.lan import lan_address
from saha_server.pdf import UnreadablePdfError, extract_pages
from saha_server.repository import NewFile, SessionAlreadyLiveError
from saha_server.routes.deps import (
    checked_diagrams,
    fingerprint,
    quizzes_of,
    repo_of,
    settings_of,
)
from saha_server.schemas import (
    AuthStatus,
    ChapterDetail,
    ChapterFile,
    ChapterInsights,
    ChunkSource,
    CorrectLineRequest,
    Overview,
    PinRequest,
    ReviewItem,
    SessionSummary,
    StartSessionRequest,
    TeacherHealth,
    TopicInsight,
    TranscriptLine,
    VerifyLabelRequest,
)

public = APIRouter()
router = APIRouter(dependencies=[Depends(require_teacher)])

NOTES_SUFFIXES = {".txt", ".md"}
SHARED_TYPES = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}
# How often the live-class monitor re-reads captions and devices written by the student server.
MONITOR_POLL_S = 0.5


def _limiter(request: Request) -> LoginLimiter:
    limiter: LoginLimiter = request.app.state.limiter
    return limiter


def _client(request: Request) -> str:
    return request.client.host if request.client else "unknown"


# ---------- health and sign-in (no login needed) ----------


@public.get("/api/teacher/health")
def teacher_health(request: Request) -> TeacherHealth:
    settings = settings_of(request)
    return TeacherHealth(
        lan_host=settings.lan_host or lan_address(),
        student_port=settings.student_public_port or settings.port,
        pin_set=repo_of(request).pin_hash() is not None,
    )


@public.get("/api/teacher/auth")
def auth_status(request: Request) -> AuthStatus:
    repo = repo_of(request)
    csrf = current_csrf(repo, request.cookies)
    return AuthStatus(
        pin_set=repo.pin_hash() is not None, logged_in=csrf is not None, csrf_token=csrf
    )


@public.post("/api/teacher/auth/setup")
def set_up_pin(request: Request, response: Response, body: PinRequest) -> AuthStatus:
    """First run only: sets the teacher PIN and logs in."""
    repo = repo_of(request)
    if not repo.set_pin_hash(hash_pin(body.pin)):
        raise HTTPException(status.HTTP_409_CONFLICT, "A PIN is already set. Log in instead.")
    csrf = start_login(repo, response, settings_of(request).secure_cookie)
    return AuthStatus(pin_set=True, logged_in=True, csrf_token=csrf)


@public.post("/api/teacher/auth/login")
def log_in(request: Request, response: Response, body: PinRequest) -> AuthStatus:
    repo = repo_of(request)
    limiter = _limiter(request)
    client = _client(request)
    wait = limiter.retry_after(client)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many attempts. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )
    pin_hash = repo.pin_hash()
    if pin_hash is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "No PIN is set yet. Set one first.")
    if not pin_matches(pin_hash, body.pin):
        limiter.failed(client)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That PIN is not right.")
    limiter.succeeded(client)
    csrf = start_login(repo, response, settings_of(request).secure_cookie)
    return AuthStatus(pin_set=True, logged_in=True, csrf_token=csrf)


@router.post("/api/teacher/auth/logout")
def log_out(request: Request, response: Response) -> AuthStatus:
    end_login(repo_of(request), request, response)
    return AuthStatus(pin_set=True, logged_in=False)


# ---------- uploads ----------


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


@router.post("/api/teacher/chapters", status_code=status.HTTP_201_CREATED)
async def upload_chapter(
    request: Request,
    subject: Annotated[str, Form(min_length=1, max_length=80)],
    title: Annotated[str, Form(min_length=1, max_length=160)],
    pdf: Annotated[UploadFile, File()],
    notes: Annotated[UploadFile | None, File()] = None,
) -> ChapterDetail:
    settings = settings_of(request)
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

    repo = repo_of(request)
    pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    chapter_id = repo.create_chapter(subject, title, pdf_sha256, new_files, chunks)
    detail = repo.chapter_detail(chapter_id)
    if detail is None:  # deleted between insert and read
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return detail


@router.post("/api/teacher/chapters/{chapter_id}/files", status_code=status.HTTP_201_CREATED)
async def share_file(
    request: Request, chapter_id: int, file: Annotated[UploadFile, File()]
) -> ChapterFile:
    """Shares a file with the class: it appears in the chapter for every student."""
    settings = settings_of(request)
    name = Path(file.filename or "shared").name
    suffix = Path(name).suffix.lower()
    media_type = SHARED_TYPES.get(suffix)
    if media_type is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Share a PDF, text, Markdown, PNG or JPEG file.",
        )
    data = await _read_limited(file, settings.max_upload_bytes, "file")
    settings.files_dir.mkdir(parents=True, exist_ok=True)
    added = repo_of(request).add_file(
        chapter_id,
        NewFile(
            kind="shared",
            filename=name,
            stored_name=_store(settings.files_dir, data, suffix),
            media_type=media_type,
            size_bytes=len(data),
        ),
    )
    if added is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return added


# ---------- classes ----------


@router.post("/api/teacher/sessions", status_code=status.HTTP_201_CREATED)
def start_session(request: Request, body: StartSessionRequest) -> SessionSummary:
    """Starts a class. The student server sees it within a second and begins the captions."""
    try:
        session = repo_of(request).create_session(body.chapter_id)
    except SessionAlreadyLiveError as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A class is already live for this chapter."
        ) from error
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return session


@router.post("/api/teacher/sessions/{session_id}/end")
def end_session(request: Request, session_id: int) -> SessionSummary:
    """Ends a class; the student server stops captions and students are told it ended."""
    ended = repo_of(request).end_session(session_id)
    if ended is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return ended


@router.put("/api/teacher/sessions/{session_id}/lines/{seq}")
def correct_line(
    request: Request, session_id: int, seq: int, body: CorrectLineRequest
) -> TranscriptLine:
    line = repo_of(request).correct_line(session_id, seq, body.text.strip())
    if line is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transcript line not found.")
    return line


@public.websocket("/ws/teacher/sessions/{session_id}")
async def monitor_class(websocket: WebSocket, session_id: int) -> None:
    """Caption monitor and joined devices, read from the shared database every half second."""
    if not teacher_websocket_allowed(websocket):
        await websocket.close(code=4401, reason="Log in first")
        return
    repo = websocket.app.state.repo
    session = repo.session(session_id)
    if session is None:
        await websocket.close(code=4404, reason="Session not found")
        return
    await websocket.accept()
    lines = repo.lines(session_id)
    devices = repo.devices(session_id)
    await websocket.send_json(
        {
            "type": "hello",
            "session_id": session_id,
            "status": session.status,
            "lines": [line.model_dump() for line in lines],
        }
    )
    await websocket.send_json({"type": "devices", "devices": [d.model_dump() for d in devices]})
    last_seq = lines[-1].seq if lines else 0
    listener = asyncio.create_task(websocket.receive_text())
    try:
        while session is not None and session.status == "live":
            done, _ = await asyncio.wait({listener}, timeout=MONITOR_POLL_S)
            if done:
                break  # the console closed the socket
            for line in repo.lines(session_id):
                if line.seq > last_seq:
                    await websocket.send_json({"type": "final", "line": line.model_dump()})
                    last_seq = line.seq
            now = repo.devices(session_id)
            if now != devices:
                devices = now
                await websocket.send_json(
                    {"type": "devices", "devices": [d.model_dump() for d in devices]}
                )
            session = repo.session(session_id)
        if session is not None and session.status == "ended":
            await websocket.send_json({"type": "end"})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        listener.cancel()
        with contextlib.suppress(asyncio.CancelledError, WebSocketDisconnect, RuntimeError):
            await listener
        with contextlib.suppress(RuntimeError):
            await websocket.close()


# ---------- diagram review ----------


@router.get("/api/teacher/diagrams/review")
def review_queue(request: Request) -> list[ReviewItem]:
    """Every diagram label nobody has checked yet, across all chapters."""
    repo = repo_of(request)
    items: list[ReviewItem] = []
    for chapter in repo.list_chapters():
        pdf_sha256 = fingerprint(request, chapter.id)
        for diagram in checked_diagrams(request, pdf_sha256):
            items.extend(
                ReviewItem(
                    chapter_id=chapter.id,
                    chapter_title=chapter.title,
                    diagram_id=diagram.id,
                    diagram_title=diagram.title,
                    node_id=node.id,
                    label=node.label,
                    label_short=node.label_short,
                    page=node.page,
                    detail=node.detail,
                )
                for node in diagram.nodes
                if not node.verified
            )
    return items


@router.post("/api/teacher/diagrams/{chapter_id}/{diagram_id}/{node_id}/verify")
def verify_label(
    request: Request, chapter_id: int, diagram_id: str, node_id: str, body: VerifyLabelRequest
) -> ReviewItem:
    """Confirms or corrects a label; the graph then counts it as teacher-verified."""
    pdf_sha256 = fingerprint(request, chapter_id)
    for diagram in checked_diagrams(request, pdf_sha256):
        if diagram.id != diagram_id:
            continue
        for node in diagram.nodes:
            if node.id == node_id and pdf_sha256:
                repo_of(request).verify_label(
                    pdf_sha256, diagram_id, node_id, body.label.strip(), body.label_short.strip()
                )
                chapter = repo_of(request).chapter_detail(chapter_id)
                return ReviewItem(
                    chapter_id=chapter_id,
                    chapter_title=chapter.title if chapter else "",
                    diagram_id=diagram_id,
                    diagram_title=diagram.title,
                    node_id=node_id,
                    label=body.label.strip(),
                    label_short=body.label_short.strip(),
                    page=node.page,
                    detail=node.detail,
                )
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Diagram label not found.")


# ---------- insights and overview ----------


@router.get("/api/teacher/insights/{chapter_id}")
def chapter_insights(request: Request, chapter_id: int) -> ChapterInsights:
    """Topic mastery across the class. Aggregate only: no per-student data exists."""
    pdf_sha256 = fingerprint(request, chapter_id)
    repo = repo_of(request)
    chapter = repo.chapter_detail(chapter_id)
    by_question = repo.answers_by_question(chapter_id)
    topics: dict[str, TopicInsight] = {}
    for question in quizzes_of(request).questions_for(pdf_sha256):
        answers, correct = by_question.get(question.id, (0, 0))
        topic = topics.setdefault(
            question.topic, TopicInsight(topic=question.topic, answers=0, correct=0)
        )
        topic.answers += answers
        topic.correct += correct
    return ChapterInsights(
        chapter_id=chapter_id,
        chapter_title=chapter.title if chapter else "",
        answers=sum(t.answers for t in topics.values()),
        topics=list(topics.values()),
    )


@router.get("/api/teacher/overview")
def overview(request: Request) -> Overview:
    repo = repo_of(request)
    chapters, classes, answers, correct = repo.totals()
    live = repo.list_sessions("live")
    return Overview(
        chapters=chapters,
        classes_held=classes,
        answers=answers,
        correct=correct,
        live=live[0] if live else None,
        recent=repo.recent_chapters(),
    )
