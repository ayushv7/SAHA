import json
from pathlib import Path

from fastapi.testclient import TestClient
from starlette.testclient import WebSocketTestSession

from saha_server.app import create_app
from saha_server.config import REPO_ROOT
from tests.conftest import make_settings, upload_chapter

SCRIPT = json.loads((REPO_ROOT / "fixtures/lecture/electric-circuits.json").read_text())["lines"]


def collect_until_end(ws: WebSocketTestSession) -> tuple[dict, list[dict]]:
    hello = ws.receive_json()
    messages = []
    while (message := ws.receive_json())["type"] != "end":
        messages.append(message)
    return hello, messages


def test_captions_stream_to_every_device_and_save_the_transcript(client: TestClient) -> None:
    chapter = upload_chapter(client)
    session = client.post("/api/sessions", json={"chapter_id": chapter["id"]}).json()
    assert session["status"] == "live"
    assert session["chapter_title"] == "Electric circuits"
    assert [s["id"] for s in client.get("/api/sessions?status=live").json()] == [session["id"]]

    url = f"/ws/sessions/{session['id']}"
    with client.websocket_connect(url) as teacher, client.websocket_connect(url) as student:
        teacher_hello, teacher_messages = collect_until_end(teacher)
        student_hello, student_messages = collect_until_end(student)

    for hello, messages in ((teacher_hello, teacher_messages), (student_hello, student_messages)):
        assert hello["type"] == "hello"
        # Lines spoken before a device joined arrive in hello; later ones arrive live.
        finals = hello["lines"] + [m["line"] for m in messages if m["type"] == "final"]
        assert [line["text"] for line in finals] == SCRIPT
        assert [line["seq"] for line in finals] == list(range(1, len(SCRIPT) + 1))
        assert any(m["type"] == "partial" for m in messages)

    detail = client.get(f"/api/chapters/{chapter['id']}").json()
    (transcript,) = detail["transcripts"]
    assert transcript["session"]["status"] == "ended"
    assert [line["text"] for line in transcript["lines"]] == SCRIPT
    offsets = [line["offset_ms"] for line in transcript["lines"]]
    assert offsets == sorted(offsets)
    transcript_chunks = [c for c in detail["chunks"] if c["source"] == "transcript"]
    assert "Ohm's law" in " ".join(c["text"] for c in transcript_chunks)
    assert 0 < len(transcript_chunks) < len(SCRIPT)  # lines are packed, not one chunk each
    assert client.get("/api/sessions?status=live").json() == []


def test_teacher_can_end_a_session_early(tmp_path: Path) -> None:
    with TestClient(create_app(make_settings(tmp_path, pace=30))) as client:
        chapter = upload_chapter(client, notes=False)
        session = client.post("/api/sessions", json={"chapter_id": chapter["id"]}).json()
        with client.websocket_connect(f"/ws/sessions/{session['id']}") as ws:
            assert ws.receive_json() == {
                "type": "hello",
                "session_id": session["id"],
                "status": "live",
                "lines": [],
            }
            ended = client.post(f"/api/sessions/{session['id']}/end").json()
            assert ended["status"] == "ended"
            assert ended["ended_at"] is not None
            assert ws.receive_json() == {"type": "end"}

        # Joining afterwards replays the transcript and reports the session as over.
        with client.websocket_connect(f"/ws/sessions/{session['id']}") as late:
            assert late.receive_json()["status"] == "ended"


def test_one_live_session_per_chapter(tmp_path: Path) -> None:
    with TestClient(create_app(make_settings(tmp_path, pace=30))) as client:
        chapter = upload_chapter(client, notes=False)
        assert client.post("/api/sessions", json={"chapter_id": chapter["id"]}).status_code == 201
        again = client.post("/api/sessions", json={"chapter_id": chapter["id"]})
        assert again.status_code == 409


def test_unknown_session_and_chapter(client: TestClient) -> None:
    assert client.post("/api/sessions", json={"chapter_id": 42}).status_code == 404
    assert client.get("/api/sessions/42").status_code == 404
    assert client.post("/api/sessions/42/end").status_code == 404


def test_restart_ends_sessions_left_live(tmp_path: Path) -> None:
    settings = make_settings(tmp_path, pace=30)
    with TestClient(create_app(settings)) as client:
        chapter = upload_chapter(client, notes=False)
        session = client.post("/api/sessions", json={"chapter_id": chapter["id"]}).json()
        # Simulate a crash: mark it live again after shutdown would have ended it.
    app = create_app(settings)
    app.state.repo.db.initialize()
    with app.state.repo.db.connect() as conn:
        conn.execute("UPDATE sessions SET status = 'live', ended_at = NULL")
    with TestClient(app) as client:
        assert client.get(f"/api/sessions/{session['id']}").json()["status"] == "ended"


def test_teacher_screen_sees_student_devices_join_and_leave(tmp_path: Path) -> None:
    with TestClient(create_app(make_settings(tmp_path, pace=30))) as client:
        chapter = upload_chapter(client, notes=False)
        session = client.post("/api/sessions", json={"chapter_id": chapter["id"]}).json()
        url = f"/ws/sessions/{session['id']}"
        with client.websocket_connect(f"{url}?role=teacher&device=Teacher%20laptop") as teacher:
            assert teacher.receive_json()["type"] == "hello"
            assert teacher.receive_json() == {"type": "devices", "devices": []}

            with client.websocket_connect(
                f"{url}?device=Android%20phone%20%C2%B7%20Chrome"
            ) as phone:
                assert phone.receive_json()["type"] == "hello"
                joined = teacher.receive_json()
                assert joined["type"] == "devices"
                assert [d["label"] for d in joined["devices"]] == ["Android phone · Chrome"]

            left = teacher.receive_json()
            assert left == {"type": "devices", "devices": []}


def test_device_labels_are_cleaned() -> None:
    from saha_server.sessions import clean_device_label

    assert clean_device_label("  iPad\n·\tSafari  ") == "iPad · Safari"
    assert clean_device_label("\u0000​") == "Unknown device"
    assert len(clean_device_label("x" * 500)) == 60
