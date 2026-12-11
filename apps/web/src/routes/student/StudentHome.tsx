import { useId } from 'react';
import { Link } from 'react-router';
import type { ChapterSummary, SessionSummary } from '@saha/shared';
import { api } from '../../lib/api';
import { listChapters } from '../../lib/offline/chapters';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { ChapterList } from '../../components/ChapterList';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';

interface Data {
  chapters: ChapterSummary[];
  live: SessionSummary[];
  offline: boolean;
}

export function StudentHome() {
  const id = useId();
  const { state, reload, refresh } = useAsync<Data>(async (signal) => {
    const list = await listChapters(signal);
    // Live classes need the school server; offline there are none to join.
    const live = list.from === 'network' ? await api.sessions('live', signal) : [];
    return { chapters: list.chapters, live, offline: list.from === 'device' };
  }, 'student-home');
  usePolling(refresh, 5000);

  return (
    <>
      <PageHeader title="Your lessons" eyebrow="Student" />
      {state.status === 'loading' && <Loading label="Loading lessons…" />}
      {state.status === 'error' && (
        <ErrorState title="Could not load lessons." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' && (
        <>
          <section className="section" aria-labelledby={`${id}-live`}>
            <h2 id={`${id}-live`}>Live classes</h2>
            {state.data.offline ? (
              <p>Live classes need the school server. They will show here when it is reachable.</p>
            ) : state.data.live.length === 0 ? (
              <p>No class is live right now. This list updates by itself.</p>
            ) : (
              <ul className="record-list">
                {state.data.live.map((s) => (
                  <li key={s.id}>
                    <span>
                      <span className="badge badge--live">Live</span> {s.subject}:{' '}
                      <strong>{s.chapter_title}</strong>
                    </span>
                    <Link className="button" to={`/student/live/${s.id}`}>
                      Join captions<span className="visually-hidden"> for {s.chapter_title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby={`${id}-chapters`}>
            <h2 id={`${id}-chapters`}>
              {state.data.offline ? 'Chapters saved on this device' : 'Chapters'}
            </h2>
            {state.data.chapters.length === 0 ? (
              <Empty
                title={
                  state.data.offline ? 'No chapters saved on this device.' : 'No chapters yet.'
                }
              >
                <p>
                  {state.data.offline
                    ? 'Chapters you open while connected are saved here for offline use.'
                    : 'Your teacher has not uploaded any chapters.'}
                </p>
              </Empty>
            ) : (
              <ChapterList
                chapters={state.data.chapters}
                renderAction={(chapter) => (
                  <Link to={`/student/chapter/${chapter.id}`}>
                    Open<span className="visually-hidden"> {chapter.title}</span>
                  </Link>
                )}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}
