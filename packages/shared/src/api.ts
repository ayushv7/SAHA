import type { AnswerMode, AnswerOrigin } from './tutor';

/** Wire types shared by the web client and the FastAPI server (snake_case mirrors the JSON). */

export type ProviderKind = 'speech' | 'tutor' | 'diagram';

export interface ProviderStatus {
  kind: ProviderKind;
  name: string;
  /** True when a demo implementation stands in for the real capability. */
  simulated: boolean;
}

export interface HealthResponse {
  status: 'ok';
  /** LAN IPv4 address of the school server, used to build join links for other devices. */
  lan_host: string;
  providers: ProviderStatus[];
}

export interface ChapterSummary {
  id: number;
  subject: string;
  title: string;
  created_at: string;
}

/** shared: a file the teacher shared during a live class. */
export type ChapterFileKind = 'pdf' | 'notes' | 'shared';

export interface ChapterFile {
  id: number;
  kind: ChapterFileKind;
  filename: string;
  url: string;
  size_bytes: number;
}

export type ChunkSource = 'pdf' | 'notes' | 'transcript';

export interface Chunk {
  id: number;
  source: ChunkSource;
  /** 1-based PDF page, or null for notes and transcripts. */
  page: number | null;
  text: string;
}

export interface TranscriptLine {
  seq: number;
  text: string;
  /** Milliseconds from the start of the session. */
  offset_ms: number;
  /** True once a teacher has corrected the line. */
  corrected?: boolean;
}

export type SessionStatus = 'live' | 'ended';

export interface SessionSummary {
  id: number;
  chapter_id: number;
  chapter_title: string;
  subject: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
}

export interface Transcript {
  session: SessionSummary;
  lines: TranscriptLine[];
}

export interface ChapterDetail extends ChapterSummary {
  files: ChapterFile[];
  chunks: Chunk[];
  transcripts: Transcript[];
}

export interface ApiError {
  detail: string;
}

export interface CachedAnswer {
  id: string;
  question: string;
  /** Other ways students phrase the same question. */
  variants: string[];
  answer: string;
  /** PDF pages the answer is drawn from. */
  pages: number[];
  /** Other versions; null where the chapter has no grounded version. */
  modes: {
    simpler?: string | null;
    example?: string | null;
    steps?: string[] | null;
  };
}

export interface TutorPack {
  provider: ProviderStatus;
  /** Empty when the server has no pre-written answers for this chapter. */
  answers: CachedAnswer[];
}

export interface TutorAskRequest {
  question: string;
  mode?: AnswerMode;
  /** Optional passage IDs from browser search; validated against the database on the server. */
  passage_ids?: number[];
}

export interface TutorCitation {
  chunk_id: number;
  source: ChunkSource;
  page: number | null;
  start: number;
  end: number;
}

export interface TutorAnswerSentence {
  text: string;
  citation: TutorCitation | null;
}

export interface TutorRetrievedPassage {
  chunk_id: number;
  source: ChunkSource;
  page: number | null;
  text: string;
  relevance: number;
  cited: boolean;
}

export interface TutorRetrievalTrace {
  searched: number;
  used: TutorRetrievedPassage[];
}

export interface TutorAskResponse {
  kind: 'answer' | 'no-answer';
  chapter_id: number;
  origin: AnswerOrigin | null;
  mode: AnswerMode;
  format: 'paragraph' | 'steps';
  sentences: TutorAnswerSentence[];
  available_modes: AnswerMode[];
  reason: 'off-topic' | 'uncovered' | null;
  retrieval: TutorRetrievalTrace;
  fallback_reason: string | null;
}

export interface QuizQuestion {
  id: string;
  topic: string;
  /** PDF page the explanation restates. */
  page: number;
  prompt: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface Quiz {
  /** Empty when there is no quiz for the chapter. */
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  /** Generated on the device, so retried uploads are stored once. */
  id: string;
  chapter_id: number;
  question_id: string;
  chosen_index: number;
  correct: boolean;
  answered_at: string;
}

export interface SyncResult {
  accepted: string[];
  rejected: { id: string; reason: string }[];
}

export type DiagramNodeKind = 'cell' | 'switch' | 'bulb' | 'resistor' | 'junction';

export interface DiagramNode {
  id: string;
  kind: DiagramNodeKind;
  /** Spoken and listed. */
  label: string;
  /** Drawn on the diagram; empty for parts drawn without text (junction dots). */
  label_short: string;
  /** Position on a 0–100 square canvas; y grows downwards. */
  x: number;
  y: number;
  /** False when nobody has checked the extracted label; DiagramVoice speaks a warning. */
  verified: boolean;
  page: number;
  detail: string;
}

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  /** Bend points of the wire. */
  via: [number, number][];
}

export interface Diagram {
  id: string;
  title: string;
  page: number;
  summary: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface DiagramSet {
  extractor: ProviderStatus;
  diagrams: Diagram[];
}

// ---------- Teacher server ----------

export interface TeacherHealth {
  lan_host: string;
  /** Port students use (the student app), for join links and the QR code. */
  student_port: number;
  pin_set: boolean;
}

export interface AuthStatus {
  pin_set: boolean;
  logged_in: boolean;
  /** Sent on every write as X-CSRF-Token; only present when logged in. */
  csrf_token: string | null;
}

export interface ReviewItem {
  chapter_id: number;
  chapter_title: string;
  diagram_id: string;
  diagram_title: string;
  node_id: string;
  label: string;
  label_short: string;
  page: number;
  detail: string;
}

export interface TopicInsight {
  topic: string;
  answers: number;
  correct: number;
}

/** Aggregate only: answers from every device together, never per student. */
export interface ChapterInsights {
  chapter_id: number;
  chapter_title: string;
  answers: number;
  topics: TopicInsight[];
}

export interface Overview {
  chapters: number;
  classes_held: number;
  answers: number;
  correct: number;
  live: SessionSummary | null;
  recent: ChapterSummary[];
}
