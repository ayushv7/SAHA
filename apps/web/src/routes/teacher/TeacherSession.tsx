import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { SessionSummary } from '@saha/shared';
import { api } from '../../lib/api';
import { joinUrl } from '../../lib/captions';
import { useAsync } from '../../lib/useAsync';
import { useCaptions } from '../../lib/useCaptions';
import { useIdParam } from '../../lib/params';
import { useShell } from '../../app/shell-context';
import { CaptionDisplay } from '../../components/CaptionDisplay';
import { DeviceList } from '../../components/classroom/DeviceList';
import { QrCode } from '../../components/classroom/QrCode';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading, Notice } from '../../components/Status';
import { useAnnouncer } from '../../stores/announcer';
import { NotFound } from '../NotFound';

/** Four-digit class code students can type at /classroom instead of scanning. */
export function classCode(sessionId: number): string {
  return String(sessionId).padStart(4, '0');
}

function JoinPanel({ url, lanHost, code }: { url: string; lanHost: string | null; code: string }) {
  return (
    <section className="join" aria-labelledby="join-title">
      <h2 id="join-title">Join on your phone</h2>
      <QrCode text={url} label={`QR code that opens ${url}`} />
      <p className="join__code">
        Class code <strong>{code}</strong>
      </p>
      <p className="join__url">
        <code>{url}</code>
      </p>
      <p className="field__hint">
        Scan with the phone camera while connected to the school Wi-Fi, or open SAHA and enter the
        class code under Classroom. No app or account needed.
      </p>
      {lanHost === '127.0.0.1' && (
        <p className="field__error">
          The server did not find a network address, so this link only works on this computer.
        </p>
      )}
    </section>
  );
}

function Classroom({ session }: { session: SessionSummary }) {
  const { health } = useShell();
  const captions = useCaptions(session.id, 'teacher');
  const announce = useAnnouncer((s) => s.announce);
  const stage = useRef<HTMLDivElement>(null);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<unknown>(null);
  const ended = captions.connection === 'ended';
  const lanHost = health.status === 'success' ? health.data.lan_host : null;
  const url = joinUrl(session.id, lanHost ?? window.location.hostname, window.location);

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
      <PageHeader title={session.chapter_title} eyebrow={`Classroom · ${session.subject}`} />
      <div className="classroom" ref={stage}>
        <div className="classroom__main">
          <CaptionDisplay captions={captions} announce={false} historySize={4} />
          {ended ? (
            <Notice title="Session ended." focusOnMount>
              <p>{captions.lines.length} lines were saved to the chapter.</p>
              <p>
                <Link to={`/learn/${session.chapter_id}`}>Open the chapter</Link>
              </p>
            </Notice>
          ) : (
            <div className="button-row">
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  void stage.current?.requestFullscreen();
                }}
              >
                Present full screen
              </button>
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
            </div>
          )}
          {endError !== null && (
            <ErrorState title="The session is still running." error={endError} />
          )}
        </div>
        {!ended && (
          <aside className="classroom__side" aria-label="Joining">
            <JoinPanel url={url} lanHost={lanHost} code={classCode(session.id)} />
            <DeviceList devices={captions.devices} />
          </aside>
        )}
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
  return <Classroom session={state.data} />;
}
