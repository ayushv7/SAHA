import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SavedNotes } from '@saha/shared';
import { expectNoAxeViolations } from '../../test/axe';
import { fakeFetch } from '../../test/fixtures';
import { NotesPanel, notesMarkdown } from './NotesPanel';
import { RecordLesson } from './RecordLesson';

const saved: SavedNotes = {
  id: 1,
  owner_kind: 'teacher',
  session_id: 3,
  chapter_id: 1,
  created_at: '2026-12-12T00:00:00+00:00',
  model: 'qwen3.5:4b-q4_K_M',
  dropped_points: 1,
  notes: {
    title: 'Electric circuits',
    sections: [
      {
        heading: 'Formulas',
        points: [{ kind: 'formula', text: 'V equals I times R', source_line_seqs: [9] }],
      },
    ],
  },
};

describe('Notes from recordings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows notes with their label, cited lines and a Markdown download', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch({ '/api/chapters/1/notes': [saved] })));
    render(<NotesPanel chapterId={1} />);
    expect(await screen.findByRole('heading', { name: 'Electric circuits' })).toBeVisible();
    expect(
      screen.getByText(/AI notes from the recording — check against the transcript/),
    ).toHaveTextContent('1 point(s) were left out');
    expect(screen.getByText(/transcript line 9/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Download notes as Markdown' })).toHaveAttribute(
      'download',
      'Electric circuits.md',
    );
    expect(notesMarkdown(saved)).toContain('- **Formula:** V equals I times R (lines 9)');
    await expectNoAxeViolations();
  });

  it('shows nothing when a chapter has no notes', async () => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch({ '/api/chapters/1/notes': [] })));
    const { container } = render(<NotesPanel chapterId={1} />);
    await vi.waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('asks for the teacher’s permission and respects a teacher who turned recording off', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fakeFetch({
          '/api/student/recordings/options': { allowed: true, whisper: true, notes: true },
        }),
      ),
    );
    const { unmount } = render(
      <MemoryRouter>
        <RecordLesson />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Ask your teacher before recording.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Start recording' })).toBeInTheDocument();
    await expectNoAxeViolations();
    unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn(
        fakeFetch({
          '/api/student/recordings/options': { allowed: false, whisper: true, notes: true },
        }),
      ),
    );
    render(
      <MemoryRouter>
        <RecordLesson />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Your teacher has turned off recording.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Start recording' })).not.toBeInTheDocument();
  });
});
