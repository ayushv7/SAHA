"""Reads and writes chapters, files, chunks, sessions and transcripts."""

import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime

from saha_server.chunking import TextChunk, chunk_notes
from saha_server.db import Database
from saha_server.schemas import (
    ChapterDetail,
    ChapterFile,
    ChapterFileKind,
    ChapterSummary,
    Chunk,
    ChunkSource,
    ConnectedDevice,
    QuizAttempt,
    SessionStatus,
    SessionSummary,
    Transcript,
    TranscriptLine,
)


class SessionAlreadyLiveError(Exception):
    def __init__(self, session_id: int) -> None:
        super().__init__(f"Session {session_id} is already live for this chapter")
        self.session_id = session_id


@dataclass(frozen=True)
class NewFile:
    kind: ChapterFileKind
    filename: str
    stored_name: str
    media_type: str
    size_bytes: int


@dataclass(frozen=True)
class StoredFile:
    filename: str
    stored_name: str
    media_type: str


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


_SESSION_SELECT = """
SELECT s.id, s.chapter_id, c.title AS chapter_title, c.subject, s.status, s.started_at, s.ended_at
FROM sessions s JOIN chapters c ON c.id = s.chapter_id
"""


def _session(row: sqlite3.Row) -> SessionSummary:
    return SessionSummary(**dict(row))


