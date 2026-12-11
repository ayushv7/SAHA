import { useId } from 'react';
import { Link } from 'react-router';
import type { DiagramSet } from '@saha/shared';

/** Links to DiagramVoice for each diagram in the chapter, keeping lesson usable on failure. */
export function DiagramsPanel({
  chapterId,
  set,
  error = null,
  onRetry,
}: {
  chapterId: number;
  set: DiagramSet;
  error?: string | null;
  onRetry?: () => void;
}) {
  const id = useId();
  if (!error && set.diagrams.length === 0) return null;
  return (
    <section className="section" id="diagrams" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Diagrams</h2>
      {error && (
        <div role="status">
          <p className="field__error">
            {set.diagrams.length > 0
              ? `Could not refresh diagrams from the server (${error}). Showing verified diagrams saved on this device.`
              : `Diagrams could not be loaded right now (${error}). The rest of the chapter is still available.`}
          </p>
          {onRetry && (
            <p>
              <button
                type="button"
                className="button button--secondary button--compact"
                onClick={onRetry}
              >
                Retry diagrams
              </button>
            </p>
          )}
        </div>
      )}
      {set.diagrams.length > 0 && (
        <>
          <p>Explore each diagram by keyboard and sound with DiagramVoice. Works offline.</p>
          <ul className="record-list">
            {set.diagrams.map((d) => (
              <li key={d.id}>
                <span>
                  {d.title}
                  <span className="record-list__meta"> · page {d.page}</span>
                </span>
                <Link
                  className="button button--secondary button--compact"
                  to={`/learn/${chapterId}/diagram/${d.id}`}
                >
                  Explore<span className="visually-hidden"> {d.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
