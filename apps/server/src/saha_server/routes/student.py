"""Student server only: health, tutor questions, quiz sync, live captions and "My documents"."""

import asyncio
import secrets
from pathlib import Path
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)

from saha_server.ingest import delete_documents, docx_text, read_limited, run_upload_job
from saha_server.lan import lan_address
from saha_server.limiters import INTERACTIVE
from saha_server.observability import probe_readiness
from saha_server.pdf import UnreadablePdfError
from saha_server.providers.tutor import TutorBusyError, TutorUnavailableError
from saha_server.routes.deps import (
    DEVICE_COOKIE,
    chapter_questions_for,
    checked_diagrams,
    device_hash,
    diagrams_of,
    guard_owned_content,
    hash_device_token,
    repo_of,
    settings_of,
    tutor_of,
    upload_jobs_of,
)
from saha_server.schemas import (
    ChapterDetail,
    ChapterSummary,
    HealthResponse,
    ProviderStatus,
    QuizAttempt,
    ReadinessResponse,
    RejectedAttempt,
    StudentDocumentOptions,
    SyncResult,
    TutorAskRequest,
    TutorAskResponse,
    UploadJobStatus,
)
from saha_server.sessions import SessionHub
from saha_server.ulr_extractor import (
    image_to_single_page_pdf,
    install_hint,
    installed_ocr_languages,
    safe_filename,
    validate_pdf_bytes,
    validate_upload_signature,
)

# Every route with a chapter_id or file_id hides other devices' own documents.
router = APIRouter(dependencies=[Depends(guard_owned_content)])


@router.get("/api/health")
def health(request: Request) -> HealthResponse:
    speech = request.app.state.speech_factory()
    settings = settings_of(request)
    return HealthResponse(
        lan_host=settings.lan_host or lan_address(),
        environment=settings.app_env,
        providers=[
            ProviderStatus(kind="speech", name=speech.name, simulated=speech.simulated),
            tutor_of(request).status,
            diagrams_of(request).status,
        ],
    )


@router.get("/api/health/live")
def live() -> dict[str, str]:
    """Liveness: the process answers. Readiness is the route below."""
    return {"status": "live"}


@router.get("/api/ready")
@router.get("/api/health/ready")
def ready(request: Request, response: Response) -> ReadinessResponse:
    settings = settings_of(request)
    report = probe_readiness(
        db=request.app.state.db,
        settings=settings,
        speech=request.app.state.speech_factory(),
        tutor=tutor_of(request),
        diagrams=diagrams_of(request),
    )
    if report.status == "unavailable":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report


@router.post("/api/chapters/{chapter_id}/tutor/ask")
async def ask_tutor(request: Request, chapter_id: int, body: TutorAskRequest) -> TutorAskResponse:
    """Answers a chapter question using retrieved database passages and the configured tutor."""
    client = request.client.host if request.client else "unknown"
    allowed, retry_after = request.app.state.tutor_rate_limiter.check(client)
    if not allowed:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many tutor questions. Try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )
    exists, pdf_sha256, chunks = repo_of(request).chapter_chunks(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    diagram = (
        next(
            (d for d in checked_diagrams(request, pdf_sha256) if d.id == body.diagram_id),
            None,
        )
        if body.diagram_id
        else None
    )
    try:
        async with request.app.state.llm_limiter.slot(INTERACTIVE):
            return await tutor_of(request).ask(
                chapter_id,
                body.question,
                chunks,
                mode=body.mode,
                pdf_sha256=pdf_sha256,
                passage_ids=body.passage_ids,
                diagram=diagram,
                follow_up_context=body.follow_up_context,
            )
    except TutorBusyError as error:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            str(error),
            headers={"Retry-After": "2"},
        ) from error
    except TutorUnavailableError as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error


@router.post("/api/quiz-attempts")
def sync_attempts(request: Request, attempts: list[QuizAttempt]) -> SyncResult:
    """Accepts attempts queued on devices. Safe to retry: ids already stored are accepted again.

    Correctness is re-marked here from the quiz itself rather than trusted from the device.
    """
    repo = repo_of(request)
    accepted: list[QuizAttempt] = []
    rejected: list[RejectedAttempt] = []
    questions: dict[int, dict[str, int]] = {}
    for attempt in attempts:
        if attempt.chapter_id not in questions:
            bank = chapter_questions_for(request, attempt.chapter_id) or []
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


@router.websocket("/ws/sessions/{session_id}")
async def caption_socket(
    websocket: WebSocket,
    session_id: int,
    device: Annotated[str, Query(max_length=200)] = "",
) -> None:
    """Live captions for a student device. `device` is a short description, never a name."""
    hub: SessionHub = websocket.app.state.hub
    if hub.repo.session(session_id) is None:
        await websocket.close(code=4404, reason="Session not found")
        return
    await websocket.accept()
    if not await hub.subscribe(session_id, websocket, device):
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


# ---------- "My documents": a student's own files, private to this device (Spec2 §0.2) ----------

