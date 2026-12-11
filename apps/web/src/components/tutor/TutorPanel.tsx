import { useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import type { ChapterDetail, TutorPack, TutorResult, TutorSource } from '@saha/shared';
import { api, errorMessage } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { CachedAnswersTutor } from '../../lib/tutor/cachedAnswers';
import { getSpeechEngine } from '../../lib/speech/useReadAloud';
import { useAnnouncer } from '../../stores/announcer';
import { useSettings } from '../../stores/settings';
import { ErrorState, Loading } from '../Status';
import { chunkAnchor } from '../lesson/chapterSections';

type Outcome =
  | { status: 'pending' }
  | { status: 'done'; result: TutorResult }
  | { status: 'failed'; error: unknown };

interface Exchange {
  id: number;
  question: string;
  outcome: Outcome;
}

const NO_ANSWER: Record<Extract<TutorResult, { kind: 'no-answer' }>['reason'], string> = {
  'off-topic': 'This chapter does not cover that. Try asking about something in the chapter text.',
  uncovered: 'I do not have an answer for that. These parts of the chapter look related:',
};

function sourceLabel(source: TutorSource): string {
  if (source.source === 'transcript') return 'Class transcript';
  if (source.source === 'notes') return 'Teacher notes';
  return `Page ${source.page ?? '?'}`;
}

function excerpt(text: string, words = 18): string {
  const parts = text.split(/\s+/);
  return parts.length <= words ? text : `${parts.slice(0, words).join(' ')}…`;
}

function Sources({ sources, heading }: { sources: TutorSource[]; heading: string }) {
  const id = useId();
  if (sources.length === 0) return null;
  return (
    <div className="sources">
      <p className="sources__heading" id={id}>
        {heading}
      </p>
      <ol aria-labelledby={id}>
        {sources.map((s) => (
          <li key={s.chunkId}>
            {s.source === 'transcript' ? (
              <strong>{sourceLabel(s)}</strong>
            ) : (
              <a href={`#${chunkAnchor({ id: s.chunkId })}`}>{sourceLabel(s)}</a>
            )}
            : “{excerpt(s.text)}”
          </li>
        ))}
      </ol>
    </div>
  );
}

function ExchangeView({ exchange }: { exchange: Exchange }) {
  const readAloud = useSettings((s) => s.readAloud);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const { question, outcome } = exchange;
  return (
    <li className="exchange">
      <p className="exchange__question">
        <span className="visually-hidden">You asked: </span>
        {question}
      </p>
      {outcome.status === 'pending' && <p className="status--loading">Searching the chapter…</p>}
      {outcome.status === 'failed' && (
        <p className="field__error">The tutor could not answer: {errorMessage(outcome.error)}</p>
      )}
      {outcome.status === 'done' && outcome.result.kind === 'answer' && (
        <>
          <p className="exchange__answer">{outcome.result.answer}</p>
          {readAloud && getSpeechEngine().supported && (
            <button
              type="button"
              className="button button--secondary button--compact"
              onClick={() => {
                if (outcome.result.kind !== 'answer') return;
                getSpeechEngine().speak(outcome.result.answer, {
                  rate,
                  voiceURI,
                  onEnd: () => undefined,
                  onError: () => undefined,
                });
              }}
            >
              Read answer aloud
            </button>
          )}
          <Sources sources={outcome.result.sources} heading="Sources" />
        </>
      )}
      {outcome.status === 'done' && outcome.result.kind === 'no-answer' && (
        <>
          <p className="exchange__answer">{NO_ANSWER[outcome.result.reason]}</p>
          <Sources sources={outcome.result.sources} heading="Related passages" />
        </>
      )}
    </li>
  );
}

function announcement(result: TutorResult): string {
  return result.kind === 'answer'
    ? `Answer: ${result.answer} ${result.sources.length} sources listed.`
    : NO_ANSWER[result.reason];
}

function Tutor({ chapter, pack }: { chapter: ChapterDetail; pack: TutorPack }) {
  const id = useId();
  const announce = useAnnouncer((s) => s.announce);
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [question, setQuestion] = useState('');
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [error, setError] = useState<string | null>(null);
  const chunkKey = chapter.chunks.map((c) => c.id).join(',');
  const tutor = useMemo(
    () => new CachedAnswersTutor(chapter.chunks, pack.answers, pack.provider),
    // The chapter is re-fetched while open; rebuild the index only when its chunks change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chunkKey, pack],
  );
  const pending = exchanges.some((e) => e.outcome.status === 'pending');

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Type a question first.');
      input.current?.focus();
      return;
    }
    if (pending) return;
    setError(null);
    const exchangeId = nextId.current++;
    const update = (outcome: Outcome) => {
      setExchanges((all) => all.map((e) => (e.id === exchangeId ? { ...e, outcome } : e)));
    };
    setExchanges((all) => [
      { id: exchangeId, question: trimmed, outcome: { status: 'pending' } },
      ...all,
    ]);
    setQuestion('');
    try {
      const result = await tutor.ask(trimmed);
      update({ status: 'done', result });
      announce(announcement(result));
    } catch (failure) {
      update({ status: 'failed', error: failure });
      announce('The tutor could not answer.');
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void ask(question);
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
          <button className="button" type="submit" aria-disabled={pending}>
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
                    void ask(example);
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
      {exchanges.length > 0 && (
        <ol className="exchanges" aria-label="Questions and answers, newest first">
          {exchanges.map((e) => (
            <ExchangeView key={e.id} exchange={e} />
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
        sample chapter and matched to your question. Sources come from searching the chapter text.
      </p>
      {state.status === 'loading' && <Loading label="Loading the tutor…" />}
      {state.status === 'error' && (
        <ErrorState title="The tutor is not available." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' && <Tutor chapter={chapter} pack={state.data} />}
    </section>
  );
}
