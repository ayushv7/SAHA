import { useId } from 'react';
import { useSettings, type DisplaySettings } from '../stores/settings';
import { useAnnouncer } from '../stores/announcer';

interface Choice<K extends keyof DisplaySettings> {
  key: K;
  legend: string;
  options: { value: DisplaySettings[K]; label: string }[];
}

const textSize: Choice<'textSize'> = {
  key: 'textSize',
  legend: 'Text size',
  options: [
    { value: 'standard', label: 'Standard' },
    { value: 'large', label: 'Large' },
    { value: 'x-large', label: 'Extra large' },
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

function RadioGroup<K extends keyof DisplaySettings>({ choice }: { choice: Choice<K> }) {
  const name = useId();
  const current = useSettings((s) => s[choice.key]);
  const update = useSettings((s) => s.update);
  return (
    <fieldset className="field">
      <legend>{choice.legend}</legend>
      <div className="choice-list">
        {choice.options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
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

/** Site-wide display settings. Changes apply immediately and persist on this device. */
export function SettingsPanel() {
  const reset = useSettings((s) => s.reset);
  const announce = useAnnouncer((s) => s.announce);
  return (
    <section className="settings-panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Display</h2>
      <div className="form">
        <RadioGroup choice={textSize} />
        <RadioGroup choice={contrast} />
        <RadioGroup choice={spacing} />
        <div>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              reset();
              announce('Display settings reset to standard.');
            }}
          >
            Reset to standard
          </button>
        </div>
      </div>
    </section>
  );
}
