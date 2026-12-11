"""DiagramExtractor: converts textbook diagrams into navigable, teacher-checked graphs.

Implementations:
- PreVerifiedGraph (default, simulated): hand-checked graphs from fixtures/diagrams/*.json,
  matched to chapters by the SHA-256 of their PDF.
- OcrDiagramExtractor (DIAGRAM=ocr, simulated=False): local Tesseract OCR label detection
  on diagram crops/pages; flags uncertain nodes/edges (< 0.80 confidence) for teacher review.
- GeminiVisionDiagramExtractor (DIAGRAM=gemini, simulated=False): optional cloud vision proposal
  when GEMINI_API_KEY is configured, always cross-checked by local OCR and teacher review.
"""

from __future__ import annotations

import base64
import json
import logging
import re
import ssl
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Protocol

import pymupdf
from pydantic import BaseModel, ValidationError

from saha_server.config import Settings
from saha_server.schemas import (
    Diagram,
    DiagramDomain,
    DiagramEdge,
    DiagramNode,
    DiagramNodeKind,
    ProviderStatus,
)
from saha_server.ulr_extractor import (
    OcrExecutionError,
    OcrToolUnavailableError,
    OcrTsvRunner,
    _parse_tesseract_tsv,
    _run_tesseract_tsv,
)

log = logging.getLogger(__name__)

_COMPONENT_KEYWORDS: tuple[tuple[re.Pattern[str], DiagramNodeKind, str], ...] = (
    (re.compile(r"\b(?:battery|cell|6\s*v|voltage\s*source)\b", re.I), "battery", "Battery"),
    (re.compile(r"\b(?:resistor|r1|r2|ohm|\u03a9)\b", re.I), "resistor", "Resistor"),
    (re.compile(r"\b(?:ammeter)\b", re.I), "ammeter", "Ammeter"),
    (re.compile(r"\b(?:voltmeter)\b", re.I), "voltmeter", "Voltmeter"),
    (re.compile(r"\b(?:switch|key)\b", re.I), "switch", "Switch"),
    (re.compile(r"\b(?:bulb|lamp)\b", re.I), "bulb", "Bulb"),
    (re.compile(r"\b(?:convex\s+lens|concave\s+lens|lens)\b", re.I), "lens", "Lens"),
    (
        re.compile(r"\b(?:concave\s+mirror|convex\s+mirror|mirror|focus|focal)\b", re.I),
        "mirror",
        "Mirror",
    ),
    (
        re.compile(r"\b(?:incident\s+ray|refracted\s+ray|reflected\s+ray|light\s+ray|ray)\b", re.I),
        "ray",
        "Ray",
    ),
    (
        re.compile(r"\b(?:x-axis|y-axis|principal\s+axis|axis|origin|coordinate|slope)\b", re.I),
        "axis",
        "Axis",
    ),
    (re.compile(r"\b(?:data\s+point|point\s+[a-z]\b|intersection)\b", re.I), "point", "Point"),
)


class _DiagramFile(BaseModel):
    pdf_sha256: str
    diagrams: list[Diagram]


class _VisionProposal(BaseModel):
    title: str
    summary: str
    domain: DiagramDomain = "circuit"
    nodes: list[DiagramNode]
    edges: list[DiagramEdge] = []


class DiagramExtractor(Protocol):
    name: str
    simulated: bool

    @property
    def status(self) -> ProviderStatus: ...

    def diagrams_for(self, pdf_sha256: str | None) -> list[Diagram]: ...


class PreVerifiedGraph:
    name = "Pre-verified graph"
    simulated = True

    def __init__(self, by_pdf: dict[str, list[Diagram]]) -> None:
        self.by_pdf = by_pdf

    @classmethod
    def from_dir(cls, directory: Path) -> PreVerifiedGraph:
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


