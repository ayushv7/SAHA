import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './app';
import { expectNoAxeViolations } from './test/axe';
import { FakeSocket } from './test/fakeSocket';
import { fakeTeacherApi, liveSession, overview, respond } from './test/fixtures';

function renderAt(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in', () => {
  it('asks for a new PIN on first run, checks it, then opens the console', async () => {
    const api = fakeTeacherApi({
      'GET /api/teacher/auth': { pin_set: false, logged_in: false, csrf_token: null },
      'POST /api/teacher/auth/setup': { pin_set: true, logged_in: true, csrf_token: 'csrf-9' },
    });
    vi.stubGlobal('fetch', vi.fn(api.fetch));
    const user = userEvent.setup();
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Set a teacher PIN' })).toBeInTheDocument();
    await expectNoAxeViolations();
    await user.type(screen.getByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Set PIN and continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('6 to 12 digits');
    await user.clear(screen.getByLabelText('PIN'));
    await user.type(screen.getByLabelText('PIN'), '246810');
    await user.type(screen.getByLabelText('Type the PIN again'), '246811');
    await user.click(screen.getByRole('button', { name: 'Set PIN and continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('do not match');
    await user.clear(screen.getByLabelText('Type the PIN again'));
    await user.type(screen.getByLabelText('Type the PIN again'), '246810');
    await user.click(screen.getByRole('button', { name: 'Set PIN and continue' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    // Later writes carry the CSRF token from setup.
    await user.click(screen.getByRole('button', { name: 'Start a class' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.url === '/api/teacher/sessions')?.csrf).toBe('csrf-9');
    });
  });

  it('logs in, and explains the back-off after too many tries', async () => {
    const api = fakeTeacherApi({
      'GET /api/teacher/auth': { pin_set: true, logged_in: false, csrf_token: null },
      'POST /api/teacher/auth/login': respond({ detail: 'Too many attempts.' }, 429, {
        'Retry-After': '4',
      }),
    });
    vi.stubGlobal('fetch', vi.fn(api.fetch));
    const user = userEvent.setup();
    renderAt('/');
    await user.type(await screen.findByLabelText('PIN'), '000000');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 4 seconds.');
  });
});

describe('console pages', () => {
  it('dashboard: live class card, counters and recent uploads; no teacher ranking', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fakeTeacherApi({ 'GET /api/teacher/overview': { ...overview, live: liveSession } }).fetch,
      ),
    );
    renderAt('/');
    expect(await screen.findByRole('link', { name: /Open the live class/ })).toHaveAttribute(
      'href',
      '/class/3',
    );
    const stats = screen.getByRole('region', { name: 'Class progress' });
    expect(within(stats).getByText('75', { selector: '.visually-hidden' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Teacher' })).toHaveTextContent(
      /Dashboard.*Upload.*Live class.*Transcripts.*Diagram review.*Class insights/,
    );
    await expectNoAxeViolations();
  });

  it('live class: QR to the student server, joined devices and ending the class', async () => {
    const api = fakeTeacherApi();
    vi.stubGlobal('fetch', vi.fn(api.fetch));
    const user = userEvent.setup();
    renderAt('/class/3');
    expect(
      await screen.findByRole('img', {
        name: 'QR code that opens http://192.168.1.20:8000/classroom/3',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('0003')).toBeInTheDocument();
    const socket = FakeSocket.last;
    if (!socket) throw new Error('no socket');
    expect(socket.url).toMatch(/\/ws\/teacher\/sessions\/3$/);
    socket.push({ type: 'hello', session_id: 3, status: 'live', lines: [] });
    socket.push({ type: 'final', line: { seq: 1, text: 'Good morning.', offset_ms: 0 } });
    socket.push({
      type: 'devices',
      devices: [
        { id: 'a', label: 'Android phone · Chrome', joined_at: '2026-12-11T05:01:00+00:00' },
      ],
    });
    expect(screen.getByRole('region', { name: 'Caption monitor' })).toHaveTextContent(
      'Good morning.',
    );
    expect(screen.getByText('1 student device connected')).toBeInTheDocument();
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: /End class/ }));
    await waitFor(() => {
      expect(
        api.calls.some((c) => c.url === '/api/teacher/sessions/3/end' && c.csrf === 'csrf-1'),
      ).toBe(true);
    });
    socket.push({ type: 'end' });
    expect(await screen.findByText('Class ended.')).toBeInTheDocument();
  });

  it('transcripts: correct a line', async () => {
    const api = fakeTeacherApi();
    vi.stubGlobal('fetch', vi.fn(api.fetch));
    const user = userEvent.setup();
    renderAt('/transcripts?session=2');
    await user.click(await screen.findByRole('button', { name: 'Correct the line at 0:05' }));
    const input = screen.getByLabelText('Line at 0:05');
    await user.clear(input);
    await user.type(input, 'An electric current is a flow of charge through a copper wire.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Corrected')).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      text: 'An electric current is a flow of charge through a copper wire.',
    });
    await expectNoAxeViolations();
  });

  it('diagram review: confirm a label and the queue empties', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeTeacherApi().fetch));
    const user = userEvent.setup();
    renderAt('/diagrams');
    expect(await screen.findByText('1 label to check.')).toBeInTheDocument();
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: 'Confirm as written' }));
    expect(await screen.findByText('Every diagram label is checked.')).toBeInTheDocument();
  });

  it('class insights: aggregate topic mastery only', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeTeacherApi().fetch));
    renderAt('/insights');
    expect(await screen.findByText('50% correct (1 of 2)')).toBeInTheDocument();
    expect(screen.getByText('No answers yet')).toBeInTheDocument();
    expect(
      screen.getByText(/keeps no individual results and never ranks students/),
    ).toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('upload: shows progress, then what was read from the PDF', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeTeacherApi().fetch));
    const sent: XMLHttpRequestBodyInit[] = [];
    class FakeXhr {
      upload: {
        onprogress:
          ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
      } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      status = 0;
      responseText = '';
      withCredentials = false;
      headers: Record<string, string> = {};
      open() {
        return undefined;
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      send(body: XMLHttpRequestBodyInit) {
        sent.push(body);
        this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
        setTimeout(() => {
          this.status = 201;
          this.responseText = JSON.stringify({
            id: 1,
            subject: 'Science',
            title: 'Electric circuits',
            created_at: '2026-12-11T04:00:00+00:00',
            files: [],
            transcripts: [],
            chunks: [
              { id: 1, source: 'pdf', page: 1, text: 'An electric current is a flow of charge.' },
              { id: 2, source: 'pdf', page: 2, text: 'Ohm’s law states that V = IR.' },
            ],
          });
          this.onload?.();
        }, 10);
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const user = userEvent.setup();
    renderAt('/upload');
    await screen.findByRole('heading', { level: 1, name: 'Upload a chapter' });
    await user.click(screen.getByRole('button', { name: 'Upload chapter' }));
    expect(screen.getByText('Enter a subject.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Subject'), 'Science');
    await user.type(screen.getByLabelText('Chapter title'), 'Electric circuits');
    await user.upload(
      screen.getByLabelText('Choose the chapter PDF'),
      new File(['%PDF-1.4'], 'circuits.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Upload chapter' }));
    expect(
      await screen.findByRole('heading', { name: '“Electric circuits” is ready' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Read 2 pages into 2 sections/)).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    await expectNoAxeViolations();
  });
});
