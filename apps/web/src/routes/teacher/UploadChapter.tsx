import { useId, useState, type SubmitEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ChapterDetail } from '@saha/shared';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { validateUpload, type FieldErrors } from '../../lib/uploadValidation';
import { PageHeader } from '../../components/PageHeader';
import { ErrorState, Notice } from '../../components/Status';
import { useAnnouncer } from '../../stores/announcer';
import { LoadingButton } from '../../components/motion/LoadingButton';
import { useShake } from '../../components/motion/useShake';

type Submission =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'error'; error: unknown }
  | { status: 'done'; chapter: ChapterDetail };

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error: string | undefined;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children(describedBy || undefined)}
      {error && (
        <p className="field__error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function UploadChapter() {
  const id = useId();
  const announce = useAnnouncer((s) => s.announce);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' });
  const [submitScope, shakeSubmit] = useShake<HTMLButtonElement>();
  const chapters = useAsync((signal) => api.chapters(signal), 'chapters');
  const subjects =
    chapters.state.status === 'success'
      ? [...new Set(chapters.state.data.map((c) => c.subject))]
      : [];

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submission.status === 'submitting') return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const found = validateUpload(form);
    setErrors(found);
    const firstInvalid = Object.keys(found)[0];
    if (firstInvalid) {
      shakeSubmit();
      document.getElementById(`${id}-${firstInvalid}`)?.focus();
      return;
    }
    const notes = form.get('notes');
    if (notes instanceof File && notes.size === 0) form.delete('notes');
    setSubmission({ status: 'submitting' });
    try {
      const chapter = await api.uploadChapter(form);
      setSubmission({ status: 'done', chapter });
      announce(`Uploaded ${chapter.title}.`);
      formElement.reset();
    } catch (error) {
      setSubmission({ status: 'error', error });
    }
  };

  const invalid = (field: keyof FieldErrors) => (errors[field] ? true : undefined);

  return (
    <>
      <PageHeader title="Upload a chapter" eyebrow="Teacher">
        <p className="lede">
          SAHA reads the text out of the PDF so students can read it in their own settings and ask
          questions about it later.
        </p>
      </PageHeader>

      {submission.status === 'done' && (
        <Notice title={`“${submission.chapter.title}” is ready.`}>
          <p>
            {submission.chapter.chunks.length} text sections and {submission.chapter.files.length}{' '}
            files were saved.
          </p>
          <div className="button-row">
            <Link className="button" to={`/teacher/session?chapter=${submission.chapter.id}`}>
              Start a session
            </Link>
            <Link to={`/learn/${submission.chapter.id}`}>View as a student</Link>
          </div>
        </Notice>
      )}
      {submission.status === 'error' && (
        <ErrorState title="The chapter was not uploaded." error={submission.error} />
      )}

      <form className="form section" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field id={`${id}-subject`} label="Subject" error={errors.subject}>
          {(describedBy) => (
            <>
              <input
                id={`${id}-subject`}
                name="subject"
                type="text"
                list={`${id}-subjects`}
                autoComplete="off"
                aria-invalid={invalid('subject')}
                aria-describedby={describedBy}
              />
              <datalist id={`${id}-subjects`}>
                {subjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field id={`${id}-title`} label="Chapter title" error={errors.title}>
          {(describedBy) => (
            <input
              id={`${id}-title`}
              name="title"
              type="text"
              autoComplete="off"
              aria-invalid={invalid('title')}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id={`${id}-pdf`}
          label="Chapter PDF"
          hint="A text-based PDF, up to 20 MB."
          error={errors.pdf}
        >
          {(describedBy) => (
            <input
              id={`${id}-pdf`}
              name="pdf"
              type="file"
              accept="application/pdf,.pdf"
              aria-invalid={invalid('pdf')}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id={`${id}-notes`}
          label="Teacher notes (optional)"
          hint="A .txt or .md file."
          error={errors.notes}
        >
          {(describedBy) => (
            <input
              id={`${id}-notes`}
              name="notes"
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              aria-invalid={invalid('notes')}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <div>
          <LoadingButton
            ref={submitScope}
            type="submit"
            state={
              submission.status === 'submitting'
                ? 'loading'
                : submission.status === 'done'
                  ? 'done'
                  : 'idle'
            }
            loadingLabel="Uploading and reading the PDF…"
            doneLabel="Uploaded. Upload another chapter"
          >
            Upload chapter
          </LoadingButton>
        </div>
      </form>
    </>
  );
}
