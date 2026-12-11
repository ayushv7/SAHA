"""Read-only routes, on both servers (the teacher server puts them behind its login)."""

import logging
import sqlite3
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse

from saha_server.pages import page_layouts, render_page
from saha_server.routes.deps import (
    chapter_quiz_bundle,
    checked_diagrams,
    diagrams_of,
    fingerprint,
    guard_owned_content,
    repo_of,
    settings_of,
    tutor_of,
)
from saha_server.schemas import (
    ChapterDetail,
    ChapterSummary,
    DiagramSet,
    PageLayout,
    Quiz,
    SavedNotes,
    SessionStatus,
    SessionSummary,
    TutorPack,
    UlrDocument,
)
from saha_server.ulr import Provenance, UlrTextBlock

# Every route with a chapter_id or file_id hides other devices' own documents.
router = APIRouter(dependencies=[Depends(guard_owned_content)])
log = logging.getLogger(__name__)


@router.get("/api/chapters")
def list_chapters(request: Request) -> list[ChapterSummary]:
    return repo_of(request).list_chapters()


@router.get("/api/chapters/{chapter_id}")
def get_chapter(request: Request, chapter_id: int) -> ChapterDetail:
    detail = repo_of(request).chapter_detail(chapter_id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return detail


@router.get("/api/chapters/{chapter_id}/ulr")
def get_chapter_ulr(request: Request, chapter_id: int) -> UlrDocument:
    repo = repo_of(request)
    stored = repo.chapter_ulr(chapter_id)
    if stored is not None:
        return stored
    detail = repo.chapter_detail(chapter_id)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    _, pdf_sha256 = repo.pdf_fingerprint(chapter_id)
    pdf_file = next((f for f in detail.files if f.kind == "pdf"), None)
    pdf_chunks = [c for c in detail.chunks if c.source == "pdf"]
    return UlrDocument(
        chapter_id=detail.id,
        subject=detail.subject,
        title=detail.title,
        pdf_sha256=pdf_sha256 or "",
        original_filename=pdf_file.filename if pdf_file else "chapter.pdf",
        original_file_preserved=pdf_file is not None,
        text_blocks=[
            UlrTextBlock(
                id=f"chunk-{c.id}",
                kind="paragraph",
                text=c.text,
                provenance=Provenance(
                    page=c.page or 1,
                    method="heuristic",
                    origin="derived",
                    confidence=0.8,
                    uncertain=True,
                    uncertainty_reason="Synthesized from stored chunks for a legacy chapter.",
                ),
            )
            for c in pdf_chunks
        ],
        warnings=["Legacy chapter without stored ULR extraction; blocks synthesized from chunks."],
    )


@router.get("/api/chapters/{chapter_id}/tutor")
def tutor_pack(request: Request, chapter_id: int) -> TutorPack:
    """Pre-written answers for this chapter (empty if it is not one we have answers for)."""
    pdf_sha256 = fingerprint(request, chapter_id)
    tutor = tutor_of(request)
    return TutorPack(provider=tutor.status, answers=tutor.answers_for(pdf_sha256))


@router.get("/api/chapters/{chapter_id}/diagrams")
def chapter_diagrams(request: Request, chapter_id: int) -> DiagramSet:
    pdf_sha256 = fingerprint(request, chapter_id)
    try:
        return DiagramSet(
            extractor=diagrams_of(request).status, diagrams=checked_diagrams(request, pdf_sha256)
        )
    except sqlite3.Error as error:
        log.exception(
            "Diagram retrieval failed for chapter_id=%s (%s %s)",
            chapter_id,
            request.method,
            request.url.path,
        )
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Could not load chapter diagrams from the local database.",
        ) from error


@router.get("/api/chapters/{chapter_id}/quiz")
def chapter_quiz(request: Request, chapter_id: int) -> Quiz:
    bundle = chapter_quiz_bundle(request, chapter_id)
    if bundle is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    questions, verified, source_label = bundle
    return Quiz(questions=questions, verified=verified, source_label=source_label)


@router.get("/api/chapters/{chapter_id}/notes")
def chapter_notes(request: Request, chapter_id: int) -> list[SavedNotes]:
    """AI notes from recordings of this chapter (a student's own, or the class's)."""
    if not repo_of(request).chapter_owner(chapter_id)[0]:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return repo_of(request).chapter_notes(chapter_id)


def _chapter_pdf(request: Request, chapter_id: int) -> tuple[bytes, str | None]:
    repo = repo_of(request)
    detail = repo.chapter_detail(chapter_id)
    pdf = next((f for f in detail.files if f.kind == "pdf"), None) if detail else None
    stored = repo.stored_file(pdf.id) if pdf else None
    path = settings_of(request).files_dir / Path(stored.stored_name).name if stored else None
    if (
        path is None
        or not path.is_file()
        or stored is None
        or stored.media_type != "application/pdf"
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This chapter has no PDF pages.")
    return path.read_bytes(), repo.pdf_fingerprint(chapter_id)[1]


@router.get("/api/chapters/{chapter_id}/pages")
def chapter_pages(request: Request, chapter_id: int) -> list[PageLayout]:
    """The PDF's pages with sentence and diagram regions for hover reading."""
    pdf_bytes, pdf_sha256 = _chapter_pdf(request, chapter_id)
    return page_layouts(pdf_bytes, checked_diagrams(request, pdf_sha256))


@router.get("/api/chapters/{chapter_id}/pages/{number}.png")
def chapter_page_image(request: Request, chapter_id: int, number: int) -> Response:
    pdf_bytes, _ = _chapter_pdf(request, chapter_id)
    try:
        png = render_page(pdf_bytes, number)
    except ValueError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such page.") from error
    return Response(
        png, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"}
    )


@router.get("/files/{file_id}")
def download_file(request: Request, file_id: int) -> FileResponse:
    stored = repo_of(request).stored_file(file_id)
    path = settings_of(request).files_dir / stored.stored_name if stored else None
    if stored is None or path is None or not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    return FileResponse(
        path,
        media_type=stored.media_type,
        filename=stored.filename,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.get("/api/sessions")
def list_sessions(request: Request, status: SessionStatus = "live") -> list[SessionSummary]:
    return repo_of(request).list_sessions(status)


@router.get("/api/sessions/{session_id}")
def get_session(request: Request, session_id: int) -> SessionSummary:
    session = repo_of(request).session(session_id)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return session
