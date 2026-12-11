import { act, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { expectNoAxeViolations } from '../../test/axe';
import { fakeFetch } from '../../test/fixtures';

const liveSession = {
  id: 3,
  chapter_id: 1,
  chapter_title: 'Electric circuits',
  subject: 'Science',
  status: 'live',
  started_at: '2026-12-11T05:00:00+00:00',
  ended_at: null,
};

class FakeSocket {
  static last: FakeSocket | null = null;
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeSocket.last = this;
  }
  close() {
    return undefined;
  }
  push(message: unknown) {
    act(() => {
      this.onmessage?.({ data: JSON.stringify(message) });
    });
  }
}

describe('Classroom screen', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch({ '/api/sessions/3': liveSession })));
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a QR code for the LAN join link and lists devices as they join', async () => {
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/teacher/session/3'] })}
      />,
    );
    await screen.findByRole('heading', { level: 1, name: 'Electric circuits' });
    const qr = await screen.findByRole('img', {
      name: /^QR code that opens http:\/\/192\.168\.1\.20/,
    });
    expect(qr.querySelector('path')?.getAttribute('d')?.length).toBeGreaterThan(500);
    expect(screen.getByText(/\/student\/live\/3$/)).toBeInTheDocument();

    const socket = FakeSocket.last;
    if (!socket) throw new Error('no socket');
    expect(socket.url).toMatch(/\/ws\/sessions\/3\?role=teacher&device=/);
    expect(screen.getByText('No student devices connected yet.')).toBeInTheDocument();

    socket.push({ type: 'hello', session_id: 3, status: 'live', lines: [] });
    socket.push({
      type: 'devices',
      devices: [
        { id: 'a', label: 'Android phone · Chrome', joined_at: '2026-12-11T05:01:00+00:00' },
        { id: 'b', label: 'iPad · Safari', joined_at: '2026-12-11T05:01:30+00:00' },
      ],
    });
    const devices = screen.getByRole('region', { name: 'Connected devices' });
    expect(within(devices).getByRole('status')).toHaveTextContent('2 student devices connected');
    expect(within(devices).getByText('iPad · Safari')).toBeInTheDocument();
    await expectNoAxeViolations();

    socket.push({ type: 'devices', devices: [] });
    expect(within(devices).getByRole('status')).toHaveTextContent(
      'No student devices connected yet.',
    );
  });
});
