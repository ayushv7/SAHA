"""Student server only: health, quiz-attempt sync and live captions (SPEC "Servers")."""

from typing import Annotated

from fastapi import APIRouter, Query, Request, WebSocket, WebSocketDisconnect

from saha_server.lan import lan_address
from saha_server.routes.deps import diagrams_of, quizzes_of, repo_of, settings_of, tutor_of
from saha_server.schemas import (
    HealthResponse,
    ProviderStatus,
    QuizAttempt,
    RejectedAttempt,
    SyncResult,
)
from saha_server.sessions import SessionHub

router = APIRouter()


@router.get("/api/health")
def health(request: Request) -> HealthResponse:
    speech = request.app.state.speech_factory()
    settings = settings_of(request)
    return HealthResponse(
        lan_host=settings.lan_host or lan_address(),
        providers=[
            ProviderStatus(kind="speech", name=speech.name, simulated=speech.simulated),
            tutor_of(request).status,
            diagrams_of(request).status,
        ],
    )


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
            exists, pdf_sha256 = repo.pdf_fingerprint(attempt.chapter_id)
            bank = quizzes_of(request).questions_for(pdf_sha256) if exists else []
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
