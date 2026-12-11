import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Chunk, Citation, QuizQuestion } from '@saha/shared';
import { recordAttempt } from '../../lib/offline/sync';
import { uuid } from '../../lib/offline/uuid';
import { topicMastery } from '../../lib/quiz/mastery';
import { isCorrect } from '../../lib/quiz/scoring';
import { useAttempts } from '../../lib/quiz/useAttempts';
import { citeSentence } from '../../lib/tutor/sentences';
import { useAnnouncer } from '../../stores/announcer';
import { useSettings } from '../../stores/settings';
import { getSpeechEngine } from '../../lib/speech/useReadAloud';
import { CitationChip } from '../tutor/CitationChip';
import { MasteryRings } from './MasteryRings';

/** The exact sentence on the question's page that its explanation restates. */
export function questionCitation(question: QuizQuestion, chunks: Chunk[]): Citation | null {
  const onPage = chunks.filter((c) => c.source === 'pdf' && c.page === question.page);
  const exact = citeSentence(question.explanation, onPage);
  if (exact) return exact;
  const first = onPage[0];
  return first
    ? { chunkId: first.id, source: 'pdf', page: first.page, start: 0, end: first.text.length }
    : null;
}

interface QuizRunnerProps {
  /** Read each question and its options aloud; keys 1–4 choose (ALO: Non-visual pathway). */
  audio?: boolean;
  /** Shown with the results, e.g. "Why this is on". */
  resultsExtra?: ReactNode;
  chapterId: number;
  questions: QuizQuestion[];
  /** Every question in the chapter's quiz, for mastery across topics. */
  allQuestions: QuizQuestion[];
  chunks: Chunk[];
}

export function QuizRunner({
  audio = false,
  resultsExtra = null,
  chapterId,
  questions,
  allQuestions,
  chunks,
}: QuizRunnerProps) {
  const id = useId();
  const announce = useAnnouncer((s) => s.announce);
  const attempts = useAttempts(chapterId);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [checked, setChecked] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const firstOption = useRef<HTMLInputElement>(null);
  const finished = results.length === questions.length && checked === null;
  const question = questions[index];

  // Audio quiz: speak the question and options whenever a new question appears.
  const rate = useSettings((st) => st.speechRate);
  const voiceURI = useSettings((st) => st.voiceURI);
  useEffect(() => {
    if (!audio || !question || checked !== null) return;
    const options = question.options.map((o, i) => `Option ${i + 1}: ${o}.`).join(' ');
    getSpeechEngine().speak(
      `Question ${index + 1} of ${questions.length}. ${question.prompt} ${options} Press 1 to ${question.options.length} to choose, then Enter to check.`,
      { rate, voiceURI, onEnd: () => undefined, onError: () => undefined },
    );
  }, [audio, question, checked, index, questions.length, rate, voiceURI]);

  // Audio quiz: number keys choose an option.
  useEffect(() => {
    if (!audio || !question || checked !== null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement && event.target.type === 'text') return;
      const n = Number(event.key);
      if (Number.isInteger(n) && n >= 1 && n <= question.options.length) {
        setChosen(n - 1);
        setError(null);
        getSpeechEngine().speak(`Option ${n}: ${question.options[n - 1] ?? ''}.`, {
          rate,
          voiceURI,
          onEnd: () => undefined,
          onError: () => undefined,
        });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [audio, question, checked, rate, voiceURI]);

  // After checking, move focus to the feedback so it is read next.
  useEffect(() => {
    if (checked !== null) feedback.current?.focus();
  }, [checked]);

  // Move focus to the new question or the summary, but not on first render.
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = true;
  }, [index, finished]);

  if (finished) {
    const correct = results.filter(Boolean).length;
    return (
      <section aria-labelledby={`${id}-done`}>
        <h2 id={`${id}-done`} tabIndex={-1} ref={heading}>
          You got {correct} of {questions.length}
        </h2>
        <p>
          Your answers are saved on this device and sync with the school server when it is
          reachable.
        </p>
        <MasteryRings mastery={topicMastery(allQuestions, attempts)} chapterId={chapterId} />
        {resultsExtra}
        <div className="button-row">
          <button
            type="button"
            className="button"
            onClick={() => {
              setResults([]);
              setIndex(0);
            }}
          >
            Try again
          </button>
          <Link to={`/learn/${chapterId}`}>Back to the chapter</Link>
        </div>
      </section>
    );
  }
  if (!question) return null;

  const check = async () => {
    if (chosen === null) {
      setError('Choose an answer first.');
      firstOption.current?.focus();
      return;
    }
    setError(null);
    const correct = isCorrect(question, chosen);
    await recordAttempt({
      id: uuid(),
      chapter_id: chapterId,
      question_id: question.id,
      chosen_index: chosen,
      correct,
      answered_at: new Date().toISOString(),
    });
    setChecked(correct);
    setResults((r) => [...r, correct]);
    const verdict = correct
      ? 'Correct.'
      : `Not quite. The answer is: ${question.options[question.answer_index] ?? ''}.`;
    announce(verdict);
    if (audio) {
      getSpeechEngine().speak(`${verdict} ${question.explanation}`, {
        rate,
        voiceURI,
        onEnd: () => undefined,
        onError: () => undefined,
      });
    }
    feedback.current?.focus();
  };

  const next = () => {
    setChecked(null);
    setChosen(null);
    if (index + 1 < questions.length) setIndex(index + 1);
  };

  const citation = questionCitation(question, chunks);
  const last = index + 1 === questions.length;

  return (
    <section aria-labelledby={`${id}-q`} className="quiz">
      <p className="quiz__progress">
        Question {index + 1} of {questions.length} · {question.topic}
        {audio && ' · Audio quiz: press 1 to 4 to choose'}
      </p>
      <div className="quiz__bar" aria-hidden="true">
        <span style={{ width: `${(index / questions.length) * 100}%` }} />
      </div>
      <h2 id={`${id}-q`} tabIndex={-1} ref={heading}>
        {question.prompt}
      </h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (checked === null) void check();
          else next();
        }}
      >
        <fieldset className="field" aria-describedby={error ? `${id}-error` : undefined}>
          <legend className="visually-hidden">{question.prompt}</legend>
          <div className="quiz__options">
            {question.options.map((option, i) => {
              const state =
                checked === null
                  ? ''
                  : i === question.answer_index
                    ? ' quiz__option--right'
                    : i === chosen
                      ? ' quiz__option--wrong'
                      : '';
              return (
                <label key={option} className={`quiz__option${state}`}>
                  <input
                    ref={i === 0 ? firstOption : undefined}
                    type="radio"
                    name={`${id}-option`}
                    value={i}
                    checked={chosen === i}
                    disabled={checked !== null}
                    onChange={() => {
                      setChosen(i);
                      setError(null);
                    }}
                  />
                  {option}
                </label>
              );
            })}
          </div>
          {error && (
            <p className="field__error" id={`${id}-error`}>
              {error}
            </p>
          )}
        </fieldset>
        {checked !== null && (
          <div
            ref={feedback}
            tabIndex={-1}
            className={checked ? 'status status--success' : 'status status--error'}
          >
            <p className="status__title">
              {checked
                ? 'Correct.'
                : `Not quite. The answer is: ${question.options[question.answer_index] ?? ''}.`}
            </p>
            <p>
              {question.explanation} {citation && <CitationChip citation={citation} />}
            </p>
          </div>
        )}
        <div className="button-row quiz__actions">
          <button type="submit" className="button">
            {checked === null ? 'Check answer' : last ? 'See results' : 'Next question'}
          </button>
        </div>
      </form>
    </section>
  );
}
