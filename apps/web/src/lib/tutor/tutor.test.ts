import { describe, expect, it } from 'vitest';
import { CachedAnswersTutor, matchCachedAnswer } from './cachedAnswers';
import { ChunkIndex } from './retrieval';
import { processTerm, terms } from './terms';
import { sampleChunks, samplePack } from '../../test/sampleChapter';

const tutor = () => new CachedAnswersTutor(sampleChunks, samplePack.answers, samplePack.provider);

describe('terms', () => {
  it('drops stop words and possessives and stems plurals', () => {
    expect(terms('What is Ohm’s law?')).toEqual(['ohm', 'law']);
    expect(terms('How do resistances add in series circuits?')).toEqual([
      'resistance',
      'add',
      'series',
      'circuit',
    ]);
    expect(processTerm('the')).toBeNull();
    expect(processTerm('batteries')).toBe('battery');
  });
});

describe('ChunkIndex (BM25 retrieval)', () => {
  const index = new ChunkIndex(sampleChunks);

  it('ranks the passage that answers the question first', () => {
    expect(index.query('What is Ohm’s law?')[0]?.chunk.id).toBe(202);
    expect(index.query('how is a voltmeter connected')[0]?.chunk.page).toBe(2);
    expect(index.query('why are homes wired in parallel')[0]?.chunk.id).toBe(301);
  });

  it('can be limited to given pages', () => {
    const hits = index.query('current', { limit: 10, pages: [3] });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.chunk.page === 3)).toBe(true);
  });

  it('finds nothing for off-topic questions', () => {
    expect(index.query('Who won the cricket world cup?')).toEqual([]);
  });
});

describe('matchCachedAnswer', () => {
  it('matches every pre-written question to its own answer', () => {
    for (const answer of samplePack.answers) {
      for (const phrasing of [answer.question, ...answer.variants]) {
        expect(matchCachedAnswer(phrasing, samplePack.answers)?.answer.id, phrasing).toBe(
          answer.id,
        );
      }
    }
  });

  it('matches paraphrases', () => {
    expect(matchCachedAnswer('explain ohms law please', samplePack.answers)?.answer.id).toBe(
      'ohms-law',
    );
    expect(
      matchCachedAnswer('what are voltmeters connected to', samplePack.answers)?.answer.id,
    ).toBe('voltmeter');
  });

  it('does not stretch an answer to a different question', () => {
    expect(
      matchCachedAnswer(
        'What current flows through a 3 ohm resistor on a 6 V cell?',
        samplePack.answers,
      ),
    ).toBeNull();
  });
});

describe('CachedAnswersTutor', () => {
  it('answers with sources from the pages the answer is drawn from', async () => {
    const result = await tutor().ask('What is Ohm’s law?');
    expect(result.kind).toBe('answer');
    if (result.kind !== 'answer') return;
    expect(result.answer).toContain('V = IR');
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources.every((s) => s.page === 2)).toBe(true);
    expect(result.sources[0]?.chunkId).toBe(202);
  });

  it('says so when the chapter covers the topic but there is no answer, and shows passages', async () => {
    const result = await tutor().ask('What current flows through a 3 ohm resistor on a 6 V cell?');
    expect(result).toMatchObject({ kind: 'no-answer', reason: 'uncovered' });
    expect(result.sources.length).toBeGreaterThan(0);
  });

  it('refuses off-topic questions without sources', async () => {
    expect(await tutor().ask('Who won the cricket world cup?')).toEqual({
      kind: 'no-answer',
      reason: 'off-topic',
      sources: [],
    });
  });

  it('never answers for a chapter it has no pre-written answers for', async () => {
    const plain = new CachedAnswersTutor(sampleChunks, [], samplePack.provider);
    expect((await plain.ask('What is Ohm’s law?')).kind).toBe('no-answer');
  });
});
