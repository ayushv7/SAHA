import { useId } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { pathwayById } from '../lib/pathways';
import { useAsync } from '../lib/useAsync';
import { useConnectivity } from '../stores/network';
import { useProfile } from '../stores/settings';
import { PageHeader } from '../components/PageHeader';

function PathwayChips() {
  const pathways = useProfile((s) => s.pathways);
  return (
    <nav className="pathway-chips" aria-label="Your pathways">
      {pathways.length === 0 ? (
        <p>
          No pathways chosen. <Link to="/pathways">See the five pathways</Link> and pick any that
          help.
        </p>
      ) : (
        <ul>
          {pathways.map((id) => (
            <li key={id}>
              <Link className="chip" to={`/pathways/${id}`}>
                {pathwayById(id)?.label ?? id}
              </Link>
            </li>
          ))}
          <li>
            <Link className="link-button" to="/profile">
              Change
            </Link>
          </li>
        </ul>
      )}
    </nav>
  );
}

/** Student home: two ways in, plus the learner's pathways. */
export function Home() {
  const id = useId();
  const { server } = useConnectivity();
  const live = useAsync(
    (signal) => (server ? api.sessions('live', signal) : Promise.resolve([])),
    `home-live-${String(server)}`,
  );
  const liveClass = live.state.status === 'success' ? live.state.data[0] : undefined;

  return (
    <>
      <PageHeader title="Learn your way, in class and after" eyebrow="SAHA">
        <PathwayChips />
      </PageHeader>
      <div className="entries">
        <section className="entry" aria-labelledby={`${id}-class`}>
          <h2 id={`${id}-class`}>Classroom</h2>
          <p>
            Follow your teacher live: captions on your own device over the school Wi-Fi, set up for
            how you learn.
          </p>
          {liveClass ? (
            <p className="entry__live">
              <span className="badge badge--live">Live now</span> {liveClass.chapter_title}
            </p>
          ) : (
            <p className="entry__live">Scan the QR code on the board, or enter the class code.</p>
          )}
          <Link className="button" to={liveClass ? `/classroom/${liveClass.id}` : '/classroom'}>
            {liveClass ? 'Join the live class' : 'Join a class'}
          </Link>
        </section>
        <section className="entry" aria-labelledby={`${id}-learn`}>
          <h2 id={`${id}-learn`}>Self-Learning</h2>
          <p>
            Your chapters after class: read or listen, ask the tutor, practise with quizzes and
            explore diagrams. Works without internet.
          </p>
          <Link className="button" to="/learn">
            Open my chapters
          </Link>
        </section>
      </div>
      <p className="home__more">
        <Link to="/about">How SAHA works</Link> · <Link to="/teacher">For teachers</Link>
      </p>
    </>
  );
}
