import { Link } from 'react-router';
import type { Support } from '../../lib/alo';
import { useProfile } from '../../stores/settings';

/** Shows which supports are on here and why, with a switch to override each one. */
export function WhyThisIsOn({ supports, open = false }: { supports: Support[]; open?: boolean }) {
  const overrides = useProfile((s) => s.overrides);
  const update = useProfile((s) => s.update);
  const onCount = supports.filter((s) => s.on).length;
  const ordered = [...supports].sort((a, b) => Number(b.on) - Number(a.on));

  const setOverride = (support: Support, value: boolean | undefined) => {
    const others = Object.fromEntries(
      Object.entries(overrides).filter(([key]) => key !== support.id),
    ) as typeof overrides;
    update({ overrides: value === undefined ? others : { ...others, [support.id]: value } });
  };

  return (
    <details className="why" open={open}>
      <summary>
        Why this is on <span className="why__count">({onCount} on)</span>
      </summary>
      <p className="field__hint">
        SAHA chooses these from your <Link to="/profile">pathways</Link>, quiz results, network and
        device. Your own choice always wins.
      </p>
      <ul className="why__list" aria-label="Supports on this screen">
        {ordered.map((s) => (
          <li key={s.id} className={s.on ? 'why__item why__item--on' : 'why__item'}>
            <div>
              <strong>{s.label}</strong>
              <span className="why__state">{s.on ? ' · On' : ' · Off'}</span>
              {s.reasons.length > 0 ? (
                <ul className="why__reasons">
                  {s.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="why__reasons">Not needed by your pathways.</p>
              )}
            </div>
            <div className="why__actions">
              <button
                type="button"
                className="chip chip--mode"
                aria-pressed={s.on}
                aria-label={`${s.label}: ${s.on ? 'on' : 'off'}`}
                onClick={() => {
                  setOverride(s, !s.on);
                }}
              >
                {s.on ? 'On' : 'Off'}
              </button>
              {s.overridden && (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setOverride(s, undefined);
                  }}
                >
                  Automatic<span className="visually-hidden"> for {s.label}</span>
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
