"""Student server only: health, tutor questions, quiz-attempt sync and live captions."""

from typing import Annotated

from fastapi import (
    APIRouter,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)

from saha_server.lan import lan_address
from saha_server.limiters import INTERACTIVE
from saha_server.observability import probe_readiness
from saha_server.providers.tutor import TutorBusyError, TutorUnavailableError
from saha_server.routes.deps import (
    chapter_questions_for,
    checked_diagrams,
    diagrams_of,
    repo_of,
    settings_of,
    tutor_of,
)
from saha_server.schemas import (
    HealthResponse,
    ProviderStatus,
    QuizAttempt,
    ReadinessResponse,
    RejectedAttempt,
    SyncResult,
    TutorAskRequest,
    TutorAskResponse,
)
from saha_server.sessions import SessionHub

router = APIRouter()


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
