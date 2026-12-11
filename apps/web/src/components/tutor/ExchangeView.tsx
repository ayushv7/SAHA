import { useId, useRef, useState } from 'react';
import type { AnswerMode, AnswerOrigin } from '@saha/shared';
import { errorMessage } from '../../lib/api';
import { getSpeechEngine } from '../../lib/speech/useReadAloud';
import { useSettings } from '../../stores/settings';
import { AnswerBody } from './AnswerBody';
import { isActive, type Exchange } from './exchanges';
import { OriginBadge } from './OriginBadge';
import { RetrievalView } from './RetrievalView';

export const MODE_LABEL: Record<AnswerMode, string> = {
  standard: 'Standard',
  simpler: 'Simpler',
  example: 'Example',
  steps: 'Step by step',
};
const ALL_MODES: AnswerMode[] = ['standard', 'simpler', 'example', 'steps'];

export const NO_ANSWER = {
  'off-topic': 'I can’t verify that from this chapter. Nothing in it matches your question.',
  uncovered: 'I can’t verify that from this chapter. These are the nearest sources:',
} as const;

interface Props {
  exchange: Exchange;
  origin: AnswerOrigin;
  onStop: () => void;
  onMode: (mode: AnswerMode) => void;
}

function ModeButtons({ exchange, onMode }: Pick<Props, 'exchange' | 'onMode'>) {
  const id = useId();
  const busy = isActive(exchange);
  return (
    <div className="modes" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="modes__label">
        Answer style
      </span>
      {ALL_MODES.map((mode) => {
        const available = exchange.modes.includes(mode);
        const disabled = busy || !available || exchange.mode === mode;
        return (
          <button
            key={mode}
            type="button"
            className="chip chip--mode"
            aria-pressed={exchange.mode === mode}
            aria-disabled={disabled}
            aria-label={
              available ? undefined : `${MODE_LABEL[mode]}, not available for this answer`
            }
            onClick={() => {
              if (!disabled) onMode(mode);
            }}
          >
            {MODE_LABEL[mode]}
          </button>
        );
      })}
    </div>
  );
}

export function ExchangeView({ exchange, origin, onStop, onMode }: Props) {
  const answerRef = useRef<HTMLDivElement>(null);
  const [speaking, setSpeaking] = useState(false);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const { question, status, retrieval, streamed, result } = exchange;
  const answered = result?.kind === 'answer' || status === 'streaming';
  const speech = getSpeechEngine();

  const toggleSpeak = () => {
    if (!result || result.kind !== 'answer' || !speech.supported) return;
    if (speaking) {
      speech.cancel();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speech.speak(result.sentences.map((s) => s.text).join(' '), {
      rate,
      voiceURI,
      onEnd: () => {
        setSpeaking(false);
      },
      onError: () => {
        setSpeaking(false);
      },
    });
  };

  return (
    <li className="exchange">
      <p className="exchange__question">
        <span className="visually-hidden">You asked: </span>
        {question}
      </p>
      {retrieval && <RetrievalView trace={retrieval} answered={answered} />}
      <div ref={answerRef} tabIndex={-1} className="exchange__body">
        {status === 'searching' && <p className="status--loading">Searching the chapter…</p>}
        {(status === 'streaming' || status === 'stopped') && (
          <>
            <OriginBadge origin={exchange.origin ?? origin} />
            <p
              className={status === 'streaming' ? 'answer answer--streaming' : 'answer'}
              aria-busy={status === 'streaming'}
            >
              {streamed}
            </p>
            {status === 'stopped' && (
              <p className="field__hint">Stopped. Sources appear once an answer finishes.</p>
            )}
          </>
        )}
        {status === 'streaming' && (
          <button
            type="button"
            className="button button--secondary button--compact"
            onClick={() => {
              onStop();
              answerRef.current?.focus();
            }}
          >
            Stop
          </button>
        )}
        {status === 'failed' && (
          <p className="field__error">The tutor could not answer: {errorMessage(exchange.error)}</p>
        )}
        {status === 'done' && result?.kind === 'answer' && (
          <>
            <OriginBadge origin={result.origin} />
            {speech.supported && (
              <button
                type="button"
                className="chip chip--compact"
                aria-pressed={speaking}
                onClick={toggleSpeak}
              >
                {speaking ? 'Stop reading' : 'Read answer aloud'}
              </button>
            )}
            <AnswerBody answer={result} />
          </>
        )}
        {status === 'done' && result?.kind === 'no-answer' && (
          <p className="answer">{NO_ANSWER[result.reason]}</p>
        )}
      </div>
      {exchange.modes.length > 0 && <ModeButtons exchange={exchange} onMode={onMode} />}
    </li>
  );
}
