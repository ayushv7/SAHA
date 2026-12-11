import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { PageLayout, PageRegion } from '@saha/shared';
import { api } from '../../lib/api';
import { useSupports } from '../../lib/alo/useSupports';
import { getSpeechEngine } from '../../lib/speech/useReadAloud';
import { useAsync } from '../../lib/useAsync';
import { useSettings } from '../../stores/settings';
import { PageHeader } from '../../components/PageHeader';
import { ReadOnHoverButton } from '../../components/ReadOnHoverButton';
import { Empty, ErrorState, Loading } from '../../components/Status';

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

function Region({ region }: { region: PageRegion }) {
  return (
    <span
      className={`page-view__region page-view__region--${region.kind}`}
      data-narration={region.text}
      data-diagram={region.kind === 'diagram' ? '' : undefined}
      style={{
        left: pct(region.x0),
        top: pct(region.y0),
        width: pct(region.x1 - region.x0),
        height: pct(region.y1 - region.y0),
      }}
    />
  );
}

/** Speaks each diagram once as it scrolls into view, while Read on hover is on. */
function useReadDiagramsOnScroll(root: HTMLElement | null, on: boolean) {
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  useEffect(() => {
    if (!root || !on || typeof IntersectionObserver === 'undefined') return;
    const spoken = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const text = entry.target.getAttribute('data-narration');
          if (!entry.isIntersecting || !text || spoken.has(entry.target)) continue;
          spoken.add(entry.target);
          getSpeechEngine().speak(text, {
            rate,
            voiceURI,
            onEnd: () => undefined,
            onError: () => undefined,
          });
        }
      },
      { threshold: 0.6 },
    );
    root.querySelectorAll('[data-diagram]').forEach((el) => {
      observer.observe(el);
    });
    return () => {
      observer.disconnect();
    };
  }, [root, on, rate, voiceURI]);
}

function Page({ chapterId, page, title }: { chapterId: number; page: PageLayout; title: string }) {
  const sentences = [
    ...new Set(page.regions.filter((r) => r.kind === 'sentence').map((r) => r.text)),
  ];
  const diagrams = page.regions.filter((r) => r.kind === 'diagram');
  return (
    <section className="page-view__page" aria-label={`Page ${page.number}`}>
      <div className="page-view__sheet" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
        <img
          src={`/api/chapters/${chapterId}/pages/${page.number}.png`}
          alt=""
          loading="lazy"
          width={page.width}
          height={page.height}
        />
        {/* Pointer targets only; the same text is in the list below for screen readers. */}
        <div className="page-view__regions" aria-hidden="true">
          {page.regions.map((r, i) => (
            <Region key={`${r.kind}-${i}`} region={r} />
          ))}
        </div>
      </div>
      <div className="visually-hidden">
        <h2>
          {title}, page {page.number}
        </h2>
        {diagrams.map((d, i) => (
          <p key={`d-${i}`}>{d.text}</p>
        ))}
        {sentences.map((text, i) => (
          <p key={`s-${i}`}>{text}</p>
        ))}
      </div>
    </section>
  );
}

/** The document as it looks: real pages. Hover a sentence to hear it; diagrams explain themselves. */
export function PagesView() {
  const chapterId = Number(useParams().chapterId);
  const { state, reload } = useAsync(
    (signal) => Promise.all([api.chapter(chapterId, signal), api.pages(chapterId, signal)]),
    `pages-${chapterId}`,
  );
  const on = useSupports('chapter').on('pointer-narration');
  // A callback ref, so the observer starts once the pages are in the DOM.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useReadDiagramsOnScroll(root, on);

  const title = state.status === 'success' ? state.data[0].title : 'Pages';
  return (
    <>
      <PageHeader title={title} eyebrow="Pages">
        <p className="lede">
          The pages as printed. With Read on hover on, point at a sentence to hear it; diagrams are
          read out, with what is joined to what, as you scroll to them.{' '}
          <Link to={`/learn/${chapterId}`}>Back to the lesson</Link>
        </p>
        <ReadOnHoverButton />
      </PageHeader>
      {state.status === 'loading' && <Loading label="Loading pages…" />}
      {state.status === 'error' && (
        <ErrorState title="Could not load the pages." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' &&
        (state.data[1].length === 0 ? (
          <Empty title="This document has no pages to show." />
        ) : (
          <div className="page-view" ref={setRoot}>
            {state.data[1].map((page) => (
              <Page key={page.number} chapterId={chapterId} page={page} title={title} />
            ))}
          </div>
        ))}
    </>
  );
}
