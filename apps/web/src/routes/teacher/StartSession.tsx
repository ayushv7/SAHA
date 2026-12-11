import { useId, useState, type SubmitEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { ChapterSummary, SessionSummary } from '@saha/shared';
import { api } from '../../lib/api';
import { LoadingButton } from '../../components/motion/LoadingButton';
import { useAsync } from '../../lib/useAsync';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';

interface Data {
  chapters: ChapterSummary[];
  live: SessionSummary[];
}

export function StartSession() {
  const id = useId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<unknown>(null);
  const { state, reload } = useAsync<Data>(async (signal) => {
    const [chapters, live] = await Promise.all([
      api.chapters(signal),
      api.sessions('live', signal),
    ]);
    return { chapters, live };
  }, 'start-session');

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (starting) return;
    const chapterId = Number(new FormData(event.currentTarget).get('chapter'));
    setStarting(true);
    setStartError(null);
    try {
      const session = await api.startSession(chapterId);
      await navigate(`/teacher/session/${session.id}`);
    } catch (error) {
      setStartError(error);
      setStarting(false);
    }
  };

  return (
    <>
      <PageHeader title="Start a class session" eyebrow="Teacher">
        <p className="lede">
          Captions go to every device that opens the join link. When you end the session, the
          transcript is saved to the chapter.
        </p>
      </PageHeader>
      {state.status === 'loading' && <Loading label="Loading chapters…" />}
      {state.status === 'error' && (
        <ErrorState title="Could not load chapters." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' && state.data.chapters.length === 0 && (
        <Empty title="Upload a chapter first.">
          <p>
            <Link to="/teacher/upload">Upload a chapter</Link>, then come back to start a session.
          </p>
        </Empty>
      )}
      {state.status === 'success' && state.data.chapters.length > 0 && (
        <div className="columns">
          <form className="form" onSubmit={(e) => void onSubmit(e)}>
            <div className="field">
              <label htmlFor={`${id}-chapter`}>Chapter</label>
              <select
                id={`${id}-chapter`}
                name="chapter"
                defaultValue={params.get('chapter') ?? String(state.data.chapters[0]?.id)}
              >
                {state.data.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subject}: {c.title}
                  </option>
                ))}
              </select>
            </div>
            {startError !== null && (
              <ErrorState title="The session did not start." error={startError} />
            )}
            <div>
              <LoadingButton
                type="submit"
                state={starting ? 'loading' : 'idle'}
                loadingLabel="Starting…"
                doneLabel="Started"
              >
                Start session
              </LoadingButton>
            </div>
          </form>
          <section aria-labelledby={`${id}-live`}>
            <h2 id={`${id}-live`}>Live now</h2>
            {state.data.live.length === 0 ? (
              <p>No sessions are running.</p>
            ) : (
              <ul className="record-list">
                {state.data.live.map((s) => (
                  <li key={s.id}>
                    <span>
                      {s.subject}: {s.chapter_title}
                    </span>
                    <Link to={`/teacher/session/${s.id}`}>
                      Open<span className="visually-hidden"> session for {s.chapter_title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
