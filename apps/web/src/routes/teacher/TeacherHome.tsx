import { useId } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { ChapterList } from '../../components/ChapterList';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';

export function TeacherHome() {
  const id = useId();
  const { state, reload } = useAsync((signal) => api.chapters(signal), 'chapters');

  return (
    <>
      <PageHeader title="Your chapters" eyebrow="Teacher">
        <p className="lede">Upload a chapter, then start a class session from it.</p>
        <div className="button-row">
          <Link className="button" to="/teacher/upload">
            Upload a chapter
          </Link>
          <Link className="button button--secondary" to="/teacher/session">
            Start a session
          </Link>
        </div>
      </PageHeader>
      {state.status === 'loading' && <Loading label="Loading chapters…" />}
      {state.status === 'error' && (
        <ErrorState title="Could not load chapters." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' &&
        (state.data.length === 0 ? (
          <Empty title="No chapters yet.">
            <p>
              <Link to="/teacher/upload">Upload your first chapter</Link> to get started.
            </p>
          </Empty>
        ) : (
          <section aria-labelledby={`${id}-chapters`}>
            <h2 id={`${id}-chapters`}>Chapters</h2>
            <ChapterList
              chapters={state.data}
              renderAction={(chapter) => (
                <div className="button-row">
                  <Link to={`/student/chapter/${chapter.id}`}>
                    View<span className="visually-hidden"> {chapter.title}</span>
                  </Link>
                  <Link
                    className="button button--secondary"
                    to={`/teacher/session?chapter=${chapter.id}`}
                  >
                    Start session<span className="visually-hidden"> for {chapter.title}</span>
                  </Link>
                </div>
              )}
            />
          </section>
        ))}
    </>
  );
}
