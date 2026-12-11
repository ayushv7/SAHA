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

export type ChapterFileKind = 'pdf' | 'notes';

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
