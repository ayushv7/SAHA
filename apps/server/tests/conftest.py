from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from saha_server.app import create_app
from saha_server.config import REPO_ROOT, Settings

FIXTURES = REPO_ROOT / "fixtures"
CHAPTER_PDF = FIXTURES / "chapter" / "electric-circuits.pdf"
CHAPTER_NOTES = FIXTURES / "chapter" / "electric-circuits-notes.md"


def make_settings(tmp_path: Path, pace: float = 0.0) -> Settings:
    return Settings(data_dir=tmp_path / "data", lecture_pace_seconds=pace, _env_file=None)


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    # A short pace keeps the scripted lecture live long enough to join mid-way.
    with TestClient(create_app(make_settings(tmp_path, pace=0.02))) as test_client:
        yield test_client


def upload_chapter(client: TestClient, *, notes: bool = True) -> dict:
    files = {"pdf": ("electric-circuits.pdf", CHAPTER_PDF.read_bytes(), "application/pdf")}
    if notes:
        files["notes"] = ("notes.md", CHAPTER_NOTES.read_bytes(), "text/markdown")
    response = client.post(
        "/api/chapters", data={"subject": "Science", "title": "Electric circuits"}, files=files
    )
    assert response.status_code == 201, response.text
    return response.json()
