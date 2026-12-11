"""SQLite access. Each call opens a short-lived connection; SQLite handles this cheaply."""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS chapters (
    id INTEGER PRIMARY KEY,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY,
    chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('pdf', 'notes')),
    filename TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY,
    chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('live', 'ended')),
    started_at TEXT NOT NULL,
    ended_at TEXT
);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY,
    chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (source IN ('pdf', 'notes', 'transcript')),
    page INTEGER,
    session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transcript_lines (
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    text TEXT NOT NULL,
    offset_ms INTEGER NOT NULL,
    PRIMARY KEY (session_id, seq)
);
CREATE INDEX IF NOT EXISTS chunks_chapter ON chunks(chapter_id, position);
CREATE INDEX IF NOT EXISTS sessions_chapter ON sessions(chapter_id);
"""


# Each migration upgrades PRAGMA user_version by one. Never edit one that has shipped.
MIGRATIONS: list[str] = [
    SCHEMA,
    # v2: fingerprint of the uploaded PDF, used to find pre-written tutor answers.
    "ALTER TABLE chapters ADD COLUMN pdf_sha256 TEXT",
    # v3: quiz attempts synced from devices; the id is generated on the device.
    """
    CREATE TABLE quiz_attempts (
        id TEXT PRIMARY KEY,
        chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
        question_id TEXT NOT NULL,
        chosen_index INTEGER NOT NULL,
        correct INTEGER NOT NULL,
        answered_at TEXT NOT NULL,
        received_at TEXT NOT NULL
    );
    CREATE INDEX quiz_attempts_chapter ON quiz_attempts(chapter_id);
    """,
]


class Database:
    def __init__(self, path: Path) -> None:
        self.path = path

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            (version,) = conn.execute("PRAGMA user_version").fetchone()
            for number, migration in enumerate(MIGRATIONS[version:], start=version + 1):
                conn.executescript(migration)
                conn.execute(f"PRAGMA user_version = {number}")

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()