def _norm_tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def cross_check_diagram_with_ocr(
    diagram: Diagram,
    ocr_tokens: list[tuple[str, float]],
    *,
    confidence_threshold: float = 0.80,
) -> Diagram:
    """Verify proposed node labels against local OCR tokens; flag < threshold or mismatches."""
    ocr_blob = " ".join(tok for tok, _ in ocr_tokens)
    ocr_set = _norm_tokens(ocr_blob)

    checked_nodes: list[DiagramNode] = []
    unverified_ids: set[str] = set()

    for node in diagram.nodes:
        conf = node.confidence if node.confidence is not None else 0.75
        ocr_text = node.ocr_text
        mismatch = False

        if ocr_tokens:
            # Find OCR token confidence if any label token appears in OCR output.
            wanted = _norm_tokens(f"{node.label} {node.label_short}")
            matched = [(tok, c) for tok, c in ocr_tokens if _norm_tokens(tok) & wanted]
            if matched:
                ocr_text = " ".join(tok for tok, _ in matched[:4])
                ocr_conf = sum(c for _, c in matched) / len(matched)
                conf = round(min(conf, ocr_conf), 4)
            elif node.label_short and not (_norm_tokens(node.label_short) & ocr_set):
                mismatch = True
                ocr_text = ocr_text or "(not confirmed by OCR)"

        if (
            node.ocr_text
            and _norm_tokens(node.ocr_text)
            and node.label_short
            and not (_norm_tokens(node.ocr_text) & _norm_tokens(f"{node.label} {node.label_short}"))
        ):
            mismatch = True

        passed = (conf >= confidence_threshold) and not mismatch
        if not passed:
            unverified_ids.add(node.id)
        checked_nodes.append(
            node.model_copy(
                update={
                    "ocr_text": ocr_text,
                    "confidence": round(conf, 4),
                    "verified": passed and node.verified,
                    "verification_state": (
                        "teacher-verified" if (passed and node.verified) else "ocr-checked"
                    ),
                }
            )
        )

    checked_edges: list[DiagramEdge] = []
    for edge in diagram.edges:
        edge_conf = edge.confidence if edge.confidence is not None else 0.75
        edge_ok = (
            edge.verified
            and edge_conf >= confidence_threshold
            and edge.source not in unverified_ids
            and edge.target not in unverified_ids
        )
        checked_edges.append(
            edge.model_copy(
                update={
                    "confidence": round(edge_conf, 4),
                    "verified": edge_ok,
                    "verification_state": "teacher-verified" if edge_ok else "ocr-checked",
                }
            )
        )

    return diagram.model_copy(
        update={
            "nodes": checked_nodes,
            "edges": checked_edges,
            "origin": "ocr-checked",
        }
    )


def _call_gemini_vision(
    png_bytes: bytes,
    *,
    api_key: str,
    model: str,
    page: int,
    timeout: float = 30.0,
) -> _VisionProposal | None:
    """Ask Gemini Vision for a structured diagram graph JSON. Never logs or leaks api_key."""
    b64_img = base64.b64encode(png_bytes).decode("ascii")
    prompt = (
        f"Analyse this educational textbook diagram from page {page}. "
        "Return ONLY valid JSON with keys: title, summary, domain ('circuit'|'optics'|'graph'), "
        "nodes ({id, kind, label, label_short, x, y, verified: false, page, detail, confidence}), "
        "and edges ({id, source, target, connection_type, direction, "
        "confidence, verified: false}). "
        "Never guess unreadable labels; lower confidence (<0.8) instead."
    )
    payload: dict[str, Any] = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/png", "data": b64_img}},
                ]
            }
        ],
        "generationConfig": {"response_mime_type": "application/json"},
    }
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:  # noqa: S310
            body = json.loads(resp.read().decode("utf-8"))
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        return _VisionProposal.model_validate_json(text)
    except (urllib.error.URLError, KeyError, IndexError, ValidationError, ValueError) as err:
        log.warning(
            "Gemini vision proposal failed cleanly (%s); using local OCR.", type(err).__name__
        )
        return None


def preprocess_diagram_image(image_bytes: bytes) -> bytes:
    """Upscale low-res crops and normalize to clean grayscale PNG for Tesseract OCR."""
    try:
        doc = pymupdf.open(stream=image_bytes)
    except (RuntimeError, ValueError, pymupdf.FileDataError):
        return image_bytes
    try:
        if doc.page_count < 1:
            return image_bytes
        page = doc[0]
        rect = page.rect
        scale = max(1.0, 1200.0 / max(rect.width, 1.0)) if rect.width < 900 else 1.0
        scale = min(scale, 3.0)
        mat = pymupdf.Matrix(scale, scale)
        pix = page.get_pixmap(matrix=mat, colorspace=pymupdf.csGRAY, alpha=False)
        return bytes(pix.tobytes("png"))
    except (RuntimeError, ValueError):
        return image_bytes
    finally:
        doc.close()