STUDENT_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg", ".txt", ".md", ".docx"}
_DEVICE_COOKIE_AGE_S = 365 * 24 * 3600


def _owned(request: Request, chapter_id: int) -> str:
    """The device hash, if `chapter_id` is this device's own document; otherwise 404."""
    mine = device_hash(request)
    exists, owner = repo_of(request).chapter_owner(chapter_id)
    if not exists or owner is None or owner != mine:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    return owner


@router.get("/api/student/documents/options")
def document_options(request: Request) -> StudentDocumentOptions:
    settings = settings_of(request)
    return StudentDocumentOptions(
        enabled=settings.student_uploads,
        ocr_languages=installed_ocr_languages(),
        translation=settings.translation != "off",
        max_upload_bytes=settings.max_upload_bytes,
    )


@router.get("/api/student/documents")
def list_documents(request: Request) -> list[ChapterSummary]:
    mine = device_hash(request)
    return repo_of(request).owned_chapters(mine) if mine else []


@router.post("/api/student/documents", status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    request: Request,
    response: Response,
    file: Annotated[UploadFile, File()],
    language: Annotated[str, Form(max_length=40)] = "auto",
    title: Annotated[str | None, Form(max_length=160)] = None,
) -> UploadJobStatus:
    settings = settings_of(request)
    if not settings.student_uploads:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Uploads are turned off on this server.")

    mine = device_hash(request)
    if mine is None:
        token = secrets.token_hex(16)  # 128 random bits; only its hash is stored
        mine = hash_device_token(token)
        response.set_cookie(
            DEVICE_COOKIE,
            token,
            max_age=_DEVICE_COOKIE_AGE_S,
            httponly=True,
            samesite="strict",
            secure=settings.secure_cookie,
        )
    # By address, not cookie: a client that drops its cookie must not get a fresh allowance.
    client = request.client.host if request.client else "unknown"
    allowed, retry_after = request.app.state.document_rate_limiter.check(client)
    if not allowed:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many uploads from this device. Try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )

    installed = installed_ocr_languages()
    if language == "auto":
        # Every installed pack at once: Tesseract then reads mixed-language pages too.
        ocr_language = "+".join(sorted(installed, key=lambda lang: lang != "eng")) or None
    elif language in installed:
        ocr_language = language
    elif language.isalpha() and len(language) == 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, install_hint(language))
    else:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a document language.")

    name = safe_filename(file.filename, "document.pdf")
    raw = await read_limited(file, settings.max_upload_bytes, "document")
    text: str | None = None
    pdf_bytes: bytes | None = None
    try:
        suffix, media_type = validate_upload_signature(name, raw, STUDENT_SUFFIXES)
        if suffix == ".pdf":
            pdf_bytes = raw
            total_pages = validate_pdf_bytes(raw)
        elif suffix in {".png", ".jpg", ".jpeg"}:
            pdf_bytes = image_to_single_page_pdf(raw, "png" if suffix == ".png" else "jpeg")
            total_pages = 1
        else:
            text = docx_text(raw) if suffix == ".docx" else raw.decode("utf-8")
            total_pages = 1
    except UnreadablePdfError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error

    jobs = upload_jobs_of(request)
    job = jobs.create(total_pages=total_pages, message=f"Queued {total_pages} page(s)...")
    task = asyncio.create_task(
        run_upload_job(
            job_id=job.job_id,
            jobs=jobs,
            ocr_semaphore=request.app.state.ocr_semaphore,
            settings=settings,
            repo=repo_of(request),
            subject="My documents",
            title=(title or "").strip() or Path(name).stem,
            educational_level=None,
            doc_name=name,
            doc_suffix=suffix,
            doc_media_type=media_type,
            raw_doc_bytes=raw,
            pdf_bytes=pdf_bytes,
            notes_file=None,
            ocr_language=ocr_language,
            owner_hash=mine,
            text=text,
            translator=request.app.state.translator,
            llm_limiter=request.app.state.llm_limiter,
        )
    )
    tasks: set[asyncio.Task[None]] = request.app.state.upload_tasks
    tasks.add(task)
    task.add_done_callback(tasks.discard)
    return job


@router.get("/api/student/documents/jobs/{job_id}")
def document_job(request: Request, job_id: str) -> UploadJobStatus:
    job = upload_jobs_of(request).get(job_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Upload job not found.")
    # A finished job names its chapter: only the owning device may read it.
    if job.chapter_id is not None:
        _owned(request, job.chapter_id)
    return job


@router.get("/api/student/documents/{chapter_id}")
def get_document(request: Request, chapter_id: int) -> ChapterDetail:
    _owned(request, chapter_id)
    detail = repo_of(request).chapter_detail(chapter_id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    return detail


@router.delete("/api/student/documents/{chapter_id}")
def delete_document(request: Request, chapter_id: int) -> dict[str, int]:
    _owned(request, chapter_id)
    delete_documents(repo_of(request), settings_of(request), [chapter_id])
    return {"deleted": chapter_id}
