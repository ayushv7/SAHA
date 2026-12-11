"""API models. These mirror packages/shared/src/api.ts; keep the two in step."""

from typing import Literal

from pydantic import BaseModel, Field, SecretStr, field_validator

from saha_server.ulr import UlrDocument, UlrSummary

__all__ = ["UlrDocument", "UlrSummary"]

AppEnvironment = Literal["development", "test", "production"]
ProviderKind = Literal["speech", "tutor", "diagram"]
DiagnosticProviderKind = Literal["speech", "tutor", "diagram", "ocr"]
ProviderState = Literal["healthy", "degraded", "unavailable", "simulated"]
ChapterFileKind = Literal["pdf", "notes", "shared"]
ChunkSource = Literal["pdf", "notes", "transcript"]
SessionStatus = Literal["live", "ended"]
AnswerMode = Literal["standard", "simpler", "example", "steps"]
AnswerOrigin = Literal["cached", "local-model", "cloud", "demo"]
TutorToolName = Literal[
    "search_lesson",
    "open_lesson_section",
    "explore_diagram",
    "simplify_explanation",
    "read_aloud",
    "generate_quiz",
]


class ProviderStatus(BaseModel):
    kind: ProviderKind
    name: str
    simulated: bool


class ProviderDiagnostic(BaseModel):
    kind: DiagnosticProviderKind
    name: str
    state: ProviderState
    simulated: bool
    detail: str | None = None


class DatabaseHealth(BaseModel):
    ok: bool
    schema_version: int
    integrity: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    lan_host: str
    providers: list[ProviderStatus]
    environment: AppEnvironment = "development"


class ReadinessResponse(BaseModel):
    status: Literal["healthy", "degraded", "unavailable"]
    environment: AppEnvironment
    database: DatabaseHealth
    providers: list[ProviderDiagnostic]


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
    # Set when `text` is a machine translation: the source text and its language.
    original: str | None = None
    original_lang: str | None = None
    # Numbers, units or formulas did not survive translation; check against the original.
    needs_review: bool = False
    # "Local model" or "Cloud · online (Grok)" for a translated chunk.
    translated_by: str | None = None


class TranscriptLine(BaseModel):
    seq: int
    text: str
    offset_ms: int
    # True once a teacher has corrected the line.
    corrected: bool = False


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
    ulr_summary: UlrSummary | None = None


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


class TutorAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    mode: AnswerMode = "standard"
    # Optional hint of passage IDs retrieved in the browser. Always validated against DB chunks.
    passage_ids: list[int] | None = Field(default=None, max_length=10)
    diagram_id: str | None = Field(default=None, max_length=100)
    follow_up_context: str | None = Field(default=None, max_length=500)

    @field_validator("question")
    @classmethod
    def _clean_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Enter a question.")
        return cleaned


class TutorCitation(BaseModel):
    chunk_id: int
    source: ChunkSource
    page: int | None
    start: int = Field(ge=0)
    end: int = Field(ge=0)


class TutorAnswerSentence(BaseModel):
    text: str
    citation: TutorCitation | None = None


class TutorRetrievedPassage(BaseModel):
    chunk_id: int
    source: ChunkSource
    page: int | None
    text: str
    relevance: float = Field(ge=0.0, le=1.0)
    cited: bool


class TutorRetrievalTrace(BaseModel):
    searched: int
    used: list[TutorRetrievedPassage]


class TutorToolAction(BaseModel):
    tool: TutorToolName
    label: str
    page: int | None = None
    chunk_id: int | None = None
    diagram_id: str | None = None
    query: str | None = None
    mode: AnswerMode | None = None


class TutorAskResponse(BaseModel):
    kind: Literal["answer", "no-answer"]
    chapter_id: int
    origin: AnswerOrigin | None = None
    mode: AnswerMode = "standard"
    format: Literal["paragraph", "steps"] = "paragraph"
    sentences: list[TutorAnswerSentence] = []
    available_modes: list[AnswerMode] = []
    reason: Literal["off-topic", "uncovered"] | None = None
    retrieval: TutorRetrievalTrace
    fallback_reason: str | None = None
    suggested_actions: list[TutorToolAction] = []


