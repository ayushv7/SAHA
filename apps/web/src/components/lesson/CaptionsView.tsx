import { useId, useState } from 'react';
import type { ChapterDetail } from '@saha/shared';
import { matches } from '../../lib/textSearch';
import { ChapterText } from './ChapterText';
import { TranscriptList } from './TranscriptList';

/** For Deaf and hard-of-hearing students: what was said in class first, large and searchable. */
export function CaptionsView({ chapter }: { chapter: ChapterDetail }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const lineCount = chapter.transcripts.reduce((n, t) => n + t.lines.length, 0);
  const matchCount = chapter.transcripts.reduce(
    (n, t) => n + t.lines.filter((l) => matches(l.text, query)).length,
    0,
  );

  return (
    <>
      <section className="section" aria-labelledby={`${id}-transcripts`}>
        <h2 id={`${id}-transcripts`}>Class transcripts</h2>
        {lineCount > 0 && (
          <div className="field section">
            <label htmlFor={`${id}-search`}>Search transcripts</label>
            <input
              id={`${id}-search`}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
            <p className="field__hint" role="status">
              {query.trim()
                ? `${matchCount} of ${lineCount} lines match.`
                : `${lineCount} lines in total.`}
            </p>
          </div>
        )}
        <TranscriptList transcripts={chapter.transcripts} query={query} large />
      </section>
      <ChapterText chunks={chapter.chunks} />
    </>
  );
}
