import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

interface AxeResult {
  violations: { id: string; nodes: { target: string[] }[] }[];
}

/** Runs axe (WCAG 2.2 A/AA, colour contrast included) on the page as it is now. */
export async function expectAccessible(page: Page, label: string): Promise<void> {
  // Pages fade in over 160ms; measuring contrast mid-fade would report faded text.
  await page.waitForFunction(() =>
    (document.querySelector('.page')?.getAnimations() ?? []).every(
      (a) => a.playState === 'finished',
    ),
  );
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as { axe: { run: (ctx: Document, o: object) => Promise<AxeResult> } }
    ).axe;
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
    );
  });
  expect(violations, `axe on ${label}`).toEqual([]);
}