class QuizQuestion(BaseModel):
    id: str
    topic: str
    page: int
    prompt: str
    options: list[str]
    answer_index: int
    explanation: str
    hint: str | None = None
    origin: Literal["verified-fixture", "generated-ulr", "generated-local"] | None = None


class Quiz(BaseModel):
    """Questions for a chapter; empty when there is no quiz for it."""

    questions: list[QuizQuestion]
    verified: bool | None = None
    source_label: str | None = None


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


DiagramNodeKind = Literal[
    "battery",
    "cell",
    "resistor",
    "ammeter",
    "voltmeter",
    "wire",
    "junction",
    "switch",
    "bulb",
    "lens",
    "mirror",
    "ray",
    "axis",
    "point",
    "other",
]
VerificationState = Literal["model-proposed", "ocr-checked", "teacher-verified", "cached-verified"]
DiagramDomain = Literal["circuit", "optics", "graph"]
DiagramOrigin = Literal[
    "preverified", "model-proposed", "ocr-checked", "teacher-verified", "cached-verified"
]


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
    ocr_text: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    verification_state: VerificationState | None = None


class DiagramEdge(BaseModel):
    id: str
    source: str
    target: str
    # Bend points of the wire, for drawing and for animating focus along it.
    via: list[tuple[float, float]] = []
    connection_type: str | None = None
    direction: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    verified: bool = True
    verification_state: VerificationState | None = None


class Diagram(BaseModel):
    id: str
    title: str
    page: int
    summary: str
    nodes: list[DiagramNode]
    edges: list[DiagramEdge]
    domain: DiagramDomain = "circuit"
    origin: DiagramOrigin = "preverified"


class DiagramSet(BaseModel):
    extractor: ProviderStatus
    diagrams: list[Diagram]


# ---------- Teacher server ----------


class TeacherHealth(BaseModel):
    lan_host: str
    student_port: int
    pin_set: bool
    speech: ProviderStatus | None = None
    environment: AppEnvironment = "development"


class AudioChunkResponse(BaseModel):
    lines: list[TranscriptLine]
    retained: bool = False


class AuthStatus(BaseModel):
    pin_set: bool
    logged_in: bool
    # Sent on every write as X-CSRF-Token; only present when logged in.
    csrf_token: str | None = None


class PinRequest(BaseModel):
    pin: str = Field(min_length=6, max_length=12, pattern=r"^[0-9]+$")


class ConnectedDevice(BaseModel):
    id: str
    label: str
    joined_at: str


class CorrectLineRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ReviewItem(BaseModel):
    """A diagram label or connection edge nobody has checked yet."""

    chapter_id: int
    chapter_title: str
    diagram_id: str
    diagram_title: str
    node_id: str
    label: str
    label_short: str
    page: int
    detail: str
    item_kind: Literal["node", "edge"] = "node"
    edge_id: str | None = None
    connection_type: str | None = None
    confidence: float | None = None
    ocr_text: str | None = None
    reason: str | None = None


