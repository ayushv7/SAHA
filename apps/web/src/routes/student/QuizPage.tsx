import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { loadChapterBundle, type LoadedBundle } from '../../lib/offline/chapters';
import { useAsync } from '../../lib/useAsync';
import { useIdParam } from '../../lib/params';
import { useCitation } from '../../stores/citation';
import { PageHeader } from '../../components/PageHeader';
import { Empty, ErrorState, Loading } from '../../components/Status';
import { QuizRunner } from '../../components/quiz/QuizRunner';
import { SourcePane } from '../../components/tutor/SourcePane';
import { NotFound } from '../NotFound';

function Quiz({ bundle, topic }: { bundle: LoadedBundle; topic: string | null }) {
  const { chapter, quiz } = bundle;
  const citation = useCitation((s) => s.open);
  const closeCitation = useCitation((s) => s.close);
  const questions = topic ? quiz.questions.filter((q) => q.topic === topic) : quiz.questions;

  useEffect(
    () => () => {
      closeCitation({ restoreFocus: false });
    },
    [closeCitation],
  );

  return (
    <>
      <PageHeader
        title={topic ? `Practise: ${topic}` : 'Practice quiz'}
        eyebrow={`${chapter.subject} · ${chapter.title}`}
      >
        <p className="saved">
          {bundle.from === 'device'
            ? 'Offline: using the quiz saved on this device.'
            : 'Saved on this device, so it works offline.'}
        </p>
      </PageHeader>
      {questions.length === 0 ? (
        <Empty title="There is no quiz for this chapter yet.">
          <p>
            <Link to={`/student/chapter/${chapter.id}`}>Back to the chapter</Link>
          </p>
        </Empty>
      ) : (
        <div className={citation ? 'columns columns--split' : 'columns'}>
          <div>
            <QuizRunner
              key={topic ?? 'all'}
              chapterId={chapter.id}
              questions={questions}
              allQuestions={quiz.questions}
              chunks={chapter.chunks}
            />
          </div>
          {citation && (
            <aside aria-label="Source">
              <SourcePane chapter={chapter} citation={citation} />
            </aside>
          )}
        </div>
      )}
    </>
  );
}

export function QuizPage() {
  const chapterId = useIdParam('chapterId');
  const [params] = useSearchParams();
  const { state, reload } = useAsync(
    (signal) =>
      chapterId ? loadChapterBundle(chapterId, signal) : Promise.reject(new Error('Bad id')),
    `quiz-${String(chapterId)}`,
  );
  if (chapterId === null) return <NotFound />;
  if (state.status === 'loading') return <Loading label="Loading the quiz…" />;
  if (state.status === 'error') {
    return <ErrorState title="Could not load the quiz." error={state.error} onRetry={reload} />;
  }
  return <Quiz bundle={state.data} topic={params.get('topic')} />;
}
