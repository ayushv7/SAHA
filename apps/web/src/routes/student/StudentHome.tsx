import { useId } from 'react';
import { Link } from 'react-router';
import type { ChapterSummary, SessionSummary } from '@saha/shared';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { ChapterList } from '../../components/ChapterList';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';

interface Data {
  chapters: ChapterSummary[];
  live: SessionSummary[];
}

export function StudentHome() {
  const id = useId();
  const { state, reload, refresh } = useAsync<Data>(async (signal) => {
    const [chapters, live] = await Promise.all([
      api.chapters(signal),
      api.sessions('live', signal),
    ]);
    return { chapters, live };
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
            {state.data.live.length === 0 ? (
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
            <h2 id={`${id}-chapters`}>Chapters</h2>
            {state.data.chapters.length === 0 ? (
              <Empty title="No chapters yet.">
                <p>Your teacher has not uploaded any chapters.</p>
              </Empty>
            ) : (
              <ChapterList
                label="Chapters"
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
