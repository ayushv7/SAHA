import type { CaptionState, ConnectionStatus } from '../lib/captions';

const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Connection lost. Reconnecting…',
  ended: 'Session ended',
};

interface CaptionDisplayProps {
  captions: CaptionState;
  /** Send each finished line to screen readers through a polite live region. */
  announce: boolean;
  historySize?: number;
}

export function CaptionDisplay({ captions, announce, historySize = 3 }: CaptionDisplayProps) {
  const { connection, lines, partial } = captions;
  const latest = lines.at(-1);
  const history = lines.slice(partial ? -historySize : -historySize - 1, partial ? undefined : -1);
  const current = partial || latest?.text || '';

  return (
    <section aria-label="Live captions">
      <p>
        <span className={connection === 'live' ? 'badge badge--live' : 'badge badge--muted'}>
          {CONNECTION_LABEL[connection]}
        </span>
      </p>
      <div className="captions">
        <ol className="captions__history" aria-hidden="true">
          {history.map((line) => (
            <li key={line.seq}>{line.text}</li>
          ))}
        </ol>
        {/* Visual only: partial words would flood a screen reader, so finished lines are announced below. */}
        <p
          className={`captions__current${partial ? ' captions__current--partial' : ''}`}
          aria-hidden="true"
        >
          {current || (connection === 'ended' ? 'No more captions.' : 'Waiting for the teacher…')}
        </p>
      </div>
      {announce && (
        <div className="visually-hidden" aria-live="polite" aria-atomic="true">
          {latest?.text}
        </div>
      )}
    </section>
  );
}
