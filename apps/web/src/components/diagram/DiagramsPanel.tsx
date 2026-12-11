import { useId } from 'react';
import { Link } from 'react-router';
import type { DiagramSet } from '@saha/shared';

/** Links to DiagramVoice for each diagram in the chapter. */
export function DiagramsPanel({ chapterId, set }: { chapterId: number; set: DiagramSet }) {
  const id = useId();
  if (set.diagrams.length === 0) return null;
  return (
    <section className="section" id="diagrams" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Diagrams</h2>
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
    </section>
  );
}
