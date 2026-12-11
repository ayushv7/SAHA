import { useId } from 'react';
import { Link } from 'react-router';
import type { ChapterDetail, Chunk, Transcript } from '@saha/shared';
import { api } from '../../lib/api';
import { formatBytes, formatDateTime, formatOffset } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { useIdParam } from '../../lib/params';
import { usePolling } from '../../lib/usePolling';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading, Notice } from '../../components/Status';
import { NotFound } from '../NotFound';

function chunkLabel(chunk: Chunk): string {
  if (chunk.source === 'notes') return 'Teacher notes';
  return chunk.page === null ? 'Chapter' : `Page ${chunk.page}`;
}

function TranscriptBlock({ transcript }: { transcript: Transcript }) {
  const { session, lines } = transcript;
  return (
    <section aria-label={`Class on ${formatDateTime(session.started_at)}`}>
      <h3>
        Class on {formatDateTime(session.started_at)}{' '}
        {session.status === 'live' && <span className="badge badge--live">Live</span>}
      </h3>
      {session.status === 'live' && (
        <p>
          This class is happening now. <Link to={`/student/live/${session.id}`}>Join captions</Link>
        </p>
      )}
      {lines.length === 0 ? (
        <p>No lines yet.</p>
      ) : (
        <ol className="transcript">
          {lines.map((line) => (
            <li key={line.seq}>
              <time dateTime={`PT${Math.floor(line.offset_ms / 1000)}S`}>
                {formatOffset(line.offset_ms)}
              </time>
              <span>{line.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Chapter({ chapter }: { chapter: ChapterDetail }) {
  const id = useId();
  const reading = chapter.chunks.filter((c) => c.source !== 'transcript');
  const live = chapter.transcripts.find((t) => t.session.status === 'live');
  const transcripts = [...chapter.transcripts].reverse();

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
      <div className="columns">
        <div>
          <section className="section" aria-labelledby={`${id}-text`}>
            <h2 id={`${id}-text`}>Chapter text</h2>
            {reading.length === 0 ? (
              <Empty title="No text could be read from this chapter.">
                <p>The PDF may be a scanned image. Download the file below instead.</p>
              </Empty>
            ) : (
              reading.map((chunk) => (
                <div className="chunk" key={chunk.id}>
                  <p className="chunk__source">{chunkLabel(chunk)}</p>
                  <p>{chunk.text}</p>
                </div>
              ))
            )}
          </section>
        </div>
        <aside>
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
          <section className="section" aria-labelledby={`${id}-transcripts`}>
            <h2 id={`${id}-transcripts`}>Class transcripts</h2>
            {transcripts.length === 0 ? (
              <p>Transcripts appear here after your teacher runs a class session.</p>
            ) : (
              transcripts.map((t) => <TranscriptBlock key={t.session.id} transcript={t} />)
            )}
          </section>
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
