import { useId } from 'react';
import { Link } from 'react-router';
import type { ChapterDetail } from '@saha/shared';
import { api } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { useIdParam } from '../../lib/params';
import { usePolling } from '../../lib/usePolling';
import { useSettings } from '../../stores/settings';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading, Notice } from '../../components/Status';
import { CaptionsView } from '../../components/lesson/CaptionsView';
import { ListenView } from '../../components/lesson/ListenView';
import { ModeSwitch } from '../../components/lesson/ModeSwitch';
import { TutorPanel } from '../../components/tutor/TutorPanel';
import { NotFound } from '../NotFound';

function Files({ chapter }: { chapter: ChapterDetail }) {
  const id = useId();
  return (
    <section className="section" aria-labelledby={`${id}-files`}>
      <h2 id={`${id}-files`}>Files</h2>
      <ul className="record-list">
        {chapter.files.map((file) => (
          <li key={file.id}>
            <a href={file.url} download={file.filename}>
              {file.filename}
            </a>
            <span className="record-list__meta">
              {file.kind === 'pdf' ? 'PDF' : 'Notes'}, {formatBytes(file.size_bytes)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Chapter({ chapter }: { chapter: ChapterDetail }) {
  const mode = useSettings((s) => s.lessonMode);
  const live = chapter.transcripts.find((t) => t.session.status === 'live');

  return (
    <>
      <PageHeader title={chapter.title} eyebrow={chapter.subject} />
      {live && (
        <Notice title="Your class is live now.">
          <Link className="button" to={`/student/live/${live.session.id}`}>
            Join live captions
          </Link>
        </Notice>
      )}
      <ModeSwitch />
      <div className="columns">
        <div>
          {mode === 'listen' ? (
            <ListenView chapter={chapter} />
          ) : (
            <CaptionsView chapter={chapter} />
          )}
        </div>
        <aside aria-label="Tutor and files">
          <TutorPanel chapter={chapter} />
          <Files chapter={chapter} />
        </aside>
      </div>
    </>
  );
}

export function ChapterView() {
  const chapterId = useIdParam('chapterId');
  const { state, reload, refresh } = useAsync(
    (signal) => (chapterId ? api.chapter(chapterId, signal) : Promise.reject(new Error('Bad id'))),
    `chapter-${String(chapterId)}`,
  );
  // New transcripts show up without a reload while the page is open.
  usePolling(refresh, 5000, chapterId !== null);
  if (chapterId === null) return <NotFound />;
  if (state.status === 'loading') return <Loading label="Loading chapter…" />;
  if (state.status === 'error') {
    return <ErrorState title="Could not load this chapter." error={state.error} onRetry={reload} />;
  }
  return <Chapter chapter={state.data} />;
}
