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
    # v4: split student/teacher servers. Devices following a class (written by the student server,
    # read by the teacher console), teacher-verified diagram labels, teacher PIN and logins, and
    # transcript corrections.
    """
    CREATE TABLE session_devices (
        session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        device_id TEXT NOT NULL,
        label TEXT NOT NULL,
        joined_at TEXT NOT NULL,
        PRIMARY KEY (session_id, device_id)
    );
    CREATE TABLE diagram_labels (
        pdf_sha256 TEXT NOT NULL,
        diagram_id TEXT NOT NULL,
        node_id TEXT NOT NULL,
        label TEXT NOT NULL,
        label_short TEXT NOT NULL,
        verified_at TEXT NOT NULL,
        PRIMARY KEY (pdf_sha256, diagram_id, node_id)
    );
    CREATE TABLE teacher_pin (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pin_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE teacher_sessions (
        token_hash TEXT PRIMARY KEY,
        csrf_token TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
    );
    ALTER TABLE transcript_lines ADD COLUMN corrected INTEGER NOT NULL DEFAULT 0;
    -- Files gain the 'shared' kind (shared during a live class). SQLite cannot alter a CHECK,
    -- so the table is rebuilt with every row kept.
    CREATE TABLE files_v4 (
        id INTEGER PRIMARY KEY,
        chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('pdf', 'notes', 'shared')),
        filename TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        media_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL
    );
    INSERT INTO files_v4 SELECT id, chapter_id, kind, filename, stored_name, media_type, size_bytes
        FROM files;
    DROP TABLE files;
    ALTER TABLE files_v4 RENAME TO files;
    """,
]


def _statements(script: str) -> list[str]:
    """Splits a migration into single statements, so it can run inside one transaction."""
    statements: list[str] = []
    current = ""
    for line in script.splitlines(keepends=True):
        current += line
        if sqlite3.complete_statement(current):
            statements.append(current.strip())
            current = ""
    # A last statement may lack its semicolon (e.g. migration v2).
    statements.append(current.strip())
    return [s for s in statements if s]


# Two processes share the file; wait for the other's write instead of failing at once.
BUSY_TIMEOUT_S = 5.0


class Database:
    def __init__(self, path: Path) -> None:
        self.path = path

    def initialize(self) -> None:
        """WAL mode and migrations. Safe when the student and teacher servers start together:
        migrations run in one IMMEDIATE transaction, so only one process applies each."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.path, timeout=BUSY_TIMEOUT_S, isolation_level=None)
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("BEGIN IMMEDIATE")
            (version,) = conn.execute("PRAGMA user_version").fetchone()
            for number, migration in enumerate(MIGRATIONS[version:], start=version + 1):
                for statement in _statements(migration):
                    conn.execute(statement)
                conn.execute(f"PRAGMA user_version = {number}")
            conn.execute("COMMIT")
        except BaseException:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path, timeout=BUSY_TIMEOUT_S)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()
