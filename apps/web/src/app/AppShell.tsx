import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { applySettings, useSettings } from '../stores/settings';
import { DemoModeBadge } from '../components/DemoModeBadge';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { LiveAnnouncer } from '../components/LiveAnnouncer';
import { SettingsDialog } from '../components/SettingsDialog';
import { NetworkSwitch } from '../components/network/NetworkSwitch';
import { OfflineBanner } from '../components/network/OfflineBanner';
import { SyncCounter } from '../components/network/SyncCounter';
import { useConnectivityMonitor } from '../lib/offline/useConnectivityMonitor';
import { useConnectivity } from '../stores/network';
import type { ShellContext } from './shell-context';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/teacher', label: 'Teacher', end: false },
  { to: '/student', label: 'Student', end: false },
  { to: '/settings', label: 'Settings', end: false },
];

function useApplySettings() {
  const textSize = useSettings((s) => s.textSize);
  const contrast = useSettings((s) => s.contrast);
  const spacing = useSettings((s) => s.spacing);
  const captionSize = useSettings((s) => s.captionSize);
  const dyslexia = useSettings((s) => s.dyslexia);
  useEffect(() => {
    applySettings({ textSize, contrast, spacing, captionSize, dyslexia }, document.documentElement);
  }, [textSize, contrast, spacing, captionSize, dyslexia]);
}

/** After client-side navigation, move focus to the new page's heading so screen readers announce it. */
function useFocusOnNavigate() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Wait a frame so the new page (and its h1) has rendered.
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>('main h1');
      (heading ?? document.getElementById('main'))?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [pathname]);
}

export function AppShell() {
  const { pathname } = useLocation();
  const health = useAsync((signal) => api.health(signal), 'health');
  const { server } = useConnectivity();
  const refreshHealth = health.refresh;
  useApplySettings();
  useFocusOnNavigate();
  useConnectivityMonitor();
  // Re-read the providers when the server comes back (the first load may have been offline).
  useEffect(() => {
    if (server) refreshHealth();
  }, [server, refreshHealth]);
  const context: ShellContext = { health: health.state };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="wrap site-header__inner">
          <Link className="wordmark" to="/">
            SAHA
          </Link>
          <nav className="site-nav" aria-label="Main">
            <ul>
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="site-header__tools">
            <SyncCounter />
            <NetworkSwitch />
            <DemoModeBadge health={health.state} />
            <SettingsDialog />
          </div>
        </div>
      </header>
      <OfflineBanner />
      <main id="main" tabIndex={-1} className="wrap">
        <ErrorBoundary key={pathname}>
          <div className="page" key={pathname}>
            <Outlet context={context} />
          </div>
        </ErrorBoundary>
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <p>SAHA by Team Orbis. Works on the school network without internet.</p>
        </div>
      </footer>
      <LiveAnnouncer />
    </div>
  );
}
