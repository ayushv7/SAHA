import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { useAnnouncer } from '../../stores/announcer';
import { useCitation } from '../../stores/citation';
import { useSettings } from '../../stores/settings';
import { expectNoAxeViolations } from '../../test/axe';
import { chapter, fakeFetch } from '../../test/fixtures';
import { sampleChunks } from '../../test/sampleChapter';

const realChapter = { ...chapter, chunks: sampleChunks };

async function openTutor() {
  const router = createMemoryRouter(routes, { initialEntries: ['/learn/1'] });
  render(<RouterProvider router={router} />);
  const region = await screen.findByRole('region', { name: 'Ask about this chapter' });
  await within(region).findByRole('textbox', { name: 'Your question' });
  return region;
}

async function askOhm(tutor: HTMLElement) {
  const user = userEvent.setup();
  await user.type(
    within(tutor).getByRole('textbox', { name: 'Your question' }),
    'Explain Ohm’s law{Enter}',
  );
  await within(tutor).findByText(/proportional to the potential difference/);
  return user;
}

describe('tutor panel', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch({ '/api/chapters/1': realChapter })));
    // Instant answers unless a test turns typing on.
    useSettings.getState().update({ typeOutAnswers: false });
  });

  afterEach(() => {
    useCitation.getState().close({ restoreFocus: false });
    useSettings.getState().reset();
    vi.unstubAllGlobals();
  });

  it('shows the origin badge, retrieval trace and citation chips, and is accessible', async () => {
    const tutor = await openTutor();
    expect(within(tutor).getByText('Simulated')).toBeInTheDocument();
    await askOhm(tutor);

    expect(within(tutor).getByText('Cached · offline')).toBeInTheDocument();
    expect(
      within(tutor).getByText(`Searched ${sampleChunks.length} passages → 3 used`),
    ).toBeInTheDocument();
    expect(within(tutor).getByText('100%')).toBeInTheDocument();
    expect(within(tutor).getAllByText('Cited').length).toBeGreaterThan(0);
    expect(
      within(tutor).getAllByRole('button', { name: 'Show source, p. 2' }).length,
    ).toBeGreaterThan(0);
    expect(useAnnouncer.getState().message).toMatch(
      /^Answer, pre-written and available offline:.*Sources: Page 2\.$/,
    );
    await expectNoAxeViolations();
  });

  it('opens the split view at the exact sentence and returns focus on Escape', async () => {
    const tutor = await openTutor();
    const user = await askOhm(tutor);
    const chip = within(tutor).getAllByRole('button', { name: 'Show source, p. 2' })[0];
    if (!chip) throw new Error('no chip');
    await user.click(chip);

    const pane = screen.getByRole('region', { name: 'Source: Page 2' });
    const mark = within(pane).getByText(/^Ohm's law states that/, { selector: 'mark' });
    expect(mark).toHaveTextContent(/V = IR\.$/);
    expect(mark).toHaveFocus();
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expectNoAxeViolations();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Source: Page 2' })).toBeNull();
    expect(chip).toHaveFocus();
  });

  it('switches answer style and marks modes that were not written', async () => {
    const tutor = await openTutor();
    const user = await askOhm(tutor);
    const styles = within(tutor).getByRole('group', { name: 'Answer style' });
    await user.click(within(styles).getByRole('button', { name: 'Step by step' }));
    const steps = await within(tutor).findByText('Keep the temperature constant.');
    expect(steps.closest('ol')).toHaveClass('answer--steps');
    expect(within(styles).getByRole('button', { name: 'Step by step' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.type(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
      'What is potential difference?{Enter}',
    );
    const newest = (await within(tutor).findAllByRole('group', { name: 'Answer style' }))[0];
    if (!newest) throw new Error('no style group');
    expect(
      within(newest).getByRole('button', { name: 'Example, not available for this answer' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('types answers out and can be stopped without losing focus', async () => {
    useSettings.getState().update({ typeOutAnswers: true });
    const tutor = await openTutor();
    const user = userEvent.setup();
    await user.type(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
      'Explain Ohm’s law{Enter}',
    );
    const stop = await within(tutor).findByRole('button', { name: 'Stop' });
    expect(within(tutor).getByText('Cached · offline')).toBeInTheDocument();
    await user.click(stop);
    expect(await within(tutor).findByText(/^Stopped\./)).toBeInTheDocument();
    await waitFor(() => {
      expect(document.activeElement).toHaveClass('exchange__body');
    });
    expect(useAnnouncer.getState().message).toBe('Stopped.');
  });

  it('refuses off-topic questions and flags empty ones', async () => {
    const user = userEvent.setup();
    const tutor = await openTutor();
    await user.click(within(tutor).getByRole('button', { name: 'Ask' }));
    expect(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
    ).toHaveAccessibleDescription('Type a question first.');
    await user.type(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
      'Who won the cricket world cup?{Enter}',
    );
    expect(
      await within(tutor).findByText(
        /I can’t verify that from this chapter\. Nothing in it matches/,
      ),
    ).toBeInTheDocument();
    expect(
      within(tutor).getByText(`Searched ${sampleChunks.length} passages → no matches`),
    ).toBeInTheDocument();
  });
});
