import { useEffect, useId, useState } from 'react';
import { getSpeechEngine } from '../lib/speech/useReadAloud';
import type { VoiceOption } from '../lib/speech/engine';
import { SPEECH_RATES, useSettings, type LessonMode, type Settings } from '../stores/settings';
import { useAnnouncer } from '../stores/announcer';

type ChoiceKey = 'textSize' | 'contrast' | 'spacing' | 'readingWidth' | 'captionSize' | 'theme';

interface Choice<K extends ChoiceKey> {
  key: K;
  legend: string;
  hint?: string;
  options: { value: Settings[K]; label: string }[];
}

const SIZES = [
  { value: 'standard', label: 'Standard' },
  { value: 'large', label: 'Large' },
  { value: 'x-large', label: 'Extra large' },
] as const;

const textSize: Choice<'textSize'> = { key: 'textSize', legend: 'Text size', options: [...SIZES] };
const captionSize: Choice<'captionSize'> = {
  key: 'captionSize',
  legend: 'Caption size',
  hint: 'Live captions, on top of the text size.',
  options: [...SIZES],
};
const theme: Choice<'theme'> = {
  key: 'theme',
  legend: 'Theme',
  options: [
    { value: 'system', label: 'Same as this device' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ],
};
const contrast: Choice<'contrast'> = {
  key: 'contrast',
  legend: 'Contrast',
  options: [
    { value: 'standard', label: 'Standard' },
    { value: 'high', label: 'High' },
  ],
};
const spacing: Choice<'spacing'> = {
  key: 'spacing',
  legend: 'Text spacing',
  options: [
    { value: 'standard', label: 'Standard' },
    { value: 'wide', label: 'Wide' },
  ],
};
const readingWidth: Choice<'readingWidth'> = {
  key: 'readingWidth',
  legend: 'Reading width',
  options: [
    { value: 'narrow', label: 'Focused (52 ch)' },
    { value: 'standard', label: 'Standard (70 ch)' },
    { value: 'wide', label: 'Wide (88 ch)' },
  ],
};
function RadioGroup<K extends ChoiceKey>({ choice }: { choice: Choice<K> }) {
  const id = useId();
  const current = useSettings((s) => s[choice.key]);
  const update = useSettings((s) => s.update);
  return (
    <fieldset className="field" aria-describedby={choice.hint ? `${id}-hint` : undefined}>
      <legend>{choice.legend}</legend>
      {choice.hint && (
        <p className="field__hint" id={`${id}-hint`}>
          {choice.hint}
        </p>
      )}
      <div className="choice-list">
        {choice.options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={current === option.value}
              onChange={() => {
                update({ [choice.key]: option.value });
              }}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function useVoices(): VoiceOption[] {
  const engine = getSpeechEngine();
  const [voices, setVoices] = useState(engine.voices);
  useEffect(
    () =>
      engine.onVoicesChanged(() => {
        setVoices(engine.voices());
      }),
    [engine],
  );
  return voices;
}

function DyslexiaSetting() {
  const dyslexia = useSettings((s) => s.dyslexia);
  const update = useSettings((s) => s.update);
  return (
    <fieldset className="field">
      <legend>Reading profile</legend>
      <div className="choice-list">
        <label>
          <input
            type="checkbox"
            checked={dyslexia}
            onChange={(e) => {
              update({ dyslexia: e.target.checked });
            }}
          />
          Dyslexia-friendly
        </label>
      </div>
      <p className="field__hint">Wider spacing, shorter lines and no ruled lines.</p>
    </fieldset>
  );
}

const LESSON_VIEWS: { value: LessonMode | ''; label: string }[] = [
  { value: '', label: 'Automatic, from my pathways' },
  { value: 'listen', label: 'Listen (screen reader and read aloud)' },
  { value: 'captions', label: 'Captions and transcripts' },
  { value: 'concept', label: 'ConceptFlow (one idea at a time)' },
  { value: 'steps', label: 'Step by step' },
];

/** Which sign language the experimental sign view uses; by default, the school's choice. */
function SignLanguageSetting() {
  const id = useId();
  const signLanguage = useSettings((s) => s.signLanguage);
  const update = useSettings((s) => s.update);
  return (
    <div className="field">
      <label htmlFor={`${id}-sign`}>Sign language for the experimental sign view</label>
      <select
        id={`${id}-sign`}
        value={signLanguage ?? ''}
        onChange={(e) => {
          const value = e.target.value;
          update({ signLanguage: value === 'isl' || value === 'asl' ? value : null });
        }}
      >
        <option value="">School default</option>
        <option value="isl">Indian Sign Language (ISL)</option>
        <option value="asl">American Sign Language (ASL)</option>
      </select>
    </div>
  );
}

function LessonViewSetting() {
  const id = useId();
  const lessonMode = useSettings((s) => s.lessonMode);
  const update = useSettings((s) => s.update);
  return (
    <div className="field">
      <label htmlFor={`${id}-view`}>Lesson view</label>
      <p className="field__hint" id={`${id}-hint`}>
        How chapters open. You can switch on the chapter page too.
      </p>
      <select
        id={`${id}-view`}
        aria-describedby={`${id}-hint`}
        value={lessonMode ?? ''}
        onChange={(e) => {
          const value = e.target.value;
          update({ lessonMode: value === '' ? null : (value as LessonMode) });
        }}
      >
        {LESSON_VIEWS.map((v) => (
          <option key={v.value} value={v.value}>
            {v.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TypeOutSetting() {
  const typeOutAnswers = useSettings((s) => s.typeOutAnswers);
  const update = useSettings((s) => s.update);
  return (
    <fieldset className="field">
      <legend>Tutor answers</legend>
      <div className="choice-list">
        <label>
          <input
            type="checkbox"
            checked={typeOutAnswers}
            onChange={(e) => {
              update({ typeOutAnswers: e.target.checked });
            }}
          />
          Type answers out at reading pace
        </label>
      </div>
      <p className="field__hint">
        Answers always appear at once if your device asks for reduced motion.
      </p>
    </fieldset>
  );
}

function ReadAloudSettings() {
  const id = useId();
  const engine = getSpeechEngine();
  const voices = useVoices();
  const { readAloud, speechRate, voiceURI, update } = useSettings();
  const [testError, setTestError] = useState<string | null>(null);

  return (
    <fieldset className="field">
      <legend>Read aloud</legend>
      {!engine.supported ? (
        <p className="field__error">This browser cannot read text aloud.</p>
      ) : (
        <>
          <div className="choice-list">
            <label>
              <input
                type="checkbox"
                checked={readAloud}
                onChange={(e) => {
                  update({ readAloud: e.target.checked });
                }}
              />
              Show read-aloud controls on lessons and tutor answers
            </label>
          </div>
          <div className="field">
            <label htmlFor={`${id}-rate`}>Speed</label>
            <select
              id={`${id}-rate`}
              value={speechRate}
              onChange={(e) => {
                update({ speechRate: Number(e.target.value) });
              }}
            >
              {SPEECH_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate === 1 ? 'Normal' : `${rate}×`}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-voice`}>Voice</label>
            <select
              id={`${id}-voice`}
              value={voiceURI ?? ''}
              onChange={(e) => {
                update({ voiceURI: e.target.value || null });
              }}
            >
              <option value="">Browser default</option>
              {voices.map((voice) => (
                <option key={voice.uri} value={voice.uri}>
                  {voice.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => {
                setTestError(null);
                engine.speak('This is how lessons will sound.', {
                  rate: speechRate,
                  voiceURI,
                  onEnd: () => undefined,
                  onError: setTestError,
                });
              }}
            >
              Test voice
            </button>
            {testError && <p className="field__error">{testError}</p>}
          </div>
        </>
      )}
    </fieldset>
  );
}

/** Site-wide settings. Changes apply immediately and persist on this device. */
export function SettingsPanel({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const id = useId();
  const reset = useSettings((s) => s.reset);
  const announce = useAnnouncer((s) => s.announce);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="settings-panel">
      <section aria-labelledby={`${id}-display`} className="form">
        <Heading id={`${id}-display`}>Display</Heading>
        <RadioGroup choice={theme} />
        <RadioGroup choice={textSize} />
        <RadioGroup choice={contrast} />
        <DyslexiaSetting />
        <RadioGroup choice={spacing} />
        <RadioGroup choice={readingWidth} />
        <RadioGroup choice={captionSize} />
      </section>
      <section aria-labelledby={`${id}-lessons`} className="form">
        <Heading id={`${id}-lessons`}>Lessons</Heading>
        <LessonViewSetting />
        <SignLanguageSetting />
        <TypeOutSetting />
        <ReadAloudSettings />
      </section>
      <div>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => {
            reset();
            announce('All settings reset to standard.');
          }}
        >
          Reset all settings
        </button>
      </div>
    </div>
  );
}
