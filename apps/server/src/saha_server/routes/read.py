"""Read-only routes, on both servers (the teacher server puts them behind its login)."""

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse

from saha_server.routes.deps import (
    checked_diagrams,
    diagrams_of,
    fingerprint,
    quizzes_of,
    repo_of,
    settings_of,
    tutor_of,
)
from saha_server.schemas import (
    ChapterDetail,
    ChapterSummary,
    DiagramSet,
    Quiz,
    SessionStatus,
    SessionSummary,
    TutorPack,
)

router = APIRouter()


@router.get("/api/chapters")
def list_chapters(request: Request) -> list[ChapterSummary]:
    return repo_of(request).list_chapters()


@router.get("/api/chapters/{chapter_id}")
def get_chapter(request: Request, chapter_id: int) -> ChapterDetail:
    detail = repo_of(request).chapter_detail(chapter_id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return detail


@router.get("/api/chapters/{chapter_id}/tutor")
def tutor_pack(request: Request, chapter_id: int) -> TutorPack:
    """Pre-written answers for this chapter (empty if it is not one we have answers for)."""
    pdf_sha256 = fingerprint(request, chapter_id)
    tutor = tutor_of(request)
    return TutorPack(provider=tutor.status, answers=tutor.answers_for(pdf_sha256))


@router.get("/api/chapters/{chapter_id}/diagrams")
def chapter_diagrams(request: Request, chapter_id: int) -> DiagramSet:
    pdf_sha256 = fingerprint(request, chapter_id)
    return DiagramSet(
        extractor=diagrams_of(request).status, diagrams=checked_diagrams(request, pdf_sha256)
    )


@router.get("/api/chapters/{chapter_id}/quiz")
def chapter_quiz(request: Request, chapter_id: int) -> Quiz:
    return Quiz(questions=quizzes_of(request).questions_for(fingerprint(request, chapter_id)))


@router.get("/files/{file_id}")
def download_file(request: Request, file_id: int) -> FileResponse:
    stored = repo_of(request).stored_file(file_id)
    path = settings_of(request).files_dir / stored.stored_name if stored else None
    if stored is None or path is None or not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    return FileResponse(path, media_type=stored.media_type, filename=stored.filename)


@router.get("/api/sessions")
def list_sessions(request: Request, status: SessionStatus = "live") -> list[SessionSummary]:
    return repo_of(request).list_sessions(status)


@router.get("/api/sessions/{session_id}")
def get_session(request: Request, session_id: int) -> SessionSummary:
    session = repo_of(request).session(session_id)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return session
