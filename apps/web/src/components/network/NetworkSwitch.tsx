import { useId } from 'react';
import { useConnectivity, useNetwork, type DemoNetwork } from '../../stores/network';
import { useAnnouncer } from '../../stores/announcer';

export const LEVEL_LABEL: Record<DemoNetwork, string> = {
  online: 'Online',
  lan: 'School LAN only',
  offline: 'Offline',
};

const OPTIONS: { value: DemoNetwork; hint: string }[] = [
  { value: 'online', hint: 'Internet and the school server.' },
  { value: 'lan', hint: 'School server only. Anything online would be unavailable.' },
  { value: 'offline', hint: 'No network. Saved chapters and quizzes still work.' },
];

/** Demo control that simulates network conditions inside SAHA. Real network loss also counts. */
export function NetworkSwitch() {
  const id = useId();
  const demo = useNetwork((s) => s.demo);
  const setDemo = useNetwork((s) => s.setDemo);
  const announce = useAnnouncer((s) => s.announce);
  const { level } = useConnectivity();
  const realWorse = level !== demo && demo !== 'offline';

  return (
    <details className="network">
      <summary>
        <span className={`network__dot network__dot--${level}`} aria-hidden="true" />
        <span className="visually-hidden">Network: </span>
        {LEVEL_LABEL[level]}
      </summary>
      <div className="network__panel">
        <fieldset>
          <legend>Demo network switch</legend>
          <p className="field__hint">
            Simulates the network inside SAHA for demonstrations. Real network loss is detected too.
          </p>
          {OPTIONS.map((option) => (
            <label key={option.value} className="network__option">
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={demo === option.value}
                onChange={() => {
                  setDemo(option.value);
                  announce(`Demo network switch: ${LEVEL_LABEL[option.value]}.`);
                }}
              />
              <strong>{LEVEL_LABEL[option.value]}</strong>
              <span className="network__hint">{option.hint}</span>
            </label>
          ))}
        </fieldset>
        {realWorse && (
          <p className="field__error">
            Actual connection: {LEVEL_LABEL[level]}. The school server is not reachable.
          </p>
        )}
      </div>
    </details>
  );
}
