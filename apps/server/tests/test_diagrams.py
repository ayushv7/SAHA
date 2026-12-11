import json
from collections import defaultdict

from fastapi.testclient import TestClient

from saha_server.config import REPO_ROOT
from saha_server.pdf import extract_pages
from saha_server.schemas import Diagram
from tests.conftest import CHAPTER_PDF, upload_chapter
from tests.test_fixtures import content_terms

DIAGRAMS = REPO_ROOT / "fixtures/diagrams/electric-circuits.json"


def test_diagram_fixture_is_a_connected_grounded_graph() -> None:
    pages = dict(enumerate(extract_pages(CHAPTER_PDF.read_bytes()), start=1))
    (raw,) = json.loads(DIAGRAMS.read_text())["diagrams"]
    diagram = Diagram.model_validate(raw)
    ids = {n.id for n in diagram.nodes}
    assert len(ids) == len(diagram.nodes)

    adjacency: dict[str, set[str]] = defaultdict(set)
    for edge in diagram.edges:
        assert {edge.source, edge.target} <= ids, edge.id
        adjacency[edge.source].add(edge.target)
        adjacency[edge.target].add(edge.source)
    seen, stack = set(), [diagram.nodes[0].id]
    while stack:
        node = stack.pop()
        if node not in seen:
            seen.add(node)
            stack.extend(adjacency[node])
    assert seen == ids, "every part must be reachable from the cell"

    assert [n.id for n in diagram.nodes if not n.verified] == ["r2"]
    for node in diagram.nodes:
        unsupported = content_terms(node.detail) - content_terms(pages[node.page])
        assert not unsupported, f"{node.id} detail not on page {node.page}: {unsupported}"


def test_diagrams_are_served_for_the_sample_chapter(
    student: TestClient, teacher: TestClient
) -> None:
    chapter = upload_chapter(teacher, notes=False)
    body = student.get(f"/api/chapters/{chapter['id']}/diagrams").json()
    assert body["extractor"] == {"kind": "diagram", "name": "Pre-verified graph", "simulated": True}
    assert [d["id"] for d in body["diagrams"]] == ["parallel-circuit"]
    assert student.get("/api/chapters/99/diagrams").status_code == 404
