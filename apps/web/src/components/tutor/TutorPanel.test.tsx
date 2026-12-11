import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { useAnnouncer } from '../../stores/announcer';
import { expectNoAxeViolations } from '../../test/axe';
import { fakeFetch } from '../../test/fixtures';

async function openTutor() {
  const router = createMemoryRouter(routes, { initialEntries: ['/student/chapter/1'] });
  render(<RouterProvider router={router} />);
  const region = await screen.findByRole('region', { name: 'Ask about this chapter' });
  await within(region).findByRole('textbox', { name: 'Your question' });
  return region;
}

describe('tutor panel', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeFetch()));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is labelled as simulated and answers with linked sources', async () => {
    const user = userEvent.setup();
    const tutor = await openTutor();
    expect(within(tutor).getByText('Simulated')).toBeInTheDocument();

    await user.type(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
      'Explain Ohm’s law{Enter}',
    );
    const answer = await within(tutor).findByText(/proportional to the potential difference/);
    const exchange = answer.closest('li');
    expect(exchange).not.toBeNull();
    const source = within(exchange as HTMLElement).getByRole('link', { name: 'Page 2' });
    expect(source).toHaveAttribute('href', '#passage-12');
    expect(document.getElementById('passage-12')).toHaveTextContent('V = IR');
    expect(useAnnouncer.getState().message).toMatch(/^Answer: Ohm's law says/);
    await expectNoAxeViolations();
  });

  it('refuses questions the chapter does not cover', async () => {
    const user = userEvent.setup();
    const tutor = await openTutor();
    await user.type(
      within(tutor).getByRole('textbox', { name: 'Your question' }),
      'Who won the cricket world cup?{Enter}',
    );
    expect(await within(tutor).findByText(/This chapter does not cover that/)).toBeInTheDocument();
    expect(within(tutor).queryByText('Sources')).toBeNull();
  });

  it('asks a suggested question and flags an empty one', async () => {
    const user = userEvent.setup();
    const tutor = await openTutor();
    await user.click(within(tutor).getByRole('button', { name: 'Ask' }));
    const field = within(tutor).getByRole('textbox', { name: 'Your question' });
    expect(field).toHaveAccessibleDescription('Type a question first.');
    expect(field).toHaveFocus();

    await user.click(within(tutor).getByRole('button', { name: 'What is an electric current?' }));
    expect(await within(tutor).findByText(/flow of electric charge/)).toBeInTheDocument();
  });
});
