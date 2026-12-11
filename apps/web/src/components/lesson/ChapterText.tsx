import { useId } from 'react';
import type { Chunk } from '@saha/shared';
import { Empty } from '../Status';
import { chapterSections, chunkAnchor } from './chapterSections';

interface ChapterTextProps {
  chunks: Chunk[];
  /** Chunk currently being read aloud. */
  readingId?: number | null;
}

export function ChapterText({ chunks, readingId = null }: ChapterTextProps) {
  const id = useId();
  const sections = chapterSections(chunks);
  return (
    <section className="section" aria-labelledby={`${id}-text`}>
      <h2 id={`${id}-text`}>Chapter text</h2>
      {sections.length === 0 ? (
        <Empty title="No text could be read from this chapter.">
          <p>The PDF may be a scanned image. Download the file instead.</p>
        </Empty>
      ) : (
        sections.map((section, i) => (
          <section key={section.label} aria-labelledby={`${id}-s${i}`}>
            <h3 id={`${id}-s${i}`}>{section.label}</h3>
            {section.chunks.map((chunk) => (
              <p
                key={chunk.id}
                id={chunkAnchor(chunk)}
                className="chunk"
                data-reading={chunk.id === readingId}
              >
                {chunk.text}
              </p>
            ))}
          </section>
        ))
      )}
    </section>
  );
}
