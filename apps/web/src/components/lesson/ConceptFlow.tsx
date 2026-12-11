import { useEffect, useId, useMemo } from 'react';
import type { Chunk } from '@saha/shared';
import { useReadAloud } from '../../lib/speech/useReadAloud';
import { sentenceSpans } from '../../lib/tutor/sentences';
import { reducedMotion } from '../../lib/motion';
import { KeyTerms } from '../KeyTerms';
import { chapterSections } from './chapterSections';

export interface Idea {
  key: string;
  section: string;
  text: string;
}

/** The chapter as a list of single ideas (sentences), keeping their sections. */
export function ideasOf(chunks: Chunk[]): Idea[] {
  return chapterSections(chunks).flatMap((section) =>
    section.chunks.flatMap((chunk) =>
      sentenceSpans(chunk.text).map((s) => ({
        key: `${chunk.id}-${s.start}`,
        section: section.label,
        text: s.text,
      })),
    ),
  );
}

/** Reading pathway: one idea per line, highlighted as it is read aloud, key terms marked. */
export function ConceptFlow({
  chunks,
  terms,
}: {
  chunks: Chunk[];
  terms: readonly string[] | null;
}) {
  const id = useId();
  const ideas = useMemo(() => ideasOf(chunks), [chunks]);
  const texts = useMemo(() => ideas.map((i) => i.text), [ideas]);
  const { state, supported, dispatch } = useReadAloud(texts);
  const current = state.index ?? 0;

  useEffect(() => {
    if (state.index === null) return;
    document
      .getElementById(`${id}-idea-${state.index}`)
      ?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [id, state.index]);

  return (
    <section className="section concept-flow" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>ConceptFlow</h2>
      <p className="field__hint">One idea at a time. The idea being read is highlighted.</p>
      <div className="player" role="group" aria-label="ConceptFlow controls">
        <button
          type="button"
          className="button button--secondary button--compact"
          aria-disabled={current === 0}
          onClick={() => {
            if (current > 0) dispatch({ type: 'previous' });
          }}
        >
          Previous idea
        </button>
        {supported && (
          <button
            type="button"
            className="button button--compact"
            onClick={() => {
              dispatch(
                state.status === 'playing'
                  ? { type: 'pause' }
                  : state.status === 'paused'
                    ? { type: 'resume' }
                    : { type: 'play' },
              );
            }}
          >
            {state.status === 'playing'
              ? 'Pause'
              : state.status === 'paused'
                ? 'Resume'
                : 'Read along'}
          </button>
        )}
        <button
          type="button"
          className="button button--secondary button--compact"
          aria-disabled={current >= ideas.length - 1}
          onClick={() => {
            if (current < ideas.length - 1) dispatch({ type: 'next' });
          }}
        >
          Next idea
        </button>
        <p className="player__status">
          Idea {current + 1} of {ideas.length}
        </p>
      </div>
      <ol className="ideas">
        {ideas.map((idea, i) => (
          <li
            key={idea.key}
            id={`${id}-idea-${i}`}
            className="idea"
            aria-current={i === current ? 'step' : undefined}
          >
            {(i === 0 || ideas[i - 1]?.section !== idea.section) && (
              <span className="idea__section">{idea.section}</span>
            )}
            <KeyTerms text={idea.text} terms={terms} />
          </li>
        ))}
      </ol>
    </section>
  );
}
