import { expect, test } from '@playwright/test';
import { expectAccessible } from './axe';

test('Pointer narration speaks role and name under the mouse (N1)', async ({ browser }) => {
  const context = await browser.newContext();
  // A spy in place of the browser voice: records each utterance's text.
  await context.addInitScript(() => {
    const spoken: string[] = [];
    Object.assign(window, { __spoken: spoken });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak: (u: SpeechSynthesisUtterance) => spoken.push(u.text),
        cancel: () => undefined,
        pause: () => undefined,
        resume: () => undefined,
        getVoices: () => [],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
  });
  const page = await context.newPage();
  const spoken = () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'How do you learn best?' });
  await dialog.getByRole('checkbox', { name: /Non-visual/ }).check();
  await dialog.getByRole('button', { name: 'Save and continue' }).click();

  const heading = page.getByRole('heading', { level: 1 });
  await heading.hover();
  await expect.poll(spoken).toContainEqual(expect.stringMatching(/^Heading level 1, /));

  await page.getByRole('link', { name: 'Join a class' }).hover();
  await expect.poll(spoken).toContain('Link, Join a class');

  await page.getByRole('heading', { level: 2, name: 'Classroom' }).hover();
  await expect.poll(spoken).toContain('Heading level 2, Classroom');

  // Off: no more speech.
  await page.keyboard.press('Alt+Shift+P');
  const count = (await spoken()).length;
  await heading.hover();
  await page.waitForTimeout(600);
  expect((await spoken()).length).toBe(count);
  await expectAccessible(page, 'home with pointer narration');
  await context.close();
});
