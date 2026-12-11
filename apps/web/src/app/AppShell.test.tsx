import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './router';
import { expectNoAxeViolations } from '../test/axe';
import { fakeFetch } from '../test/fixtures';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('app shell', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch()));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has a skip link, main landmark and labelled navigation', async () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(await screen.findByText('Demo mode')).toBeInTheDocument();
  });

  it('shows the empty state for teachers with no chapters', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch({ '/api/chapters': [] })));
    renderAt('/teacher');
    expect(await screen.findByText('No chapters yet.')).toBeInTheDocument();
    expect(document.title).toBe('Your chapters · SAHA');
  });

  it('shows an error state with retry when the server is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderAt('/teacher');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Cannot reach the school server');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('falls back to chapters saved on this device when the server is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderAt('/student');
    expect(await screen.findByText('No chapters saved on this device.')).toBeInTheDocument();
  });

  it('renders a not-found page for unknown addresses', () => {
    renderAt('/nowhere');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  });

  it('moves focus to the new page heading after navigation', async () => {
    const router = renderAt('/');
    await screen.findByText('Demo mode');
    await router.navigate('/settings');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Settings' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
  });

  it('applies and persists display settings', async () => {
    renderAt('/settings');
    const main = screen.getByRole('main');
    const textSize = within(main).getByRole('group', { name: 'Text size' });
    await userEvent.click(within(textSize).getByRole('radio', { name: 'Extra large' }));
    await userEvent.click(within(main).getByRole('radio', { name: 'High' }));
    expect(document.documentElement.dataset.textSize).toBe('x-large');
    expect(document.documentElement.dataset.contrast).toBe('high');
    expect(localStorage.getItem('saha.settings')).toContain('"textSize":"x-large"');
  });

  it('turns on the dyslexia-friendly reading profile', async () => {
    renderAt('/settings');
    const main = screen.getByRole('main');
    const profile = within(main).getByRole('group', { name: 'Reading profile' });
    await userEvent.click(within(profile).getByRole('checkbox', { name: 'Dyslexia-friendly' }));
    expect(document.documentElement.dataset.dyslexia).toBe('true');
    expect(localStorage.getItem('saha.settings')).toContain('"dyslexia":true');
  });

  it('opens settings in a dialog from any page and returns focus on close', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const opener = screen.getByRole('button', { name: 'Settings' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(dialog).toHaveAttribute('open');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(opener).toHaveFocus();
  });
});

describe('accessibility (axe) on every route', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch()));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const pages: [string, string][] = [
    ['/', 'Every student in the room can follow the lesson'],
    ['/teacher', 'Your chapters'],
    ['/teacher/upload', 'Upload a chapter'],
    ['/teacher/session', 'Start a class session'],
    ['/student', 'Your lessons'],
    ['/student/chapter/1', 'Electric circuits'],
    ['/student/chapter/1/quiz', 'Practice quiz'],
    [
      '/student/chapter/1/diagram/parallel-circuit',
      'Circuit with a switch, a bulb and two resistors in parallel',
    ],
    ['/student/live/3', 'Electric circuits'],
    ['/settings', 'Settings'],
    ['/nowhere', 'Page not found'],
  ];

  it.each(pages)('%s', async (path, heading) => {
    vi.stubGlobal(
      'WebSocket',
      class {
        close() {
          return undefined;
        }
      },
    );
    renderAt(path);
    await screen.findByRole('heading', { level: 1, name: heading });
    await screen.findByText('Demo mode');
    await expectNoAxeViolations();
  });
});
