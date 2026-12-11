import type {
  CachedAnswer,
  Chunk,
  ProviderStatus,
  TutorProvider,
  TutorResult,
  TutorSource,
} from '@saha/shared';
import { ChunkIndex } from './retrieval';
import { terms } from './terms';

/** Minimum Dice overlap between question terms for a pre-written answer to count as a match. */
export const MATCH_THRESHOLD = 0.5;

function dice(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const term of a) if (b.has(term)) shared += 1;
  return (2 * shared) / (a.size + b.size);
}

export interface Match {
  answer: CachedAnswer;
  score: number;
}

/** Best pre-written answer for `question`, or null if none is close enough. */
export function matchCachedAnswer(question: string, answers: CachedAnswer[]): Match | null {
  const asked = new Set(terms(question));
  let best: Match | null = null;
  for (const answer of answers) {
    for (const phrasing of [answer.question, ...answer.variants]) {
      const score = dice(asked, new Set(terms(phrasing)));
      if (!best || score > best.score) best = { answer, score };
    }
  }
  return best && best.score >= MATCH_THRESHOLD ? best : null;
}

const toSource = ({ id, source, page, text }: Chunk): TutorSource => ({
  chunkId: id,
  source,
  page,
  text,
});

/**
 * Simulated tutor: pre-written answers for known chapters, matched to the question, with sources
 * found by searching the real chapter text. It never writes new text, so it cannot make things up;
 * anything it has no answer for gets an honest "not in this chapter".
 */
export class CachedAnswersTutor implements TutorProvider {
  readonly status: ProviderStatus;
  private readonly index: ChunkIndex;
  private readonly chunks: Chunk[];
  private readonly answers: CachedAnswer[];

  constructor(chunks: Chunk[], answers: CachedAnswer[], status: ProviderStatus) {
    this.chunks = chunks;
    this.answers = answers;
    this.status = status;
    this.index = new ChunkIndex(chunks);
  }

  ask(question: string): Promise<TutorResult> {
    return Promise.resolve(this.answer(question));
  }

  private answer(question: string): TutorResult {
    const related = this.index.query(question).map((h) => toSource(h.chunk));
    const match = matchCachedAnswer(question, this.answers);
    if (!match) {
      return related.length === 0
        ? { kind: 'no-answer', reason: 'off-topic', sources: [] }
        : { kind: 'no-answer', reason: 'uncovered', sources: related };
    }
    const { pages } = match.answer;
    // Cite the passages on the answer's pages that best match the question; fall back to the
    // start of each cited page so an answer is never shown without a source.
    let sources = this.index.query(question, { limit: 2, pages }).map((h) => toSource(h.chunk));
    if (sources.length === 0) {
      sources = pages
        .map((page) => this.chunks.find((c) => c.source === 'pdf' && c.page === page))
        .filter((c): c is Chunk => c !== undefined)
        .map(toSource);
    }
    return { kind: 'answer', answer: match.answer.answer, sources };
  }
}
