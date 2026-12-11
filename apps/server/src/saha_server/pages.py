"""The document as it looks (Spec2 MVP): page images with sentence and diagram regions.

A student scrolls the real pages; hovering a sentence reads that sentence, hovering a diagram reads
its parts and how they are joined. Figures are analysed automatically when a PDF is uploaded.
"""

from __future__ import annotations

import logging
import re

import pymupdf

from saha_server.config import Settings
from saha_server.providers.diagram import analyze_diagram_image, create_diagram_extractor
from saha_server.repository import Repository
from saha_server.schemas import Diagram, PageLayout, PageRegion
from saha_server.ulr import UlrDocument

log = logging.getLogger(__name__)
PAGE_DPI = 110
_SENTENCE_END = re.compile(r"[.!?;]$")
_NOT_AN_END = {"fig.", "e.g.", "i.e.", "no.", "eq.", "vs.", "etc."}
_BOLD = 16  # PyMuPDF span flag


def _name(label: str) -> str:
    return label.split(",")[0].split("(")[0].strip()


def describe_diagram(diagram: Diagram) -> str:
    """What is in the diagram and how it is joined; unverified links are named as such."""
    nodes = {n.id: n for n in diagram.nodes}
    parts = ", ".join(
        _name(n.label) + ("" if n.verified else " (label not verified)") for n in diagram.nodes
    )
    joined: list[str] = []
    pending: list[str] = []
    for edge in diagram.edges:
        a, b = nodes.get(edge.source), nodes.get(edge.target)
        if a is None or b is None:
            continue
        pair = f"{_name(a.label)} to {_name(b.label)}"
        (joined if edge.verified and a.verified and b.verified else pending).append(pair)
    text = f"Diagram: {diagram.title}. {diagram.summary}".strip()
    if parts:
        text += f" Parts: {parts}."
    if joined:
        text += f" Connections: {'; '.join(joined)}."
    if pending:
        text += f" Not verified, check with a teacher: {'; '.join(pending)}."
    return text


def _figure_rects(page: pymupdf.Page) -> list[pymupdf.Rect]:
    rects: list[pymupdf.Rect] = []
    for img in page.get_images(full=True):
        rects.extend(page.get_image_rects(img[0]))
    # Vector drawings (circuits drawn as lines) count too: their combined bounds.
    drawings = [d["rect"] for d in page.get_drawings() if d["rect"].get_area() > 0]
    if drawings:
        box = pymupdf.Rect(drawings[0])
        for r in drawings[1:]:
            box |= r
        if box.get_area() > 0.02 * page.rect.get_area():
            rects.append(box)
    return rects


def analyze_figures(
    settings: Settings, repo: Repository, pdf_bytes: bytes, pdf_sha256: str, ulr: UlrDocument | None
) -> int:
    """Runs the diagram analysis on every page with a figure that has no diagram yet."""
    if not settings.auto_analyze_diagrams or ulr is None or not ulr.figures:
        return 0
    known = {d.page for d in create_diagram_extractor(settings).diagrams_for(pdf_sha256)}
    known |= {d.page for d in repo.extracted_diagrams(pdf_sha256)}
    pages = sorted({f.provenance.page for f in ulr.figures} - known)
    found: list[Diagram] = []
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        for number in pages:
            page = doc[number - 1]
            rects = _figure_rects(page)
            clip = rects[0] if rects else page.rect
            png = page.get_pixmap(dpi=settings.ocr_dpi, clip=clip, alpha=False).tobytes("png")
            try:
                found.append(
                    analyze_diagram_image(
                        png,
                        diagram_id=f"extracted-p{number}",
                        title=f"Figure on page {number}",
                        page=number,
                        settings=settings,
                    )
                )
            except (RuntimeError, ValueError, OSError):
                log.exception("Diagram analysis failed on page %d", number)
    finally:
        doc.close()
    if found:
        repo.save_extracted_diagrams(pdf_sha256, found)
    return len(found)


def _region(kind: str, rect: pymupdf.Rect, page: pymupdf.Rect, text: str) -> PageRegion:
    return PageRegion(
        kind="diagram" if kind == "diagram" else "sentence",
        x0=max(0.0, rect.x0 / page.width),
        y0=max(0.0, rect.y0 / page.height),
        x1=min(1.0, rect.x1 / page.width),
        y1=min(1.0, rect.y1 / page.height),
        text=text,
    )


def _heading_lines(page: pymupdf.Page) -> set[tuple[int, int]]:
    """(block, line) keys of lines set in bold or a larger size than the body text."""
    spans: list[tuple[tuple[int, int], float, bool]] = []
    for block in page.get_text("dict")["blocks"]:
        for line_no, line in enumerate(block.get("lines", [])):
            for span in line["spans"]:
                if span["text"].strip():
                    bold = bool(span["flags"] & _BOLD)
                    spans.append(((block["number"], line_no), span["size"], bold))
    if not spans:
        return set()
    body = sorted(size for _, size, _ in spans)[len(spans) // 2]
    return {key for key, size, bold in spans if bold or size > body * 1.1}


def _sentence_regions(page: pymupdf.Page) -> list[PageRegion]:
    """Words in reading order → sentences; one box per line a sentence spans. A full stop, a
    paragraph gap or a heading ends a sentence."""
    regions: list[PageRegion] = []
    words: list[str] = []
    boxes: dict[tuple[int, int], pymupdf.Rect] = {}

    def flush() -> None:
        text = " ".join(words)
        regions.extend(_region("sentence", r, page.rect, text) for r in boxes.values())
        words.clear()
        boxes.clear()

    headings = _heading_lines(page)
    last: pymupdf.Rect | None = None
    last_heading = False
    for x0, y0, x1, y1, word, block, line, _ in page.get_text("words", sort=True):
        rect = pymupdf.Rect(x0, y0, x1, y1)
        heading = (block, line) in headings
        # A paragraph gap, or moving into or out of a heading, ends the sentence.
        gap = last is not None and rect.y0 - last.y1 > 0.6 * last.height
        if words and (gap or heading != last_heading):
            flush()
        last, last_heading = rect, heading
        key = (block, line)
        boxes[key] = boxes[key] | rect if key in boxes else rect
        words.append(word)
        if _SENTENCE_END.search(word) and word.lower() not in _NOT_AN_END:
            flush()
    if words:
        flush()
    return regions


def page_layouts(pdf_bytes: bytes, diagrams: list[Diagram]) -> list[PageLayout]:
    """Sentence regions and diagram regions per page, as fractions of the page size."""
    out: list[PageLayout] = []
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        for index, page in enumerate(doc, start=1):
            regions = _sentence_regions(page)
            rects = _figure_rects(page)
            for i, diagram in enumerate(d for d in diagrams if d.page == index):
                rect = rects[i] if i < len(rects) else page.rect
                regions.append(_region("diagram", rect, page.rect, describe_diagram(diagram)))
            out.append(
                PageLayout(
                    number=index, width=page.rect.width, height=page.rect.height, regions=regions
                )
            )
    finally:
        doc.close()
    return out


def render_page(pdf_bytes: bytes, number: int) -> bytes:
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if number < 1 or number > doc.page_count:
            raise ValueError("No such page.")
        return bytes(doc[number - 1].get_pixmap(dpi=PAGE_DPI, alpha=False).tobytes("png"))
    finally:
        doc.close()
