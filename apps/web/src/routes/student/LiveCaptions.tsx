import { useId, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useCaptions } from '../../lib/useCaptions';
import { useIdParam } from '../../lib/params';
import type { SessionSummary } from '@saha/shared';
import { CaptionDisplay } from '../../components/CaptionDisplay';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading, Notice } from '../../components/Status';
import { NotFound } from '../NotFound';

function Live({ session }: { session: SessionSummary }) {
  const id = useId();
  const captions = useCaptions(session.id);
  const [announce, setAnnounce] = useState(true);

  return (
    <>
      <PageHeader title={session.chapter_title} eyebrow={`Live class · ${session.subject}`} />
      <CaptionDisplay captions={captions} announce={announce} />
      <div className="choice-list">
        <label htmlFor={`${id}-announce`}>
          <input
            id={`${id}-announce`}
            type="checkbox"
            checked={announce}
            onChange={(e) => {
              setAnnounce(e.target.checked);
            }}
          />
          Read each new line to my screen reader
        </label>
      </div>
      {captions.connection === 'ended' && (
        <Notice title="The class has ended.">
          <p>
            The full transcript is in the chapter.{' '}
            <Link to={`/student/chapter/${session.chapter_id}`}>Open {session.chapter_title}</Link>
          </p>
        </Notice>
      )}
    </>
  );
}

export function LiveCaptions() {
  const sessionId = useIdParam('sessionId');
  const { state, reload } = useAsync(
    (signal) => (sessionId ? api.session(sessionId, signal) : Promise.reject(new Error('Bad id'))),
    `session-${String(sessionId)}`,
  );
  if (sessionId === null) return <NotFound />;
  if (state.status === 'loading') return <Loading label="Joining the class…" />;
  if (state.status === 'error') {
    return <ErrorState title="Could not join this class." error={state.error} onRetry={reload} />;
  }
  return <Live session={state.data} />;
}
