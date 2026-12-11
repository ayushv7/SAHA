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
