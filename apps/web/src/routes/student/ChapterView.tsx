import { useEffect, useId } from 'react';
import { Link } from 'react-router';
import type { ChapterDetail } from '@saha/shared';
import { formatBytes, formatDateTime } from '../../lib/format';
import { loadChapterBundle, type LoadedBundle } from '../../lib/offline/chapters';
import { useAsync } from '../../lib/useAsync';
import { useIdParam } from '../../lib/params';
import { usePolling } from '../../lib/usePolling';
import { useSettings } from '../../stores/settings';
import { useCitation } from '../../stores/citation';
import { useConnectivity } from '../../stores/network';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Loading, Notice } from '../../components/Status';
import { CaptionsView } from '../../components/lesson/CaptionsView';
import { ListenView } from '../../components/lesson/ListenView';
import { ModeSwitch } from '../../components/lesson/ModeSwitch';
import { ProgressPanel } from '../../components/quiz/ProgressPanel';
import { DiagramsPanel } from '../../components/diagram/DiagramsPanel';
import { SourcePane } from '../../components/tutor/SourcePane';
import { TutorPanel } from '../../components/tutor/TutorPanel';
import { NotFound } from '../NotFound';

function Files({ chapter, offline }: { chapter: ChapterDetail; offline: boolean }) {
  const id = useId();
  return (
    <section className="section" aria-labelledby={`${id}-files`}>
      <h2 id={`${id}-files`}>Files</h2>
      {offline && <p className="field__hint">Files you have downloaded before open offline too.</p>}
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

function SavedState({ bundle }: { bundle: LoadedBundle }) {
  return bundle.from === 'device' ? (
    <p className="saved saved--device" role="status">
      Showing the copy saved on this device on {formatDateTime(bundle.savedAt)}.
    </p>
  ) : (
    <p className="saved">Saved on this device for offline use.</p>
  );
}

function Chapter({ bundle }: { bundle: LoadedBundle }) {
  const { chapter, tutor, quiz, diagrams } = bundle;
  const mode = useSettings((s) => s.lessonMode);
  const citation = useCitation((s) => s.open);
  const closeCitation = useCitation((s) => s.close);
  const live = chapter.transcripts.find((t) => t.session.status === 'live');
  const { server } = useConnectivity();

  // Leaving the chapter closes any open source view.
  useEffect(
    () => () => {
      closeCitation({ restoreFocus: false });
    },
    [chapter.id, closeCitation],
  );

  return (
    <>
      <PageHeader title={chapter.title} eyebrow={chapter.subject}>
        <SavedState bundle={bundle} />
      </PageHeader>
      {live && server && (
        <Notice title="Your class is live now.">
          <Link className="button" to={`/student/live/${live.session.id}`}>
            Join live captions
          </Link>
        </Notice>
      )}
      <ModeSwitch />
      <div className={citation ? 'columns columns--split' : 'columns'}>
        <div>
          {citation && <SourcePane chapter={chapter} citation={citation} />}
          {/* Hidden, not unmounted, so read-aloud position and searches survive the source view. */}
          <div hidden={citation !== null}>
            {mode === 'listen' ? (
              <ListenView chapter={chapter} />
            ) : (
              <CaptionsView chapter={chapter} />
            )}
          </div>
        </div>
        <aside aria-label="Tutor, progress, diagrams and files">
          <TutorPanel chapter={chapter} pack={tutor} />
          <ProgressPanel chapterId={chapter.id} quiz={quiz} />
          <DiagramsPanel chapterId={chapter.id} set={diagrams} />
          <Files chapter={chapter} offline={!server} />
        </aside>
      </div>
    </>
  );
}

export function ChapterView() {
  const chapterId = useIdParam('chapterId');
  const { server } = useConnectivity();
  const { state, reload, refresh } = useAsync(
    (signal) =>
      chapterId ? loadChapterBundle(chapterId, signal) : Promise.reject(new Error('Bad id')),
    `chapter-${String(chapterId)}`,
  );
  // New transcripts show up without a reload while the page is open and the server is up.
  usePolling(refresh, 5000, chapterId !== null && server);
  if (chapterId === null) return <NotFound />;
  if (state.status === 'loading') return <Loading label="Loading chapter…" />;
  if (state.status === 'error') {
    return <ErrorState title="Could not load this chapter." error={state.error} onRetry={reload} />;
  }
  return <Chapter bundle={state.data} />;
}
