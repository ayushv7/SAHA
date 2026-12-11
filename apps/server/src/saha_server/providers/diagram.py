"""DiagramExtractor: turns a chapter's diagrams into graphs DiagramVoice can navigate.

Implementations:
- PreVerifiedGraph (default, simulated): hand-checked graphs from fixtures/diagrams/*.json,
  matched to chapters by the SHA-256 of their PDF.
- GeminiVision + OCR: planned; see the README roadmap. Its labels would arrive unverified.
"""

import json
import logging
from pathlib import Path

from pydantic import BaseModel, ValidationError

from saha_server.config import Settings
from saha_server.schemas import Diagram, ProviderStatus

log = logging.getLogger(__name__)


class _DiagramFile(BaseModel):
    pdf_sha256: str
    diagrams: list[Diagram]


class PreVerifiedGraph:
    name = "Pre-verified graph"
    simulated = True

    def __init__(self, by_pdf: dict[str, list[Diagram]]) -> None:
        self.by_pdf = by_pdf

    @classmethod
    def from_dir(cls, directory: Path) -> "PreVerifiedGraph":
        by_pdf: dict[str, list[Diagram]] = {}
        for path in sorted(directory.glob("*.json")):
            try:
                parsed = _DiagramFile.model_validate(json.loads(path.read_text(encoding="utf-8")))
            except (ValidationError, json.JSONDecodeError):
                log.exception("Skipping invalid diagram file %s", path)
                continue
            by_pdf.setdefault(parsed.pdf_sha256, []).extend(parsed.diagrams)
        return cls(by_pdf)

    @property
    def status(self) -> ProviderStatus:
        return ProviderStatus(kind="diagram", name=self.name, simulated=self.simulated)

    def diagrams_for(self, pdf_sha256: str | None) -> list[Diagram]:
        return self.by_pdf.get(pdf_sha256, []) if pdf_sha256 else []


def create_diagram_extractor(settings: Settings) -> PreVerifiedGraph:
    match settings.diagram:
        case "preverified":
            return PreVerifiedGraph.from_dir(settings.fixtures_dir / settings.diagram_dir)
