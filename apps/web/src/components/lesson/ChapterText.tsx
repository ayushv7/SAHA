import { Fragment, useId } from 'react';
import type { Chunk, Citation } from '@saha/shared';
import { Empty } from '../Status';
import { chapterSections, chunkAnchor } from './chapterSections';

export const CITED_SPAN_ID = 'cited-span';
const CLOUD_LABEL = 'Cloud · online (Grok)';

interface ChapterTextProps {
  chunks: Chunk[];
  /** Chunk currently being read aloud. */
  readingId?: number | null;
  /** Exact span to highlight (the source view). Its passages get a `source-` id prefix. */
  cited?: Citation | null;
}

function ChunkBody({ chunk, cited }: { chunk: Chunk; cited: Citation | null }) {
  if (!cited || cited.chunkId !== chunk.id) return <>{chunk.text}</>;
  return (
    <>
      {chunk.text.slice(0, cited.start)}
      <mark id={CITED_SPAN_ID} className="cited-span" tabIndex={-1}>
        {chunk.text.slice(cited.start, cited.end)}
      </mark>
      {chunk.text.slice(cited.end)}
    </>
  );
}

/** BCP 47 tags for the languages the server can translate from, so screen readers switch voice. */
const LANG_TAGS: Record<string, string> = {
  Hindi: 'hi',
  Bengali: 'bn',
  Punjabi: 'pa',
  Gujarati: 'gu',
  Odia: 'or',
  Tamil: 'ta',
  Telugu: 'te',
  Kannada: 'kn',
  Malayalam: 'ml',
  Urdu: 'ur',
};

/** The source text beside a machine translation, one click away. */
function Original({ chunk }: { chunk: Chunk }) {
  if (!chunk.original) return null;
  const language = chunk.original_lang ?? 'the original language';
  return (
    <details className="chunk-original">
      <summary>Show original ({language})</summary>
      <p lang={chunk.original_lang ? LANG_TAGS[chunk.original_lang] : undefined}>
        {chunk.original}
      </p>
      <p className="field__hint">
        {chunk.translated_by === CLOUD_LABEL
          ? `Machine-translated by ${CLOUD_LABEL} — check important facts against the original.`
          : 'Machine-translated by local AI — check important facts against the original.'}
        {chunk.needs_review && ' A number, unit or formula may have changed in translation.'}
      </p>
    </details>
  );
}

export function ChapterText({ chunks, readingId = null, cited = null }: ChapterTextProps) {
  const id = useId();
  const sections = chapterSections(chunks);
  const anchor = (chunk: Chunk) => (cited ? `source-${chunkAnchor(chunk)}` : chunkAnchor(chunk));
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
            {section.chunks.map((chunk) => {
              const paragraph = (
                <p
                  id={anchor(chunk)}
                  className="chunk"
                  data-reading={chunk.id === readingId}
                  data-cited={cited?.chunkId === chunk.id}
                >
                  <ChunkBody chunk={chunk} cited={cited} />
                </p>
              );
              if (cited?.chunkId !== chunk.id)
                return (
                  <Fragment key={chunk.id}>
                    {paragraph}
                    <Original chunk={chunk} />
                  </Fragment>
                );
              // A margin note beside the cited passage, like a note in a textbook margin.
              return (
                <div className="chunk-row" key={chunk.id}>
                  {paragraph}
                  <Original chunk={chunk} />
                  <p className="margin-note">
                    <strong>Source</strong>
                    The highlighted sentence is what the answer restates.
                  </p>
                </div>
              );
            })}
          </section>
        ))
      )}
    </section>
  );
}