class Repository:
    def __init__(self, db: Database) -> None:
        self.db = db

    # ---- chapters ----

    def create_chapter(
        self,
        subject: str,
        title: str,
        pdf_sha256: str,
        files: list[NewFile],
        chunks: list[tuple[ChunkSource, TextChunk]],
    ) -> int:
        with self.db.connect() as conn:
            cursor = conn.execute(
                "INSERT INTO chapters (subject, title, pdf_sha256, created_at) VALUES (?, ?, ?, ?)",
                (subject, title, pdf_sha256, now_iso()),
            )
            chapter_id = cursor.lastrowid
            if chapter_id is None:
                raise sqlite3.DatabaseError("Chapter insert returned no id")
            conn.executemany(
                "INSERT INTO files"
                " (chapter_id, kind, filename, stored_name, media_type, size_bytes)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (chapter_id, f.kind, f.filename, f.stored_name, f.media_type, f.size_bytes)
                    for f in files
                ],
            )
            conn.executemany(
                "INSERT INTO chunks (chapter_id, source, page, position, text)"
                " VALUES (?, ?, ?, ?, ?)",
                [
                    (chapter_id, source, chunk.page, position, chunk.text)
                    for position, (source, chunk) in enumerate(chunks)
                ],
            )
        return chapter_id

    def list_chapters(self) -> list[ChapterSummary]:
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT id, subject, title, created_at FROM chapters ORDER BY subject, id"
            ).fetchall()
        return [ChapterSummary(**dict(row)) for row in rows]

    def chapter_detail(self, chapter_id: int) -> ChapterDetail | None:
        with self.db.connect() as conn:
            chapter = conn.execute(
                "SELECT id, subject, title, created_at FROM chapters WHERE id = ?", (chapter_id,)
            ).fetchone()
            if chapter is None:
                return None
            files = conn.execute(
                "SELECT id, kind, filename, size_bytes FROM files WHERE chapter_id = ? ORDER BY id",
                (chapter_id,),
            ).fetchall()
            chunks = conn.execute(
                "SELECT id, source, page, text FROM chunks WHERE chapter_id = ?"
                " ORDER BY position, id",
                (chapter_id,),
            ).fetchall()
            sessions = conn.execute(
                _SESSION_SELECT + "WHERE s.chapter_id = ? ORDER BY s.id", (chapter_id,)
            ).fetchall()
            transcripts = [
                Transcript(session=_session(s), lines=self._lines(conn, s["id"])) for s in sessions
            ]
        return ChapterDetail(
            **dict(chapter),
            files=[ChapterFile(**dict(f), url=f"/files/{f['id']}") for f in files],
            chunks=[Chunk(**dict(c)) for c in chunks],
            transcripts=transcripts,
        )

    def pdf_fingerprint(self, chapter_id: int) -> tuple[bool, str | None]:
        """(chapter exists, SHA-256 of its PDF if known)."""
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT pdf_sha256 FROM chapters WHERE id = ?", (chapter_id,)
            ).fetchone()
        return (row is not None, row["pdf_sha256"] if row else None)

    def chapter_chunks(self, chapter_id: int) -> tuple[bool, str | None, list[Chunk]]:
        """(chapter exists, pdf_sha256, stored chunks in chapter order)."""
        with self.db.connect() as conn:
            chapter = conn.execute(
                "SELECT pdf_sha256 FROM chapters WHERE id = ?", (chapter_id,)
            ).fetchone()
            if chapter is None:
                return (False, None, [])
            rows = conn.execute(
                "SELECT id, source, page, text FROM chunks WHERE chapter_id = ?"
                " ORDER BY position, id",
                (chapter_id,),
            ).fetchall()
        return (True, chapter["pdf_sha256"], [Chunk(**dict(row)) for row in rows])

    def save_attempts(self, attempts: list[QuizAttempt]) -> None:
        """Stores attempts; ones already stored (same id) are left as they were."""
        with self.db.connect() as conn:
            conn.executemany(
                "INSERT OR IGNORE INTO quiz_attempts"
                " (id, chapter_id, question_id, chosen_index, correct, answered_at, received_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    (
                        a.id,
                        a.chapter_id,
                        a.question_id,
                        a.chosen_index,
                        int(a.correct),
                        a.answered_at,
                        now_iso(),
                    )
                    for a in attempts
                ],
            )

    def stored_file(self, file_id: int) -> StoredFile | None:
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT filename, stored_name, media_type FROM files WHERE id = ?", (file_id,)
            ).fetchone()
        return StoredFile(**dict(row)) if row else None

    # ---- sessions ----

    def create_session(self, chapter_id: int) -> SessionSummary | None:
        """Starts a session; None if the chapter does not exist."""
        with self.db.connect() as conn:
            exists = conn.execute("SELECT 1 FROM chapters WHERE id = ?", (chapter_id,)).fetchone()
            if exists is None:
                return None
            live = conn.execute(
                "SELECT id FROM sessions WHERE chapter_id = ? AND status = 'live'", (chapter_id,)
            ).fetchone()
            if live is not None:
                raise SessionAlreadyLiveError(live["id"])
            cursor = conn.execute(
                "INSERT INTO sessions (chapter_id, status, started_at) VALUES (?, 'live', ?)",
                (chapter_id, now_iso()),
            )
            row = conn.execute(_SESSION_SELECT + "WHERE s.id = ?", (cursor.lastrowid,)).fetchone()
        return _session(row)

    def session(self, session_id: int) -> SessionSummary | None:
        with self.db.connect() as conn:
            row = conn.execute(_SESSION_SELECT + "WHERE s.id = ?", (session_id,)).fetchone()
        return _session(row) if row else None

    def list_sessions(self, status: SessionStatus) -> list[SessionSummary]:
        with self.db.connect() as conn:
            rows = conn.execute(
                _SESSION_SELECT + "WHERE s.status = ? ORDER BY s.id DESC", (status,)
            ).fetchall()
        return [_session(row) for row in rows]

    def add_line(self, session_id: int, line: TranscriptLine) -> None:
        with self.db.connect() as conn:
            conn.execute(
                "INSERT INTO transcript_lines (session_id, seq, text, offset_ms)"
                " VALUES (?, ?, ?, ?)",
                (session_id, line.seq, line.text, line.offset_ms),
            )

    def lines(self, session_id: int) -> list[TranscriptLine]:
        with self.db.connect() as conn:
            return self._lines(conn, session_id)

    def end_session(self, session_id: int) -> SessionSummary | None:
        """Marks the session ended and indexes its transcript as chapter chunks. Idempotent."""
        with self.db.connect() as conn:
            row = conn.execute(_SESSION_SELECT + "WHERE s.id = ?", (session_id,)).fetchone()
            if row is None:
                return None
            if row["status"] == "live":
                self._finish(conn, row["id"], row["chapter_id"])
                row = conn.execute(_SESSION_SELECT + "WHERE s.id = ?", (session_id,)).fetchone()
        return _session(row)

    def end_orphaned_sessions(self) -> int:
        """Ends sessions left live by a server restart; returns how many."""
        with self.db.connect() as conn:
            rows = conn.execute("SELECT id, chapter_id FROM sessions WHERE status = 'live'")
            orphans = rows.fetchall()
            for row in orphans:
                self._finish(conn, row["id"], row["chapter_id"])
        return len(orphans)

    @staticmethod
    def _lines(conn: sqlite3.Connection, session_id: int) -> list[TranscriptLine]:
        rows = conn.execute(
            "SELECT seq, text, offset_ms, corrected FROM transcript_lines"
            " WHERE session_id = ? ORDER BY seq",
            (session_id,),
        ).fetchall()
        return [
            TranscriptLine(**{**dict(row), "corrected": bool(row["corrected"])}) for row in rows
        ]

    def _finish(self, conn: sqlite3.Connection, session_id: int, chapter_id: int) -> None:
        conn.execute(
            "UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?",
            (now_iso(), session_id),
        )
        conn.execute("DELETE FROM session_devices WHERE session_id = ?", (session_id,))
        self._index_transcript(conn, session_id, chapter_id)

    def _index_transcript(self, conn: sqlite3.Connection, session_id: int, chapter_id: int) -> None:
        """(Re)builds the session's transcript chunks, so the tutor can search what was said."""
        conn.execute(
            "DELETE FROM chunks WHERE source = 'transcript' AND session_id = ?", (session_id,)
        )
        transcript = "\n".join(line.text for line in self._lines(conn, session_id))
        (next_position,) = conn.execute(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM chunks WHERE chapter_id = ?",
            (chapter_id,),
        ).fetchone()
        conn.executemany(
            "INSERT INTO chunks (chapter_id, source, page, session_id, position, text)"
            " VALUES (?, 'transcript', NULL, ?, ?, ?)",
            [
                (chapter_id, session_id, next_position + i, chunk.text)
                for i, chunk in enumerate(chunk_notes(transcript))
            ],
        )

    # ---- devices following a class (student server writes, teacher console reads) ----

    def add_device(self, session_id: int, device_id: str, label: str, joined_at: str) -> None:
        with self.db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO session_devices (session_id, device_id, label, joined_at)"
                " VALUES (?, ?, ?, ?)",
                (session_id, device_id, label, joined_at),
            )

    def remove_device(self, session_id: int, device_id: str) -> None:
        with self.db.connect() as conn:
            conn.execute(
                "DELETE FROM session_devices WHERE session_id = ? AND device_id = ?",
                (session_id, device_id),
            )

    def devices(self, session_id: int) -> list[ConnectedDevice]:
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT device_id AS id, label, joined_at FROM session_devices"
                " WHERE session_id = ? ORDER BY joined_at, device_id",
                (session_id,),
            ).fetchall()
        return [ConnectedDevice(**dict(row)) for row in rows]

    # ---- teacher edits ----

    def correct_line(self, session_id: int, seq: int, text: str) -> TranscriptLine | None:
        """Corrects one transcript line and re-indexes the transcript for the tutor."""
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT s.chapter_id, s.status FROM sessions s WHERE s.id = ?", (session_id,)
            ).fetchone()
            if row is None:
                return None
            cursor = conn.execute(
                "UPDATE transcript_lines SET text = ?, corrected = 1"
                " WHERE session_id = ? AND seq = ?",
                (text, session_id, seq),
            )
            if cursor.rowcount == 0:
                return None
            if row["status"] == "ended":
                self._index_transcript(conn, session_id, row["chapter_id"])
            line = conn.execute(
                "SELECT seq, text, offset_ms, corrected FROM transcript_lines"
                " WHERE session_id = ? AND seq = ?",
                (session_id, seq),
            ).fetchone()
        return TranscriptLine(**{**dict(line), "corrected": True})

    def add_file(self, chapter_id: int, file: NewFile) -> ChapterFile | None:
        with self.db.connect() as conn:
            exists = conn.execute("SELECT 1 FROM chapters WHERE id = ?", (chapter_id,)).fetchone()
            if exists is None:
                return None
            cursor = conn.execute(
                "INSERT INTO files"
                " (chapter_id, kind, filename, stored_name, media_type, size_bytes)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (
                    chapter_id,
                    file.kind,
                    file.filename,
                    file.stored_name,
                    file.media_type,
                    file.size_bytes,
                ),
            )
            file_id = cursor.lastrowid
        if file_id is None:
            raise sqlite3.DatabaseError("File insert returned no id")
        return ChapterFile(
            id=file_id,
            kind=file.kind,
            filename=file.filename,
            url=f"/files/{file_id}",
            size_bytes=file.size_bytes,
        )

    def verified_labels(self, pdf_sha256: str | None) -> dict[tuple[str, str], tuple[str, str]]:
        """(diagram id, node id) -> (label, short label) for labels a teacher has checked."""
        if not pdf_sha256:
            return {}
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT diagram_id, node_id, label, label_short FROM diagram_labels"
                " WHERE pdf_sha256 = ?",
                (pdf_sha256,),
            ).fetchall()
        return {(r["diagram_id"], r["node_id"]): (r["label"], r["label_short"]) for r in rows}

    def verify_label(
        self, pdf_sha256: str, diagram_id: str, node_id: str, label: str, label_short: str
    ) -> None:
        with self.db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO diagram_labels"
                " (pdf_sha256, diagram_id, node_id, label, label_short, verified_at)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (pdf_sha256, diagram_id, node_id, label, label_short, now_iso()),
            )

    # ---- class insights (aggregate only) ----

    def answers_by_question(self, chapter_id: int) -> dict[str, tuple[int, int]]:
        """question id -> (answers, correct) across every device. No per-device data."""
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT question_id, COUNT(*) AS answers, SUM(correct) AS correct"
                " FROM quiz_attempts WHERE chapter_id = ? GROUP BY question_id",
                (chapter_id,),
            ).fetchall()
        return {r["question_id"]: (int(r["answers"]), int(r["correct"] or 0)) for r in rows}

    def totals(self) -> tuple[int, int, int, int]:
        """(chapters, classes held, answers, correct answers)."""
        with self.db.connect() as conn:
            (chapters,) = conn.execute("SELECT COUNT(*) FROM chapters").fetchone()
            (classes,) = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()
            answers, correct = conn.execute(
                "SELECT COUNT(*), COALESCE(SUM(correct), 0) FROM quiz_attempts"
            ).fetchone()
        return int(chapters), int(classes), int(answers), int(correct)

    def recent_chapters(self, limit: int = 5) -> list[ChapterSummary]:
        with self.db.connect() as conn:
            rows = conn.execute(
                "SELECT id, subject, title, created_at FROM chapters ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [ChapterSummary(**dict(row)) for row in rows]

    # ---- teacher PIN and logins ----

    def pin_hash(self) -> str | None:
        with self.db.connect() as conn:
            row = conn.execute("SELECT pin_hash FROM teacher_pin WHERE id = 1").fetchone()
        return row["pin_hash"] if row else None

    def set_pin_hash(self, pin_hash: str) -> bool:
        """Stores the first PIN. False if one is already set (setup runs once)."""
        with self.db.connect() as conn:
            cursor = conn.execute(
                "INSERT OR IGNORE INTO teacher_pin (id, pin_hash, created_at) VALUES (1, ?, ?)",
                (pin_hash, now_iso()),
            )
        return cursor.rowcount == 1

    def reset_pin(self) -> None:
        with self.db.connect() as conn:
            conn.execute("DELETE FROM teacher_pin")
            conn.execute("DELETE FROM teacher_sessions")

    def add_login(self, token_hash: str, csrf_token: str, expires_at: str) -> None:
        with self.db.connect() as conn:
            conn.execute("DELETE FROM teacher_sessions WHERE expires_at <= ?", (now_iso(),))
            conn.execute(
                "INSERT INTO teacher_sessions (token_hash, csrf_token, created_at, expires_at)"
                " VALUES (?, ?, ?, ?)",
                (token_hash, csrf_token, now_iso(), expires_at),
            )

    def login(self, token_hash: str) -> str | None:
        """The CSRF token of a live login, or None if unknown or expired."""
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT csrf_token FROM teacher_sessions WHERE token_hash = ? AND expires_at > ?",
                (token_hash, now_iso()),
            ).fetchone()
        return row["csrf_token"] if row else None

    def remove_login(self, token_hash: str) -> None:
        with self.db.connect() as conn:
            conn.execute("DELETE FROM teacher_sessions WHERE token_hash = ?", (token_hash,))
