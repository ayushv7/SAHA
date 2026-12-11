import { useState } from 'react';
import { Link } from 'react-router';
import type { HealthResponse, SessionSummary } from '@saha/shared';
import { api } from '../../lib/api';
import { useAsync, type AsyncState } from '../../lib/useAsync';
import { joinUrl } from '../../lib/captions';
import { useCaptions } from '../../lib/useCaptions';
import { useIdParam } from '../../lib/params';
import { useShell } from '../../app/shell-context';
import { CaptionDisplay } from '../../components/CaptionDisplay';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading, Notice } from '../../components/Status';
import { useAnnouncer } from '../../stores/announcer';
import { NotFound } from '../NotFound';

function JoinLink({
  sessionId,
  health,
}: {
  sessionId: number;
  health: AsyncState<HealthResponse>;
}) {
  if (health.status !== 'success') {
    return <p>Students can join from the Student page on this server.</p>;
  }
  const url = joinUrl(sessionId, health.data.lan_host, window.location);
  return (
    <>
      <p>Students open this address on any device connected to the school network:</p>
      <p>
        <code>{url}</code>
      </p>
      {health.data.lan_host === '127.0.0.1' && (
        <p className="field__hint">
          The server did not find a network address, so this link only works on this computer.
        </p>
      )}
    </>
  );
}

function Session({ session }: { session: SessionSummary }) {
  const { health } = useShell();
  const captions = useCaptions(session.id);
  const announce = useAnnouncer((s) => s.announce);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<unknown>(null);
  const ended = captions.connection === 'ended';

  const end = async () => {
    setEnding(true);
    setEndError(null);
    try {
      await api.endSession(session.id);
      announce('Session ended. The transcript is saved to the chapter.');
    } catch (error) {
      setEndError(error);
    } finally {
      setEnding(false);
    }
  };

  return (
    <>
      <PageHeader title={session.chapter_title} eyebrow={`Class session · ${session.subject}`} />
      <div className="columns">
        <div>
          <CaptionDisplay captions={captions} announce={false} historySize={6} />
        </div>
        <aside>
          {ended ? (
            <Notice title="Session ended." focusOnMount>
              <p>{captions.lines.length} lines were saved to the chapter.</p>
              <p>
                <Link to={`/student/chapter/${session.chapter_id}`}>Open the chapter</Link>
              </p>
            </Notice>
          ) : (
            <>
              <h2>Join link</h2>
              <JoinLink sessionId={session.id} health={health} />
              {endError !== null && (
                <ErrorState title="The session is still running." error={endError} />
              )}
              <button
                type="button"
                className="button button--warning"
                aria-disabled={ending}
                onClick={() => {
                  if (!ending) void end();
                }}
              >
                {ending ? 'Ending…' : 'End session'}
              </button>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

export function TeacherSession() {
  const sessionId = useIdParam('sessionId');
  const { state, reload } = useAsync(
    (signal) => (sessionId ? api.session(sessionId, signal) : Promise.reject(new Error('Bad id'))),
    `session-${String(sessionId)}`,
  );
  if (sessionId === null) return <NotFound />;
  if (state.status === 'loading') return <Loading label="Loading session…" />;
  if (state.status === 'error') {
    return <ErrorState title="Could not load this session." error={state.error} onRetry={reload} />;
  }
  return <Session session={state.data} />;
}
