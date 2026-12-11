import { useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import type { ChapterDetail, TutorPack, TutorResult } from '@saha/shared';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { CachedAnswersTutor } from '../../lib/tutor/cachedAnswers';
import { useAnnouncer } from '../../stores/announcer';
import { useSettings } from '../../stores/settings';
import { ErrorState, Loading } from '../Status';
import { longLabel } from './citationLabel';
import { ExchangeView, NO_ANSWER } from './ExchangeView';
import { useTutorSession } from './useTutorSession';

/** Reading pace for typed-out pre-written answers (two words per step). */
const TYPING_DELAY_MS = 70;

function announcement(result: TutorResult): string {
  if (result.kind === 'no-answer') return NO_ANSWER[result.reason];
  const text = result.sentences.map((s) => s.text).join(' ');
  const cited = new Set(
    result.sentences.flatMap((s) => (s.citation ? [longLabel(s.citation)] : [])),
  );
  const sources = cited.size ? ` Sources: ${[...cited].join(', ')}.` : '';
  return `Answer, pre-written and available offline: ${text}${sources}`;
}

function useTypingDelay(): number {
  const typeOut = useSettings((s) => s.typeOutAnswers);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return typeOut && !reduce ? TYPING_DELAY_MS : 0;
}

function Tutor({ chapter, pack }: { chapter: ChapterDetail; pack: TutorPack }) {
  const id = useId();
  const announce = useAnnouncer((s) => s.announce);
  const input = useRef<HTMLInputElement>(null);
  const [question, setQuestion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const chunkKey = chapter.chunks.map((c) => c.id).join(',');
  const tutor = useMemo(
    () => new CachedAnswersTutor(chapter.chunks, pack.answers, pack.provider),
    // The chapter is re-fetched while open; rebuild the index only when its chunks change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chunkKey, pack],
  );
  const session = useTutorSession(tutor, {
    typingDelayMs: useTypingDelay(),
    onDone: (result) => {
      announce(announcement(result));
    },
    onStopped: () => {
      announce('Stopped.');
    },
  });

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Type a question first.');
      input.current?.focus();
      return;
    }
    setError(null);
    setQuestion('');
    session.ask(trimmed);
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    ask(question);
  };

  const examples = pack.answers.slice(0, 4).map((a) => a.question);

  return (
    <>
      <form className="form tutor__form" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor={`${id}-q`}>Your question</label>
          <input
            ref={input}
            id={`${id}-q`}
            type="text"
            autoComplete="off"
            value={question}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => {
              setQuestion(e.target.value);
            }}
          />
          {error && (
            <p className="field__error" id={`${id}-error`}>
              {error}
            </p>
          )}
        </div>
        <div>
          <button className="button" type="submit">
            Ask
          </button>
        </div>
      </form>
      {examples.length > 0 ? (
        <div className="tutor__examples">
          <p id={`${id}-examples`}>Questions this demo has answers for:</p>
          <ul aria-labelledby={`${id}-examples`}>
            {examples.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    ask(example);
                  }}
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="field__hint">
          There are no pre-written answers for this chapter, so the tutor can only point you to
          related passages.
        </p>
      )}
      {session.exchanges.length > 0 && (
        <ol className="exchanges" aria-label="Questions and answers, newest first">
          {session.exchanges.map((e) => (
            <ExchangeView
              key={e.id}
              exchange={e}
              origin={tutor.origin}
              onStop={() => {
                session.stop(e.id);
              }}
              onMode={(mode) => {
                session.changeMode(e.id, e.question, mode);
              }}
            />
          ))}
        </ol>
      )}
    </>
  );
}

/** Ask questions about the chapter; answers are grounded in its text and cite their sources. */
export function TutorPanel({ chapter }: { chapter: ChapterDetail }) {
  const id = useId();
  const { state, reload } = useAsync(
    (signal) => api.tutorPack(chapter.id, signal),
    `tutor-${chapter.id}`,
  );
  return (
    <section className="section tutor" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Ask about this chapter</h2>
      <p className="tutor__label">
        <span className="badge badge--simulated">Simulated</span> Answers are pre-written for this
        sample chapter and matched to your question. Retrieval and sources are real: SAHA searches
        the chapter text and points to the exact sentence.
      </p>
      {state.status === 'loading' && <Loading label="Loading the tutor…" />}
      {state.status === 'error' && (
        <ErrorState title="The tutor is not available." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' && <Tutor chapter={chapter} pack={state.data} />}
    </section>
  );
}
