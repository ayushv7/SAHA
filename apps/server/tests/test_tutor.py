import hashlib
import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
from fpdf import FPDF

from saha_server.app import create_app
from saha_server.config import REPO_ROOT
from tests.conftest import CHAPTER_PDF, make_settings, upload_chapter

ANSWER_FILE = REPO_ROOT / "fixtures/tutor/electric-circuits.json"


def other_pdf() -> bytes:
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    pdf.multi_cell(0, 7, "Photosynthesis turns light into chemical energy in plants.")
    return bytes(pdf.output())


def test_fixture_fingerprint_matches_the_sample_pdf() -> None:
    expected = json.loads(ANSWER_FILE.read_text())["pdf_sha256"]
    assert hashlib.sha256(CHAPTER_PDF.read_bytes()).hexdigest() == expected, (
        "Regenerated the PDF? Update pdf_sha256 in fixtures/tutor/electric-circuits.json"
    )


def test_cached_answers_are_served_for_the_matching_chapter(client: TestClient) -> None:
    chapter = upload_chapter(client)
    pack = client.get(f"/api/chapters/{chapter['id']}/tutor").json()

    assert pack["provider"] == {"kind": "tutor", "name": "Cached answers", "simulated": True}
    assert len(pack["answers"]) == 12
    pages = {c["page"] for c in chapter["chunks"] if c["source"] == "pdf"}
    for answer in pack["answers"]:
        assert answer["answer"]
        assert set(answer["pages"]) <= pages, f"{answer['id']} cites a page the PDF lacks"


def test_other_chapters_get_no_cached_answers(client: TestClient) -> None:
    response = client.post(
        "/api/chapters",
        data={"subject": "Biology", "title": "Photosynthesis"},
        files={"pdf": ("photo.pdf", other_pdf(), "application/pdf")},
    )
    pack = client.get(f"/api/chapters/{response.json()['id']}/tutor").json()
    assert pack["answers"] == []
    assert client.get("/api/chapters/99/tutor").status_code == 404


def test_migration_upgrades_a_version_one_database(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    settings.data_dir.mkdir(parents=True)
    # A P1-era database: schema without pdf_sha256, user_version 0.
    with sqlite3.connect(settings.database_path) as conn:
        conn.execute(
            "CREATE TABLE chapters (id INTEGER PRIMARY KEY, subject TEXT NOT NULL,"
            " title TEXT NOT NULL, created_at TEXT NOT NULL)"
        )
        conn.execute("INSERT INTO chapters VALUES (1, 'Science', 'Old', '2026-12-01T00:00:00')")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/chapters/1/tutor").json()["answers"] == []
    with sqlite3.connect(settings.database_path) as conn:
        assert conn.execute("PRAGMA user_version").fetchone() == (2,)
