import { useEffect, useState } from 'react';
import { animate } from 'motion/react';
import { DURATION, EASE_OUT } from '../../lib/motion';
import { useMotionLevel } from '../../lib/motion/useMotionLevel';

/** A number that counts up to its value (only when motion is Full; otherwise shown at once). */
export function CountUp({ value }: { value: number }) {
  const level = useMotionLevel();
  const [shown, setShown] = useState(level === 'full' ? 0 : value);

  useEffect(() => {
    if (level !== 'full') return;
    const controls = animate(0, value, {
      duration: DURATION.lg / 1000,
      ease: EASE_OUT,
      onUpdate: (v) => {
        setShown(Math.round(v));
      },
    });
    return () => {
      controls.stop();
    };
  }, [value, level]);

  const display = level === 'full' ? shown : value;
  return (
    <span className="count-up">
      {/* Screen readers get the final number, not each step. */}
      <span aria-hidden="true">{display}</span>
      <span className="visually-hidden">{value}</span>
    </span>
  );
}
