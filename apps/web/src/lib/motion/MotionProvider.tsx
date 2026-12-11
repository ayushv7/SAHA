import { useLayoutEffect, type ReactNode } from 'react';
import { MotionConfig, MotionGlobalConfig } from 'motion/react';
import { DURATION, EASE_OUT } from '.';
import { useMotionLevel } from './useMotionLevel';

/**
 * Applies the motion level everywhere: `motion` components (Reduced → opacity only via
 * reducedMotion="always"; Off → instant), and CSS through <html data-motion>.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const level = useMotionLevel();

  // Before paint, so the first animations after a change already respect the level.
  useLayoutEffect(() => {
    MotionGlobalConfig.instantAnimations = level === 'off';
    document.documentElement.dataset.motion = level;
  }, [level]);

  return (
    <MotionConfig
      reducedMotion={level === 'full' ? 'never' : 'always'}
      transition={{ duration: DURATION.md / 1000, ease: EASE_OUT }}
    >
      {children}
    </MotionConfig>
  );
}
