"""API models. These mirror packages/shared/src/api.ts; keep the two in step."""

from typing import Literal

from pydantic import BaseModel

ProviderKind = Literal["speech", "tutor", "diagram"]
ChapterFileKind = Literal["pdf", "notes"]
ChunkSource = Literal["pdf", "notes", "transcript"]
SessionStatus = Literal["live", "ended"]


class ProviderStatus(BaseModel):
    kind: ProviderKind
    name: str
    simulated: bool


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    lan_host: str
    providers: list[ProviderStatus]


class ChapterSummary(BaseModel):
    id: int
    subject: str
    title: str
    created_at: str


class ChapterFile(BaseModel):
    id: int
    kind: ChapterFileKind
    filename: str
    url: str
    size_bytes: int


class Chunk(BaseModel):
    id: int
    source: ChunkSource
    page: int | None
    text: str


class TranscriptLine(BaseModel):
    seq: int
    text: str
    offset_ms: int


class SessionSummary(BaseModel):
    id: int
    chapter_id: int
    chapter_title: str
    subject: str
    status: SessionStatus
    started_at: str
    ended_at: str | None


class Transcript(BaseModel):
    session: SessionSummary
    lines: list[TranscriptLine]


class ChapterDetail(ChapterSummary):
    files: list[ChapterFile]
    chunks: list[Chunk]
    transcripts: list[Transcript]


class StartSessionRequest(BaseModel):
    chapter_id: int


class CachedAnswer(BaseModel):
    id: str
    question: str
    variants: list[str]
    answer: str
    pages: list[int]


class TutorPack(BaseModel):
    provider: ProviderStatus
    answers: list[CachedAnswer]
