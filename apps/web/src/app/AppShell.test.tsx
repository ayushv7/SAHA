import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './router';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('app shell', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url === '/api/health') {
          return Promise.resolve(
            jsonResponse({
              status: 'ok',
              lan_host: '192.168.1.20',
              providers: [{ kind: 'speech', name: 'Scripted lecture', simulated: true }],
            }),
          );
        }
        if (url === '/api/chapters') return Promise.resolve(jsonResponse([]));
        return Promise.resolve(new Response('{"detail":"Not found"}', { status: 404 }));
      }),
    );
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
    renderAt('/teacher');
    expect(await screen.findByText('No chapters yet.')).toBeInTheDocument();
    expect(document.title).toBe('Your chapters · SAHA');
  });

  it('renders a not-found page for unknown addresses', () => {
    renderAt('/nowhere');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  });

  it('applies and persists display settings', async () => {
    renderAt('/settings');
    await userEvent.click(screen.getByRole('radio', { name: 'Extra large' }));
    await userEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(document.documentElement.dataset.textSize).toBe('x-large');
    expect(document.documentElement.dataset.contrast).toBe('high');
    expect(localStorage.getItem('saha.settings')).toContain('"textSize":"x-large"');
  });
});
