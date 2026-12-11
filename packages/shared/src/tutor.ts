import type { ChunkSource, ProviderStatus } from './api';

export interface TutorSource {
  chunkId: number;
  source: ChunkSource;
  page: number | null;
  text: string;
}

export type TutorResult =
  | { kind: 'answer'; answer: string; sources: TutorSource[] }
  | {
      kind: 'no-answer';
      /** off-topic: nothing in the chapter matches; uncovered: related text exists but no answer. */
      reason: 'off-topic' | 'uncovered';
      /** Passages that might still help; empty when off-topic. */
      sources: TutorSource[];
    };

/** Answers questions about one chapter, grounded in its text. */
export interface TutorProvider {
  readonly status: ProviderStatus;
  ask: (question: string) => Promise<TutorResult>;
}
