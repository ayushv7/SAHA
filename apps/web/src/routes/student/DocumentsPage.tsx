import { useEffect, useId, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import type { StudentDocumentOptions, UploadJobStatus } from '@saha/shared';
import { api, errorMessage } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { useAnnouncer } from '../../stores/announcer';
import { ChapterList } from '../../components/ChapterList';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.docx,.txt,.md';
const LANGUAGE_NAMES: Record<string, string> = { eng: 'English', hin: 'Hindi' };
const POLL_MS = 1000;

/** "My documents": a student's own files, read, translated and explained on the school server. */
export function DocumentsPage() {
  const id = useId();
  const options = useAsync((signal) => api.documentOptions(signal), 'document-options');
  const list = useAsync((signal) => api.documents(signal), 'documents');

  return (
    <>
      <PageHeader title="My documents" eyebrow="Self-Learning">
        <p className="lede">
          Upload your own notes, textbook pages or photos of a page. SAHA reads them, can read them
          aloud, and answers questions about them. Only this device can see them.
        </p>
      </PageHeader>
      {options.state.status === 'loading' && <Loading label="Loading upload options…" />}
      {options.state.status === 'error' && (
        <ErrorState
          title="Reconnect to the school server to upload documents."
          error={options.state.error}
          onRetry={options.reload}
        />
      )}
      {options.state.status === 'success' &&
        (options.state.data.enabled ? (
          <UploadForm options={options.state.data} onDone={list.refresh} />
        ) : (
          <Empty title="Uploads are turned off on this school server." />
        ))}

      <section aria-labelledby={`${id}-list`}>
        <h2 id={`${id}-list`}>Your documents</h2>
        {list.state.status === 'loading' && <Loading label="Loading your documents…" />}
        {list.state.status === 'error' && (
          <ErrorState
            title="Could not load your documents."
            error={list.state.error}
            onRetry={list.reload}
          />
        )}
        {list.state.status === 'success' &&
          (list.state.data.length === 0 ? (
            <Empty title="No documents yet.">
              <p>Documents you open are saved on this device for offline reading.</p>
            </Empty>
          ) : (
            <ChapterList
              chapters={list.state.data}
              renderAction={(doc) => (
                <span className="doc-actions">
                  <Link to={`/learn/${doc.id}`}>
                    Open<span className="visually-hidden"> {doc.title}</span>
                  </Link>
                  <DeleteButton id={doc.id} title={doc.title} onDeleted={list.refresh} />
                </span>
              )}
            />
          ))}
      </section>
    </>
  );
}

function DeleteButton({
  id,
  title,
  onDeleted,
}: {
  id: number;
  title: string;
  onDeleted: () => void;
}) {
  const announce = useAnnouncer((s) => s.announce);
  return (
    <button
      type="button"
      className="button button--secondary"
      onClick={() => {
        if (!window.confirm(`Delete ${title}? This cannot be undone.`)) return;
        api.deleteDocument(id).then(
          () => {
            announce(`${title} deleted.`);
            onDeleted();
          },
          (error: unknown) => {
            announce(`Could not delete ${title}: ${errorMessage(error)}`);
          },
        );
      }}
    >
      Delete<span className="visually-hidden"> {title}</span>
    </button>
  );
}

function UploadForm({ options, onDone }: { options: StudentDocumentOptions; onDone: () => void }) {
  const id = useId();
  const announce = useAnnouncer((s) => s.announce);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState('auto');
  const [cloud, setCloud] = useState(false);
  const [job, setJob] = useState<UploadJobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = job !== null && (job.status === 'queued' || job.status === 'processing');

  // Poll the job; announce each new stage once (not every page) so screen readers stay calm.
  useEffect(() => {
    if (!job || !busy) return;
    const timer = setTimeout(() => {
      api.documentJob(job.job_id).then(
        (next) => {
          if (next.stage !== job.stage || next.status !== job.status) announce(next.message);
          setJob(next);
          if (next.status === 'done') onDone();
        },
        (cause: unknown) => {
          setError(errorMessage(cause));
          setJob(null);
        },
      );
    }, POLL_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [job, busy, announce, onDone]);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setError(null);
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    if (file.size > options.max_upload_bytes) {
      setError(`The file is larger than ${Math.floor(options.max_upload_bytes / 1048576)} MB.`);
      return;
    }
    api.uploadDocument(file, language, options.cloud_translation === true && cloud).then(
      (started) => {
        announce(`Uploading ${file.name}.`);
        setJob(started);
      },
      (cause: unknown) => {
        setError(errorMessage(cause));
      },
    );
  };

  return (
    <form className="form" onSubmit={submit} aria-labelledby={`${id}-title`} noValidate>
      <h2 id={`${id}-title`}>Upload a document</h2>
      <div className="field">
        <label htmlFor={`${id}-file`}>File</label>
        <p className="field__hint" id={`${id}-file-hint`}>
          PDF, photo of a page (PNG or JPEG), Word (DOCX) or text. You can also drop a file onto the
          file button.
        </p>
        <input
          id={`${id}-file`}
          type="file"
          accept={ACCEPT}
          aria-describedby={`${id}-file-hint`}
          aria-invalid={error && !file ? true : undefined}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
          }}
        />
        {file && <p>Chosen: {file.name}</p>}
      </div>
      <div className="field">
        <label htmlFor={`${id}-lang`}>Document language</label>
        <p className="field__hint" id={`${id}-lang-hint`}>
          For scanned pages and photos.{' '}
          {options.translation
            ? 'Other languages are translated to English by the local AI; the original stays one click away.'
            : 'Translation to English is turned off on this server.'}
        </p>
        <select
          id={`${id}-lang`}
          aria-describedby={`${id}-lang-hint`}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
          }}
        >
          <option value="auto">Detect automatically</option>
          {options.ocr_languages.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_NAMES[code] ?? code}
            </option>
          ))}
        </select>
      </div>
      {options.cloud_translation && (
        <label className="choice">
          <input
            type="checkbox"
            checked={cloud}
            onChange={(e) => {
              setCloud(e.target.checked);
            }}
          />{' '}
          Translate with Groq (Cloud · online) instead of the local AI. Your document is sent to
          Groq over the internet.
        </label>
      )}
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Processing…' : 'Upload'}
      </button>
      {job && (
        <div className="status" aria-live="off">
          <p>{job.status === 'error' ? (job.error ?? job.message) : job.message}</p>
          {busy && job.total_pages > 0 && (
            <progress max={job.total_pages} value={job.current_page}>
              {job.current_page} of {job.total_pages}
            </progress>
          )}
          {job.status === 'done' && job.chapter_id != null && (
            <Link to={`/learn/${job.chapter_id}`}>Open the document</Link>
          )}
        </div>
      )}
    </form>
  );
}