class VerifyLabelRequest(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    label_short: str = Field(max_length=40)


class VerifyEdgeRequest(BaseModel):
    connection_type: str | None = Field(default=None, max_length=60)
    verified: bool = True


class TopicInsight(BaseModel):
    topic: str
    answers: int
    correct: int


class ChapterInsights(BaseModel):
    """Aggregate only: answers from every device together, never per student."""

    chapter_id: int
    chapter_title: str
    answers: int
    topics: list[TopicInsight]


class StudentDocumentOptions(BaseModel):
    enabled: bool
    # Installed Tesseract packs, e.g. ["eng", "hin"]; "auto" uses all of them.
    ocr_languages: list[str]
    translation: bool
    # The school turned on Grok translation; a student may choose it per upload.
    cloud_translation: bool = False
    max_upload_bytes: int


class UploadJobStatus(BaseModel):
    job_id: str
    status: Literal["queued", "processing", "done", "error"]
    stage: Literal[
        "queued",
        "reading",
        "ocr",
        "structuring",
        "translating",
        "diagrams",
        "saving",
        "done",
        "error",
    ]
    current_page: int = 0
    total_pages: int = 0
    ocr_pages: int = 0
    message: str = ""
    chapter_id: int | None = None
    chapter: ChapterDetail | None = None
    error: str | None = None


class Overview(BaseModel):
    chapters: int
    classes_held: int
    answers: int
    correct: int
    live: SessionSummary | None
    recent: list[ChapterSummary]


class TeacherChapterQuiz(BaseModel):
    chapter_id: int
    questions: list[QuizQuestion]
    origin: str
    verified: bool


class SaveQuizRequest(BaseModel):
    questions: list[QuizQuestion]
    verified: bool = True


# ---- Lesson notes from a recording (Spec2 §0.3) ----

NoteKind = Literal["key_point", "definition", "formula", "example", "question", "action"]


class NotePoint(BaseModel):
    kind: NoteKind
    text: str = Field(min_length=1, max_length=600)
    # Transcript lines (seq) that support the point; the validator checks them.
    source_line_seqs: list[int] = Field(min_length=1, max_length=12)


class NoteSection(BaseModel):
    heading: str = Field(min_length=1, max_length=160)
    points: list[NotePoint] = Field(min_length=1, max_length=40)


class LessonNotes(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    sections: list[NoteSection] = Field(min_length=1, max_length=20)


class SavedNotes(BaseModel):
    id: int
    owner_kind: Literal["teacher", "student"]
    session_id: int | None
    chapter_id: int | None
    created_at: str
    model: str
    notes: LessonNotes
    # Points the validator removed because their cited lines did not support them.
    dropped_points: int = 0


class StudentRecordingSetting(BaseModel):
    allowed: bool


# ---- Experimental sign view (Spec2 §0.4) ----

SignLanguage = Literal["isl", "asl"]


class SignToken(BaseModel):
    gloss: str
    # True when no verified clip exists: the client shows the word letter by letter.
    fingerspell: bool
    clip_url: str | None = None


class SignGlossRequest(BaseModel):
    text: str = Field(min_length=1, max_length=400)
    language: SignLanguage | None = None


class SignGlossResponse(BaseModel):
    language: SignLanguage
    tokens: list[SignToken]
    # "local-model": sign-language word order from the local model; "word-order": English order.
    glossed_by: Literal["local-model", "word-order"]


class SignClip(BaseModel):
    id: int
    language: SignLanguage
    gloss: str
    url: str
    verified_at: str


# ---- Optional cloud model (Spec2 §0.6). The key is write-only: never returned. ----


class CloudLogEntry(BaseModel):
    feature: str
    enabled: bool
    by: str
    at: float


class CloudStatus(BaseModel):
    configured: bool
    key_last4: str | None
    model: str | None
    enabled: dict[str, bool]
    label: str
    log: list[CloudLogEntry]


class CloudKeyRequest(BaseModel):
    # None or empty clears the key.
    api_key: SecretStr | None = Field(default=None)


class CloudModelRequest(BaseModel):
    model: str = Field(min_length=1, max_length=120, pattern=r"^[A-Za-z0-9._:\-]+$")


class CloudFeatureRequest(BaseModel):
    enabled: bool
    disclosure_accepted: bool = False


# ---- SAHA Voice agent (Spec2 §8.2) ----

EvidenceType = Literal[
    "Source-grounded", "Deterministically checked", "AI-generated explanation", "Uncertain"
]


class VoiceAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    diagram_id: str | None = Field(default=None, max_length=80)
    section_id: int | None = None


class VoiceToolUse(BaseModel):
    tool: str
    ok: bool
    note: str


class VoiceAction(BaseModel):
    type: Literal["open_section", "read_aloud"]
    chunk_id: int | None = None


class VoiceAskResponse(BaseModel):
    chapter_id: int
    # "local-model" when the model chose the tools; "demo" for the keyword router.
    origin: AnswerOrigin
    evidence: EvidenceType
    sentences: list[TutorAnswerSentence]
    tools: list[VoiceToolUse]
    actions: list[VoiceAction] = []
    questions: list[QuizQuestion] = []


# ---- The document as it looks: page images with hover regions ----


class PageRegion(BaseModel):
    kind: Literal["sentence", "diagram"]
    # Fractions of the page width and height (0-1), so the client scales them with the image.
    x0: float
    y0: float
    x1: float
    y1: float
    text: str


class PageLayout(BaseModel):
    number: int
    width: float
    height: float
    regions: list[PageRegion]
