from fastapi.testclient import TestClient

from tests.conftest import CHAPTER_PDF, upload_chapter


def test_health_reports_simulated_providers(client: TestClient) -> None:
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["lan_host"]
    assert body["providers"] == [
        {"kind": "speech", "name": "Scripted lecture", "simulated": True},
        {"kind": "tutor", "name": "Cached answers", "simulated": True},
        {"kind": "diagram", "name": "Pre-verified graph", "simulated": True},
    ]


def test_upload_extracts_and_chunks_pdf_and_notes(client: TestClient) -> None:
    chapter = upload_chapter(client)

    assert chapter["subject"] == "Science"
    assert [f["kind"] for f in chapter["files"]] == ["pdf", "notes"]
    pdf_chunks = [c for c in chapter["chunks"] if c["source"] == "pdf"]
    notes_chunks = [c for c in chapter["chunks"] if c["source"] == "notes"]
    assert {c["page"] for c in pdf_chunks} == {1, 2, 3}
    assert any("V = IR" in c["text"] for c in pdf_chunks)
    assert any("used up" in c["text"] for c in notes_chunks)
    assert all(len(c["text"].split()) <= 80 for c in chapter["chunks"])
    assert chapter["transcripts"] == []

    listed = client.get("/api/chapters").json()
    assert [(c["id"], c["title"]) for c in listed] == [(chapter["id"], "Electric circuits")]


def test_uploaded_files_can_be_downloaded(client: TestClient) -> None:
    chapter = upload_chapter(client, notes=False)
    response = client.get(chapter["files"][0]["url"])
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content == CHAPTER_PDF.read_bytes()


def test_upload_rejects_files_that_are_not_pdfs(client: TestClient) -> None:
    response = client.post(
        "/api/chapters",
        data={"subject": "Science", "title": "Circuits"},
        files={"pdf": ("fake.pdf", b"this is not a pdf", "application/pdf")},
    )
    assert response.status_code == 422
    assert "could not be read" in response.json()["detail"]


def test_upload_rejects_wrong_notes_type_and_blank_fields(client: TestClient) -> None:
    pdf = ("c.pdf", CHAPTER_PDF.read_bytes(), "application/pdf")
    bad_notes = client.post(
        "/api/chapters",
        data={"subject": "Science", "title": "Circuits"},
        files={"pdf": pdf, "notes": ("notes.docx", b"x", "application/octet-stream")},
    )
    assert bad_notes.status_code == 422
    blank = client.post("/api/chapters", data={"subject": " ", "title": "x"}, files={"pdf": pdf})
    assert blank.status_code == 422
    assert client.get("/api/chapters").json() == []


def test_unknown_chapter_and_file_are_404(client: TestClient) -> None:
    assert client.get("/api/chapters/99").status_code == 404
    assert client.get("/files/99").status_code == 404
