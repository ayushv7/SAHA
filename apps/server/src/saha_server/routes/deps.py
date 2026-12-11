"""Accessors for app state, shared by the route modules."""

from fastapi import HTTPException, Request, status

from saha_server.config import Settings
from saha_server.providers.diagram import PreVerifiedGraph
from saha_server.providers.tutor import CachedAnswers
from saha_server.quiz import QuizBank
from saha_server.repository import Repository
from saha_server.schemas import Diagram, DiagramNode


def repo_of(request: Request) -> Repository:
    repo: Repository = request.app.state.repo
    return repo


def settings_of(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def tutor_of(request: Request) -> CachedAnswers:
    tutor: CachedAnswers = request.app.state.tutor
    return tutor


def quizzes_of(request: Request) -> QuizBank:
    quizzes: QuizBank = request.app.state.quizzes
    return quizzes


def diagrams_of(request: Request) -> PreVerifiedGraph:
    diagrams: PreVerifiedGraph = request.app.state.diagrams
    return diagrams


def fingerprint(request: Request, chapter_id: int) -> str | None:
    """The chapter's PDF SHA-256; 404 if the chapter does not exist."""
    exists, pdf_sha256 = repo_of(request).pdf_fingerprint(chapter_id)
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chapter not found.")
    return pdf_sha256


def checked_diagrams(request: Request, pdf_sha256: str | None) -> list[Diagram]:
    """The chapter's diagrams, with labels a teacher has verified applied and marked verified."""
    verified = repo_of(request).verified_labels(pdf_sha256)

    def apply(diagram: Diagram, node: DiagramNode) -> DiagramNode:
        found = verified.get((diagram.id, node.id))
        if found is None:
            return node
        label, label_short = found
        return node.model_copy(
            update={"label": label, "label_short": label_short, "verified": True}
        )

    return [
        d.model_copy(update={"nodes": [apply(d, n) for n in d.nodes]})
        for d in diagrams_of(request).diagrams_for(pdf_sha256)
    ]
