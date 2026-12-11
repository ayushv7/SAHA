"""Practice quizzes, keyed like the tutor's answers by the SHA-256 of the chapter PDF."""

import json
import logging
from pathlib import Path

from pydantic import BaseModel, ValidationError

from saha_server.schemas import QuizQuestion

log = logging.getLogger(__name__)


class _QuizFile(BaseModel):
    pdf_sha256: str
    questions: list[QuizQuestion]


class QuizBank:
    def __init__(self, by_pdf: dict[str, list[QuizQuestion]]) -> None:
        self.by_pdf = by_pdf

    @classmethod
    def from_dir(cls, directory: Path) -> "QuizBank":
        by_pdf: dict[str, list[QuizQuestion]] = {}
        for path in sorted(directory.glob("*.json")):
            try:
                parsed = _QuizFile.model_validate(json.loads(path.read_text(encoding="utf-8")))
            except (ValidationError, json.JSONDecodeError):
                log.exception("Skipping invalid quiz file %s", path)
                continue
            by_pdf.setdefault(parsed.pdf_sha256, []).extend(parsed.questions)
        return cls(by_pdf)

    def questions_for(self, pdf_sha256: str | None) -> list[QuizQuestion]:
        return self.by_pdf.get(pdf_sha256, []) if pdf_sha256 else []
