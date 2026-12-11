import { useEffect, useRef, ViewTransition } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { Menu } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { applySettings, useSettings } from '../stores/settings';
import { useConnectivity } from '../stores/network';
import { useUi } from '../stores/ui';
import { MotionProvider } from '../lib/motion/MotionProvider';
import { useConnectivityMonitor } from '../lib/offline/useConnectivityMonitor';
import { DemoModeBadge } from '../components/DemoModeBadge';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { LiveAnnouncer } from '../components/LiveAnnouncer';
import { NetworkSwitch } from '../components/network/NetworkSwitch';
import { OfflineBanner } from '../components/network/OfflineBanner';
import { SyncCounter } from '../components/network/SyncCounter';
import { OnboardingDialog } from '../components/profile/OnboardingDialog';
import { ProfileSheet } from '../components/profile/ProfileSheet';
import { Sidebar } from '../components/shell/Sidebar';
import { TabBar } from '../components/shell/TabBar';
import { Toaster } from '../components/shell/Toaster';
import type { ShellContext } from './shell-context';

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

/** Below 1024px the sidebar opens as a modal drawer (focus stays inside; Escape closes). */
function Drawer() {
  const open = useUi((s) => s.drawerOpen);
  const setOpen = useUi((s) => s.setDrawerOpen);
  const dialog = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);

  return (
    <dialog
      ref={dialog}
      className="drawer"
      aria-label="Menu"
      onClose={() => {
        setOpen(false);
      }}
    >
      {open && <Sidebar variant="drawer" />}
    </dialog>
  );
}

function Tools({ health }: { health: ShellContext['health'] }) {
  return (
    <div className="topbar__tools">
      <SyncCounter />
      <NetworkSwitch />
      <DemoModeBadge health={health} />
    </div>
  );
}

export function AppShell() {
  const { pathname } = useLocation();
  const health = useAsync((signal) => api.health(signal), 'health');
  const { server } = useConnectivity();
  const refreshHealth = health.refresh;
  const openDrawer = useUi((s) => s.setDrawerOpen);
  useApplySettings();
  useFocusOnNavigate();
  useConnectivityMonitor();
  // Re-read the providers when the server comes back (the first load may have been offline).
  useEffect(() => {
    if (server) refreshHealth();
  }, [server, refreshHealth]);
  const context: ShellContext = { health: health.state };
  const teacher = pathname.startsWith('/teacher');

  const content = (
    <main id="main" tabIndex={-1} className="app__content">
      <ErrorBoundary key={pathname}>
        {/* React view transitions: pages cross-fade with an 8px slide (see paper.css). */}
        <ViewTransition key={pathname} enter="page-enter" exit="page-exit" default="none">
          <div className="page">
            <Outlet context={context} />
          </div>
        </ViewTransition>
      </ErrorBoundary>
    </main>
  );

  if (teacher) {
    // The teacher area is separate from the student app: no student navigation or onboarding.
    return (
      <MotionProvider>
        <div className="app app--teacher">
          <a className="skip-link" href="#main">
            Skip to main content
          </a>
          <div className="app__main">
            <header className="topbar">
              <Link className="wordmark" to="/teacher">
                SAHA <span className="wordmark__role">Teacher</span>
              </Link>
              <Tools health={health.state} />
            </header>
            <OfflineBanner />
            {content}
          </div>
          <Toaster />
          <LiveAnnouncer />
        </div>
      </MotionProvider>
    );
  }

  return (
    <MotionProvider>
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <aside className="app__sidebar" aria-label="Sidebar">
          <Sidebar variant="rail" />
        </aside>
        <div className="app__main">
          <header className="topbar">
            <button
              type="button"
              className="icon-button topbar__menu"
              aria-label="Open the menu"
              onClick={() => {
                openDrawer(true);
              }}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
            <Link className="wordmark topbar__brand" to="/">
              SAHA
            </Link>
            <Tools health={health.state} />
          </header>
          <OfflineBanner />
          {content}
          <footer className="site-footer">
            <p>SAHA by Team Orbis. Works on the school network without internet.</p>
          </footer>
        </div>
        <TabBar />
        <Drawer />
        <ProfileSheet />
        <Toaster />
        <LiveAnnouncer />
        <OnboardingDialog />
      </div>
    </MotionProvider>
  );
}
