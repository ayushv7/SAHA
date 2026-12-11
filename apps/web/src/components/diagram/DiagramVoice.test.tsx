import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { useCitation } from '../../stores/citation';
import { useNetwork } from '../../stores/network';
import { expectNoAxeViolations } from '../../test/axe';
import { chapter, fakeFetch } from '../../test/fixtures';
import { sampleChunks } from '../../test/sampleChapter';

const TITLE = 'Circuit with a switch, a bulb and two resistors in parallel';

async function openDiagram() {
  const router = createMemoryRouter(routes, {
    initialEntries: ['/student/chapter/1/diagram/parallel-circuit'],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: TITLE });
  return screen.getByRole('application', { name: TITLE });
}

const live = () =>
  screen
    .getAllByRole('status')
    .find((el) => el.getAttribute('aria-live') === 'polite' && el.closest('.diagram'));

describe('DiagramVoice', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(fakeFetch({ '/api/chapters/1': { ...chapter, chunks: sampleChunks } })),
    );
  });

  afterEach(() => {
    useCitation.getState().close({ restoreFocus: false });
    vi.unstubAllGlobals();
  });

  it('is labelled as simulated and explores the circuit by keyboard', async () => {
    const user = userEvent.setup();
    const canvas = await openDiagram();
    expect(screen.getByText('Simulated')).toBeInTheDocument();

    await user.click(canvas);
    expect(live()).toHaveTextContent(
      /^A cell, a switch and a bulb in series.*Cell\. At the middle left\./,
    );

    await user.keyboard('{ArrowUp}');
    expect(live()).toHaveTextContent(/^Switch\. At the top centre\./);
    await user.keyboard('{ArrowUp}');
    expect(live()).toHaveTextContent('No wire goes up from here.');

    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(live()).toHaveTextContent(
      /^Warning: this label has not been checked by a teacher\. Resistor R2/,
    );
    expect(screen.getByText(/Label not checked by a teacher/)).toBeInTheDocument();

    await user.keyboard('{Home}');
    expect(live()).toHaveTextContent(/^Cell\./);
    await expectNoAxeViolations();
  });

  it('gives details with a citation on Enter and leaves on Escape', async () => {
    const user = userEvent.setup();
    const canvas = await openDiagram();
    canvas.focus();
    await user.keyboard('{ArrowUp}{Enter}');
    expect(live()).toHaveTextContent(/A switch opens or closes the path\..*From page 1\./);
    expect(screen.getByRole('button', { name: 'Show source, p. 1' })).toBeInTheDocument();

    canvas.focus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('heading', { level: 2, name: 'Explore the circuit' })).toHaveFocus();
  });

  it('switches to the high-contrast diagram and offers a text parts list', async () => {
    const user = userEvent.setup();
    await openDiagram();
    const options = screen.getByRole('group', { name: 'Diagram options' });
    await user.click(within(options).getByRole('button', { name: 'High-contrast diagram' }));
    expect(document.querySelector('.diagram')).toHaveClass('diagram--hc');
    const table = screen.getByRole('table', { name: 'Parts and their connections' });
    expect(
      within(table).getByRole('rowheader', { name: 'Resistor R2, 4 ohms' }),
    ).toBeInTheDocument();
    expect(within(table).getByText('No, not checked')).toBeInTheDocument();
  });

  it('works offline from the saved chapter', async () => {
    await openDiagram(); // online once, which saves the chapter on the device
    cleanup();
    useNetwork.getState().setDemo('offline');
    await openDiagram();
    expect(screen.getByText(/^Offline \(demo network switch\)\./)).toBeInTheDocument();
  });
});
