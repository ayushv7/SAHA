"""API models. These mirror packages/shared/src/api.ts; keep the two in step."""

from typing import Literal

from pydantic import BaseModel, Field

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


class AnswerModes(BaseModel):
    """Other versions of an answer. None where the chapter has no grounded version."""

    simpler: str | None = None
    example: str | None = None
    steps: list[str] | None = None


class CachedAnswer(BaseModel):
    id: str
    question: str
    variants: list[str]
    answer: str
    pages: list[int]
    modes: AnswerModes = AnswerModes()


class TutorPack(BaseModel):
    provider: ProviderStatus
    answers: list[CachedAnswer]


class QuizQuestion(BaseModel):
    id: str
    topic: str
    page: int
    prompt: str
    options: list[str]
    answer_index: int
    explanation: str


class Quiz(BaseModel):
    """Questions for a chapter; empty when there is no quiz for it."""

    questions: list[QuizQuestion]


class QuizAttempt(BaseModel):
    # Client-generated UUID, so a retried upload is stored once.
    id: str = Field(min_length=8, max_length=64)
    chapter_id: int
    question_id: str
    chosen_index: int = Field(ge=0)
    correct: bool
    answered_at: str


class RejectedAttempt(BaseModel):
    id: str
    reason: str


class SyncResult(BaseModel):
    accepted: list[str]
    rejected: list[RejectedAttempt]


DiagramNodeKind = Literal["cell", "switch", "bulb", "resistor", "junction"]


class DiagramNode(BaseModel):
    id: str
    kind: DiagramNodeKind
    label: str
    # Drawn on the diagram; empty for parts drawn without text (junction dots).
    label_short: str
    # Position on a 0-100 square canvas; y grows downwards.
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    # False when nobody has checked the extracted label; DiagramVoice speaks a warning.
    verified: bool
    page: int
    detail: str


class DiagramEdge(BaseModel):
    id: str
    source: str
    target: str
    # Bend points of the wire, for drawing and for animating focus along it.
    via: list[tuple[float, float]] = []


class Diagram(BaseModel):
    id: str
    title: str
    page: int
    summary: str
    nodes: list[DiagramNode]
    edges: list[DiagramEdge]


class DiagramSet(BaseModel):
    extractor: ProviderStatus
    diagrams: list[Diagram]