def analyze_diagram_image(
    image_bytes: bytes,
    *,
    diagram_id: str,
    title: str,
    page: int,
    settings: Settings,
    ocr_runner: OcrTsvRunner | None = None,
) -> Diagram:
    """Run local Tesseract OCR (and optional Gemini Vision) on a diagram image/page crop."""
    runner = ocr_runner or _run_tesseract_tsv
    prepared_bytes = preprocess_diagram_image(image_bytes)
    ocr_tokens: list[tuple[str, float]] = []
    ocr_lines_text: list[str] = []
    try:
        tsv = runner(
            prepared_bytes, settings.ocr_language, settings.ocr_dpi, settings.ocr_timeout_seconds
        )
        parsed_lines, mean_conf = _parse_tesseract_tsv(tsv, settings.ocr_dpi)
        for line in parsed_lines:
            ocr_lines_text.append(line.text)
            for token in line.text.split():
                ocr_tokens.append((token, line.confidence))
    except (OcrToolUnavailableError, OcrExecutionError) as err:
        log.warning("Local diagram OCR unavailable: %s", err)
        mean_conf = 0.0

    proposed: Diagram | None = None
    if settings.diagram == "gemini" and settings.gemini_api_key:
        vision = _call_gemini_vision(
            image_bytes,
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
            page=page,
        )
        if vision is not None:
            proposed = Diagram(
                id=diagram_id,
                title=vision.title or title,
                page=page,
                summary=vision.summary,
                nodes=vision.nodes,
                edges=vision.edges,
                domain=vision.domain,
                origin="model-proposed",
            )

    if proposed is None:
        # Construct local OCR candidate graph without inventing unverified connections.
        joined_ocr = " | ".join(ocr_lines_text)
        nodes: list[DiagramNode] = []
        seen_kinds: set[str] = set()
        for idx, (pattern, kind, label_base) in enumerate(_COMPONENT_KEYWORDS):
            if pattern.search(joined_ocr) and kind not in seen_kinds:
                seen_kinds.add(kind)
                x = 18.0 + ((idx % 3) * 30.0)
                y = 22.0 + ((idx // 3) * 32.0)
                snippet = next((ln for ln in ocr_lines_text if pattern.search(ln)), label_base)
                nodes.append(
                    DiagramNode(
                        id=f"{kind}-{idx + 1}",
                        kind=kind,
                        label=f"{label_base} ({snippet[:40]})",
                        label_short=label_base[:12],
                        x=min(92.0, x),
                        y=min(88.0, y),
                        verified=False,
                        page=page,
                        detail=f"Extracted via local OCR on page {page}: {snippet}",
                        ocr_text=snippet[:80],
                        confidence=round(min(mean_conf, 0.78), 4),
                        verification_state="ocr-checked",
                    )
                )
        if not nodes:
            nodes.append(
                DiagramNode(
                    id="diagram-region-1",
                    kind="other",
                    label=f"Diagram on page {page}",
                    label_short="Diagram ?",
                    x=50.0,
                    y=50.0,
                    verified=False,
                    page=page,
                    detail=(
                        f"Diagram region cropped from page {page}. "
                        "Labels need teacher review before student reliance."
                    ),
                    ocr_text=joined_ocr[:120] or None,
                    confidence=round(mean_conf, 4),
                    verification_state="ocr-checked",
                )
            )
        domain: DiagramDomain = (
            "optics"
            if any(n.kind in {"lens", "mirror", "ray"} for n in nodes)
            else ("graph" if any(n.kind in {"axis", "point"} for n in nodes) else "circuit")
        )
        proposed = Diagram(
            id=diagram_id,
            title=title,
            page=page,
            summary=(
                f"OCR candidate diagram from page {page}."
                " Confirm labels and connections with a teacher."
            ),
            nodes=nodes,
            edges=[],
            domain=domain,
            origin="ocr-checked",
        )

    return cross_check_diagram_with_ocr(
        proposed,
        ocr_tokens,
        confidence_threshold=settings.diagram_confidence_threshold,
    )


def render_pdf_diagram_crop(pdf_bytes: bytes, page_number: int, dpi: int = 200) -> bytes:
    """Render a diagram image crop (first embedded image bbox or page) as PNG bytes."""
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if page_number < 1 or page_number > doc.page_count:
            raise ValueError(f"Page {page_number} out of range (1..{doc.page_count}).")
        page = doc[page_number - 1]
        rects: list[pymupdf.Rect] = []
        for img in page.get_images(full=True):
            rects.extend(page.get_image_rects(img[0]))
        clip = rects[0] if rects else page.rect
        pix = page.get_pixmap(dpi=dpi, clip=clip, colorspace=pymupdf.csRGB, alpha=False)
        return bytes(pix.tobytes("png"))
    finally:
        doc.close()


class OcrDiagramExtractor:
    """Local Tesseract OCR diagram extractor (plus verified fixtures in non-production)."""

    name = "Local OCR diagram check"
    simulated = False

    def __init__(self, fallback: PreVerifiedGraph | None) -> None:
        self.fallback = fallback

    @property
    def status(self) -> ProviderStatus:
        return ProviderStatus(kind="diagram", name=self.name, simulated=self.simulated)

    def diagrams_for(self, pdf_sha256: str | None) -> list[Diagram]:
        return self.fallback.diagrams_for(pdf_sha256) if self.fallback is not None else []


class GeminiVisionDiagramExtractor:
    """Gemini Vision diagram extractor with local OCR cross-check and safe fallback."""

    name = "Gemini Vision + OCR"
    simulated = False

    def __init__(self, fallback: PreVerifiedGraph | None) -> None:
        self.fallback = fallback

    @property
    def status(self) -> ProviderStatus:
        return ProviderStatus(kind="diagram", name=self.name, simulated=self.simulated)

    def diagrams_for(self, pdf_sha256: str | None) -> list[Diagram]:
        return self.fallback.diagrams_for(pdf_sha256) if self.fallback is not None else []


def create_diagram_extractor(settings: Settings) -> DiagramExtractor:
    base = PreVerifiedGraph.from_dir(settings.fixtures_dir / settings.diagram_dir)
    prod_fallback: PreVerifiedGraph | None = None if settings.app_env == "production" else base
    match settings.diagram:
        case "preverified":
            return base
        case "ocr":
            return OcrDiagramExtractor(prod_fallback)
        case "gemini":
            if settings.gemini_api_key:
                return GeminiVisionDiagramExtractor(prod_fallback)
            log.warning("DIAGRAM=gemini requested without GEMINI_API_KEY; using local OCR check.")
            return OcrDiagramExtractor(prod_fallback)
