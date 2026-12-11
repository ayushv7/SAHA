import json
import sqlite3
import uuid

from fastapi.testclient import TestClient

from saha_server.config import REPO_ROOT
from saha_server.pdf import extract_pages
from tests.conftest import CHAPTER_PDF, upload_chapter
from tests.test_fixtures import content_terms

QUIZ = REPO_ROOT / "fixtures/quiz/electric-circuits.json"


def attempt(chapter_id: int, question_id: str, chosen: int, correct: bool = True) -> dict:
    return {
        "id": str(uuid.uuid4()),
        "chapter_id": chapter_id,
        "question_id": question_id,
        "chosen_index": chosen,
        "correct": correct,
        "answered_at": "2026-12-11T09:00:00+00:00",
    }


def test_quiz_fixture_is_grounded_and_well_formed() -> None:
    quiz = json.loads(QUIZ.read_text())
    pages = dict(enumerate(extract_pages(CHAPTER_PDF.read_bytes()), start=1))
    assert len(quiz["questions"]) == 10
    assert len({q["id"] for q in quiz["questions"]}) == 10
    for q in quiz["questions"]:
        assert 0 <= q["answer_index"] < len(q["options"]) == 4
        page_terms = content_terms(pages[q["page"]])
        unsupported = content_terms(q["explanation"]) - page_terms
        assert not unsupported, f"{q['id']} explanation not on page {q['page']}: {unsupported}"


def test_quiz_is_served_for_the_sample_chapter(student: TestClient, teacher: TestClient) -> None:
    chapter = upload_chapter(teacher, notes=False)
    quiz = student.get(f"/api/chapters/{chapter['id']}/quiz").json()
    assert [q["topic"] for q in quiz["questions"]].count("Ohm's law") == 2
    assert student.get("/api/chapters/99/quiz").status_code == 404


def test_attempt_sync_is_idempotent_and_remarks_answers(
    student: TestClient, teacher: TestClient
) -> None:
    chapter = upload_chapter(teacher, notes=False)
    right = attempt(
        chapter["id"], "ohm-equation", 0, correct=False
    )  # device says wrong; it is right
    wrong = attempt(chapter["id"], "pd-unit", 0, correct=True)  # device says right; it is wrong
    unknown = attempt(chapter["id"], "no-such-question", 0)

    body = student.post("/api/quiz-attempts", json=[right, wrong, unknown]).json()
    assert body["accepted"] == [right["id"], wrong["id"]]
    assert body["rejected"] == [{"id": unknown["id"], "reason": "Unknown chapter or question."}]

    # A retry after a dropped connection stores nothing twice.
    again = student.post("/api/quiz-attempts", json=[right, wrong]).json()
    assert again["accepted"] == [right["id"], wrong["id"]]
    settings = student.app.state.settings
    with sqlite3.connect(settings.database_path) as conn:
        rows = conn.execute("SELECT question_id, correct FROM quiz_attempts ORDER BY question_id")
        assert rows.fetchall() == [("ohm-equation", 1), ("pd-unit", 0)]


def test_attempts_for_unknown_chapters_are_rejected(student: TestClient) -> None:
    body = student.post("/api/quiz-attempts", json=[attempt(42, "pd-unit", 2)]).json()
    assert body["accepted"] == []
    assert len(body["rejected"]) == 1


def test_dynamic_ulr_mcq_generation_and_server_remarking(
    student: TestClient, teacher: TestClient
) -> None:
    from fpdf import FPDF
    from fpdf.enums import XPos, YPos

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(pdf.epw, 10, "1.1 Electric Force", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 11)
    pdf.multi_cell(
        pdf.epw,
        7,
        "Work done is the product of force and displacement in a body.",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.cell(pdf.epw, 8, "W = F * d", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    uploaded = teacher.post(
        "/api/teacher/chapters",
        data={"subject": "Physics", "title": "Work and Energy"},
        files={"pdf": ("work.pdf", bytes(pdf.output()), "application/pdf")},
    )
    assert uploaded.status_code == 201
    cid = uploaded.json()["id"]

    quiz = student.get(f"/api/chapters/{cid}/quiz").json()["questions"]
    assert len(quiz) >= 1
    first = quiz[0]
    assert first["origin"] == "generated-ulr"
    assert len(first["options"]) == 4
    assert first["page"] == 1

    # Sync attempts for generated ULR quiz: server re-marks using deterministic generated key.
    right = attempt(cid, first["id"], first["answer_index"], correct=False)
    synced = student.post("/api/quiz-attempts", json=[right]).json()
    assert synced["accepted"] == [right["id"]]

    insights = teacher.get(f"/api/teacher/insights/{cid}").json()
    assert insights["answers"] == 1
    assert insights["topics"][0]["correct"] == 1
