"""TutorProvider: answers questions about a chapter, grounded in its text.

Implementations:
- CachedAnswers (default, simulated): retrieval runs in the browser (BM25 over the chapter's
  chunks); this server only hands out pre-written answers for chapters it recognises.
- LocalLLM and Gemini (online): planned; see the README roadmap.
"""

import json
import logging
from pathlib import Path

from pydantic import BaseModel, ValidationError

from saha_server.config import Settings
from saha_server.schemas import CachedAnswer, ProviderStatus

log = logging.getLogger(__name__)


class _AnswerFile(BaseModel):
    pdf_sha256: str
    answers: list[CachedAnswer]


class CachedAnswers:
    """Pre-written answers, keyed by the SHA-256 of the chapter PDF they were written for."""

    name = "Cached answers"
    simulated = True

    def __init__(self, by_pdf: dict[str, list[CachedAnswer]]) -> None:
        self.by_pdf = by_pdf

    @classmethod
    def from_dir(cls, directory: Path) -> "CachedAnswers":
        by_pdf: dict[str, list[CachedAnswer]] = {}
        for path in sorted(directory.glob("*.json")):
            try:
                parsed = _AnswerFile.model_validate(json.loads(path.read_text(encoding="utf-8")))
            except (ValidationError, json.JSONDecodeError):
                log.exception("Skipping invalid tutor file %s", path)
                continue
            by_pdf.setdefault(parsed.pdf_sha256, []).extend(parsed.answers)
        return cls(by_pdf)

    @property
    def status(self) -> ProviderStatus:
        return ProviderStatus(kind="tutor", name=self.name, simulated=self.simulated)

    def answers_for(self, pdf_sha256: str | None) -> list[CachedAnswer]:
        return self.by_pdf.get(pdf_sha256, []) if pdf_sha256 else []


def create_tutor_provider(settings: Settings) -> CachedAnswers:
    match settings.tutor:
        case "cached":
            return CachedAnswers.from_dir(settings.fixtures_dir / settings.tutor_dir)
