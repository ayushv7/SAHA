"""Accessors for app state, shared by the route modules."""

from fastapi import HTTPException, Request, status

from saha_server.config import Settings
from saha_server.providers.diagram import DiagramExtractor
from saha_server.providers.speech import AudioLimiter, SpeechProvider
from saha_server.providers.tutor import TutorProvider
from saha_server.quiz import QuizBank, generate_ulr_questions
from saha_server.repository import Repository
from saha_server.schemas import Diagram, DiagramEdge, DiagramNode, QuizQuestion
from saha_server.upload_jobs import UploadJobStore


def repo_of(request: Request) -> Repository:
    repo: Repository = request.app.state.repo
    return repo


def settings_of(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def tutor_of(request: Request) -> TutorProvider:
    tutor: TutorProvider = request.app.state.tutor
    return tutor


def speech_of(request: Request) -> SpeechProvider:
    speech: SpeechProvider = request.app.state.speech
    return speech


def audio_limiter_of(request: Request) -> AudioLimiter:
    limiter: AudioLimiter = request.app.state.audio_limiter
    return limiter


def upload_jobs_of(request: Request) -> UploadJobStore:
    jobs: UploadJobStore = request.app.state.upload_jobs
    return jobs


def quizzes_of(request: Request) -> QuizBank:
    quizzes: QuizBank = request.app.state.quizzes
    return quizzes


def chapter_questions_for(request: Request, chapter_id: int) -> list[QuizQuestion] | None:
    """Verified fixture questions if present, otherwise deterministic ULR-grounded MCQs."""
    repo = repo_of(request)
    exists, pdf_sha256, chunks = repo.chapter_chunks(chapter_id)
    if not exists:
        return None
    fixed = quizzes_of(request).questions_for(pdf_sha256)
    if fixed:
        return fixed
    ulr = repo.chapter_ulr(chapter_id)
    return generate_ulr_questions(ulr, chunks, pdf_sha256=pdf_sha256 or "")


def diagrams_of(request: Request) -> DiagramExtractor:
    diagrams: DiagramExtractor = request.app.state.diagrams
    return diagrams


def fingerprint(request: Request, chapter_id: int) -> str | None:
    """The chapter's PDF SHA-256; 404 if the chapter does not exist."""
    exists, pdf_sha256 = repo_of(request).pdf_fingerprint(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return pdf_sha256


def checked_diagrams(request: Request, pdf_sha256: str | None) -> list[Diagram]:
    """The chapter's diagrams with teacher-verified labels and edges applied."""
    repo = repo_of(request)
    verified = repo.verified_labels(pdf_sha256)
    verified_edges = repo.verified_edges(pdf_sha256)

    def apply_node(diagram: Diagram, node: DiagramNode) -> DiagramNode:
        found = verified.get((diagram.id, node.id))
        if found is None:
            return node
        label, label_short = found
        return node.model_copy(
            update={
                "label": label,
                "label_short": label_short,
                "verified": True,
                "verification_state": "teacher-verified",
            }
        )

    def apply_edge(diagram: Diagram, edge: DiagramEdge) -> DiagramEdge:
        found = verified_edges.get((diagram.id, edge.id))
        if found is None:
            return edge
        conn_type, is_verified = found
        return edge.model_copy(
            update={
                "connection_type": conn_type if conn_type is not None else edge.connection_type,
                "verified": is_verified,
                "verification_state": "teacher-verified" if is_verified else "ocr-checked",
            }
        )

    merged: dict[str, Diagram] = {}
    candidates = [
        *diagrams_of(request).diagrams_for(pdf_sha256),
        *repo.extracted_diagrams(pdf_sha256),
    ]
    for diagram in candidates:
        merged[diagram.id] = diagram

    out: list[Diagram] = []
    for d in merged.values():
        nodes = [apply_node(d, n) for n in d.nodes]
        edges = [apply_edge(d, e) for e in d.edges]
        had_teacher_edit = any((d.id, n.id) in verified for n in d.nodes) or any(
            (d.id, e.id) in verified_edges for e in d.edges
        )
        all_checked = all(n.verified for n in nodes) and all(e.verified for e in edges)
        origin = "teacher-verified" if (had_teacher_edit and all_checked) else d.origin
        out.append(d.model_copy(update={"nodes": nodes, "edges": edges, "origin": origin}))
    return out
