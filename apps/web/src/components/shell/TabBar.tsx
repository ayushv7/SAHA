import { NavLink } from 'react-router';
import { motion } from 'motion/react';
import { SPRING } from '../../lib/motion';
import { useMotionLevel } from '../../lib/motion/useMotionLevel';
import { TAB_ITEMS } from './navItems';

/** Phones: Classroom · Learn · Profile, with an indicator that slides to the active tab. */
export function TabBar() {
  const level = useMotionLevel();
  return (
    <nav className="tabbar" aria-label="Sections">
      <ul>
        {TAB_ITEMS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink to={to} className="tabbar__link">
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="tab-indicator"
                      className="tabbar__indicator"
                      transition={level === 'off' ? { duration: 0 } : SPRING}
                    />
                  )}
                  <Icon size={22} aria-hidden="true" />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
