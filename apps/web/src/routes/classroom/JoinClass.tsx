import { useId, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { useConnectivity } from '../../stores/network';
import { RecordLesson } from '../../components/notes/RecordLesson';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading } from '../../components/Status';

/** Class codes are the session number, shown to students as four digits. */
export function parseClassCode(raw: string): number | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits || digits.length > 6) return null;
  const id = Number(digits);
  return id > 0 ? id : null;
}

export function JoinClass() {
  const id = useId();
  const navigate = useNavigate();
  const { server } = useConnectivity();
  const [error, setError] = useState<string | null>(null);
  const { state, reload, refresh } = useAsync(
    (signal) => (server ? api.sessions('live', signal) : Promise.resolve([])),
    `join-${String(server)}`,
  );
  usePolling(refresh, 5000, server);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get('code');
    const code = parseClassCode(typeof raw === 'string' ? raw : '');
    if (code === null) {
      setError('Enter the class code shown on your teacher’s screen, for example 0003.');
      return;
    }
    void navigate(`/classroom/${code}`);
  };

  return (
    <>
      <PageHeader title="Join your class" eyebrow="Classroom" transitionName="classroom">
        <p className="lede">
          Scan the QR code on your teacher’s screen with your camera, or type the class code.
        </p>
      </PageHeader>
      {!server ? (
        <p className="status">
          Live classes need the school server. Connect to the school Wi-Fi, or{' '}
          <Link to="/learn">study your saved chapters</Link> meanwhile.
        </p>
      ) : (
        <div className="columns">
          <form className="form" onSubmit={onSubmit} noValidate>
            <div className="field">
              <label htmlFor={`${id}-code`}>Class code</label>
              <input
                id={`${id}-code`}
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
              />
              {error && (
                <p className="field__error" id={`${id}-error`}>
                  {error}
                </p>
              )}
            </div>
            <div>
              <button className="button" type="submit">
                Join
              </button>
            </div>
          </form>
          <section aria-labelledby={`${id}-live`}>
            <h2 id={`${id}-live`}>Live now</h2>
            {state.status === 'loading' && <Loading label="Looking for live classes…" />}
            {state.status === 'error' && (
              <ErrorState
                title="Could not check for live classes."
                error={state.error}
                onRetry={reload}
              />
            )}
            {state.status === 'success' &&
              (state.data.length === 0 ? (
                <p>No class is live right now. This list updates by itself.</p>
              ) : (
                <ul className="record-list">
                  {state.data.map((s) => (
                    <li key={s.id}>
                      <span>
                        {s.subject}: <strong>{s.chapter_title}</strong>
                      </span>
                      <Link className="button button--compact" to={`/classroom/${s.id}`}>
                        Join<span className="visually-hidden"> {s.chapter_title}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ))}
          </section>
        </div>
      )}
      {server && <RecordLesson />}
    </>
  );
}
