import { useId, ViewTransition } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { ArrowRight, BookOpen, Radio } from 'lucide-react';
import { SPRING } from '../lib/motion';
import { useMotionLevel } from '../lib/motion/useMotionLevel';
import { pathwayById } from '../lib/pathways';
import { useLiveClass } from '../lib/useLiveClass';
import { useProfile } from '../stores/settings';
import { useUi } from '../stores/ui';
import { PageHeader } from '../components/PageHeader';

function PathwayChips() {
  const pathways = useProfile((s) => s.pathways);
  const openSheet = useUi((s) => s.setProfileSheetOpen);
  return (
    <nav className="pathway-chips" aria-label="Your pathways">
      <ul>
        {pathways.map((id) => (
          <li key={id}>
            <Link className="chip" to={`/pathways/${id}`}>
              {pathwayById(id)?.label ?? id}
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              openSheet(true);
            }}
          >
            {pathways.length ? 'Change pathways' : 'Choose your pathways'}
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Student home: two hero cards that expand into their pages, and the learner's pathways. */
export function Home() {
  const id = useId();
  const live = useLiveClass();
  const level = useMotionLevel();
  const hover = level === 'full' ? { y: -4 } : {};

  return (
    <>
      <PageHeader title="Learn your way, in class and after" eyebrow="SAHA">
        <PathwayChips />
      </PageHeader>
      <div className="entries grid-12">
        <ViewTransition name="card-classroom" share="morph" default="none">
          <motion.section
            className="entry entry--classroom"
            aria-labelledby={`${id}-class`}
            whileHover={hover}
            transition={SPRING}
          >
            <Radio size={32} aria-hidden="true" className="entry__icon" />
            <h2 id={`${id}-class`}>Classroom</h2>
            <p>
              Follow your teacher live: captions on your own device over the school Wi-Fi, set up
              for how you learn.
            </p>
            <p className="entry__live">
              {live ? (
                <>
                  <span className="badge badge--live">
                    <span className="live-dot" aria-hidden="true" /> Live now
                  </span>{' '}
                  {live.chapter_title}
                </>
              ) : (
                'Scan the QR code on the board, or enter the class code.'
              )}
            </p>
            <Link className="button" to={live ? `/classroom/${live.id}` : '/classroom'}>
              {live ? 'Join the live class' : 'Join a class'}{' '}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </motion.section>
        </ViewTransition>
        <ViewTransition name="card-learn" share="morph" default="none">
          <motion.section
            className="entry entry--learn"
            aria-labelledby={`${id}-learn`}
            whileHover={hover}
            transition={SPRING}
          >
            <BookOpen size={32} aria-hidden="true" className="entry__icon" />
            <h2 id={`${id}-learn`}>Self-Learning</h2>
            <p>
              Your chapters after class: read or listen, ask the tutor, practise with quizzes and
              explore diagrams. Works without internet.
            </p>
            <Link className="button" to="/learn">
              Open my chapters <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </motion.section>
        </ViewTransition>
      </div>
      <p className="home__more">
        <Link to="/about">How SAHA works</Link>
      </p>
    </>
  );
}
