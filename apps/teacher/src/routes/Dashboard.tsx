import { useId, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowRight, Radio } from 'lucide-react';
import { CountUp } from '@saha/ui/CountUp';
import { formatDateTime } from '@saha/ui/format';
import { useMagnetic, usePointerEffects, useTilt } from '@saha/ui/pointer';
import type { Overview } from '@saha/shared';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { useMotionLevel } from '../lib/useMotionLevel';
import { PageHeader } from '../components/PageHeader';
import { Empty, ErrorState, Loading } from '../components/Status';

function StartClass({ overview }: { overview: Overview }) {
  const id = useId();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const chapterId = Number(new FormData(event.currentTarget).get('chapter'));
    try {
      const session = await api.startClass(chapterId);
      await navigate(`/class/${session.id}`);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  if (overview.recent.length === 0) return null;
  return (
    <form className="start-class" onSubmit={(e) => void onSubmit(e)}>
      <div className="field">
        <label htmlFor={`${id}-chapter`}>Chapter</label>
        <select id={`${id}-chapter`} name="chapter">
          {overview.recent.map((c) => (
            <option key={c.id} value={c.id}>
              {c.subject}: {c.title}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="button">
        Start a class
      </button>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Live class, recent uploads and how the class is doing, at a glance. */
export function Dashboard() {
  const id = useId();
  const level = useMotionLevel();
  const pointer = usePointerEffects(level);
  const tilt = useTilt(pointer);
  const pull = useMagnetic(pointer);
  const { state, reload } = useAsync((signal) => api.overview(signal), 'overview');

  return (
    <>
      <PageHeader title="Dashboard" eyebrow="SAHA Teacher" />
      {state.status === 'loading' && <Loading label="Loading your classes…" />}
      {state.status === 'error' && (
        <ErrorState title="Could not load the dashboard." error={state.error} onRetry={reload} />
      )}
      {state.status === 'success' && (
        <div className="dashboard grid-12">
          <motion.section
            className="dash-card dash-card--live"
            aria-labelledby={`${id}-live`}
            style={tilt.style}
            onPointerMove={tilt.onPointerMove}
            onPointerLeave={tilt.onPointerLeave}
          >
            <Radio size={28} aria-hidden="true" className="entry__icon" />
            <h2 id={`${id}-live`}>Live class</h2>
            {state.data.live ? (
              <>
                <p>
                  <span className="badge badge--live">
                    <span className="live-dot" aria-hidden="true" /> Live
                  </span>{' '}
                  {state.data.live.subject}: {state.data.live.chapter_title}, started{' '}
                  {formatDateTime(state.data.live.started_at)}
                </p>
                <motion.span
                  style={pull.style}
                  onPointerMove={pull.onPointerMove}
                  onPointerLeave={pull.onPointerLeave}
                  className="magnetic"
                >
                  <Link className="button" to={`/class/${state.data.live.id}`}>
                    Open the live class <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </motion.span>
              </>
            ) : (
              <>
                <p>No class is live. Start one and students join with a QR code.</p>
                <StartClass overview={state.data} />
              </>
            )}
          </motion.section>
          <section className="dash-card dash-card--stats" aria-labelledby={`${id}-stats`}>
            <h2 id={`${id}-stats`}>Class progress</h2>
            <dl className="stats">
              <div>
                <dt>Chapters</dt>
                <dd>
                  <CountUp value={state.data.chapters} level={level} />
                </dd>
              </div>
              <div>
                <dt>Classes held</dt>
                <dd>
                  <CountUp value={state.data.classes_held} level={level} />
                </dd>
              </div>
              <div>
                <dt>Quiz answers</dt>
                <dd>
                  <CountUp value={state.data.answers} level={level} />
                </dd>
              </div>
              <div>
                <dt>Answered correctly</dt>
                <dd>
                  <CountUp
                    value={
                      state.data.answers
                        ? Math.round((state.data.correct / state.data.answers) * 100)
                        : 0
                    }
                    level={level}
                  />
                  %
                </dd>
              </div>
            </dl>
            <p className="field__hint">
              Across every student device together. <Link to="/insights">Topic insights</Link>
            </p>
          </section>
          <section className="dash-card dash-card--recent" aria-labelledby={`${id}-recent`}>
            <h2 id={`${id}-recent`}>Recent uploads</h2>
            {state.data.recent.length === 0 ? (
              <Empty title="No chapters yet.">
                <p>
                  <Link to="/upload">Upload your first chapter</Link>.
                </p>
              </Empty>
            ) : (
              <ul className="record-list">
                {state.data.recent.map((c) => (
                  <li key={c.id}>
                    <span>
                      <strong>{c.title}</strong>
                      <span className="record-list__meta"> · {c.subject}</span>
                    </span>
                    <span className="record-list__meta">{formatDateTime(c.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
