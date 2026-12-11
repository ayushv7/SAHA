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
            "SELECT seq, text, offset_ms FROM transcript_lines WHERE session_id = ? ORDER BY seq",
            (session_id,),
        ).fetchall()
        return [TranscriptLine(**dict(row)) for row in rows]

    def _finish(self, conn: sqlite3.Connection, session_id: int, chapter_id: int) -> None:
        conn.execute(
            "UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?",
            (now_iso(), session_id),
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
