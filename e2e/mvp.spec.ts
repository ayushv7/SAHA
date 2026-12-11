import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expectAccessible } from './axe';

const fixture = (path: string) => fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));

test('MVP journey: steps 1–7', async ({ browser }) => {
  const context = await browser.newContext();
  const teacher = await context.newPage();

  await test.step('1. Teacher uploads one chapter (PDF + notes)', async () => {
    await teacher.goto('/teacher/upload');
    await teacher.getByLabel('Subject').fill('Science');
    await teacher.getByLabel('Chapter title').fill('Electric circuits');
    await teacher.getByLabel('Chapter PDF').setInputFiles(fixture('chapter/electric-circuits.pdf'));
    await teacher
      .getByLabel('Teacher notes (optional)')
      .setInputFiles(fixture('chapter/electric-circuits-notes.md'));
    await teacher.getByRole('button', { name: 'Upload chapter' }).click();
    await expect(teacher.getByText('“Electric circuits” is ready.')).toBeVisible();
    await expectAccessible(teacher, 'upload');
  });

  const student = await context.newPage();
  await test.step('2. Teacher starts a session; captions appear on a second tab', async () => {
    await teacher.getByRole('link', { name: 'Start a session' }).click();
    await teacher.getByRole('button', { name: 'Start session' }).click();
    await expect(teacher).toHaveURL(/\/teacher\/session\/\d+$/);
    await expect(teacher.getByRole('img', { name: /^QR code that opens/ })).toBeVisible();
    const sessionId = teacher.url().split('/').pop() ?? '';

    await student.goto(`/classroom/${sessionId}`);
    await expect(student.locator('.captions')).toContainText('Good morning');
    await expect(teacher.getByText('1 student device connected')).toBeVisible();
    await expectAccessible(student, 'live captions');
    await expectAccessible(teacher, 'classroom');
  });

  await test.step('3. Transcript appears in the student’s chapter view', async () => {
    await expect(teacher.getByText('Session ended.')).toBeVisible({ timeout: 30_000 });
    await student.goto('/learn/1');
    // The live class skipped onboarding; the first chapter visit asks, and it can be skipped.
    await student.getByRole('button', { name: 'Skip for now' }).click();
    await student.getByRole('radio', { name: 'Captions and transcripts' }).check({ force: true });
    await expect(student.locator('.transcript')).toContainText('Good morning. Today we start');
    await expect(student.getByText('13 lines in total.')).toBeVisible();
  });

  await test.step('4. Two accessibility setups: screen reader + TTS, and captions/transcript', async () => {
    await student.getByRole('searchbox', { name: 'Search transcripts' }).fill('ohm');
    await expect(student.getByText(/of 13 lines match/)).toBeVisible();
    await expectAccessible(student, 'captions view');

    await student.getByRole('radio', { name: 'Listen' }).check({ force: true });
    await student.getByRole('button', { name: 'Turn on read aloud' }).click();
    const player = student.getByRole('group', { name: 'Read aloud' });
    await expect(player.getByRole('button', { name: 'Play' })).toBeFocused();
    await expectAccessible(student, 'listen view');
  });

  await test.step('5. Tutor answers from the chapter, with sources', async () => {
    await student.getByRole('textbox', { name: 'Your question' }).fill('Explain Ohm’s law');
    await student.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(student.getByText(/Searched \d+ passages → 3 used/)).toBeVisible();
    await expect(student.getByRole('group', { name: 'Answer style' })).toBeVisible();
    await expect(student.getByText('Cached · offline')).toBeVisible();
    await student.getByRole('button', { name: 'Show source, p. 2' }).first().click();
    const source = student.getByRole('region', { name: 'Source: Page 2' });
    await expect(source.locator('mark')).toContainText('V = IR');
    await expectAccessible(student, 'tutor + source view');
    await student.keyboard.press('Escape');
  });

  await test.step('6. Quiz, then the internet goes: lesson and quiz still work', async () => {
    // Make sure the service worker controls the page, as it would after a first visit.
    await student.evaluate(() => navigator.serviceWorker.ready);
    await student.reload();
    await student.goto('/learn/1/quiz');
    await student.getByRole('radio', { name: 'A flow of electric charge' }).check();
    await student.getByRole('button', { name: 'Check answer' }).click();
    await expect(student.locator('.status__title', { hasText: 'Correct.' })).toBeVisible();
    await expectAccessible(student, 'quiz');

    await context.setOffline(true);
    await student.goto('/learn/1');
    await expect(student.getByText(/Showing the copy saved on this device/)).toBeVisible();
    await student.goto('/learn/1/quiz?topic=Resistance');
    await expect(student.getByText('Offline: using the quiz saved on this device.')).toBeVisible();
    await student.getByRole('radio', { name: 'A long, thin wire' }).check();
    await student.getByRole('button', { name: 'Check answer' }).click();
    await expect(student.getByText('answer waiting to sync')).toBeVisible();

    await context.setOffline(false);
    await student.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(student.locator('.sync')).toHaveCount(0, { timeout: 30_000 });
  });

  await test.step('7. DiagramVoice: navigate a circuit; an unverified label is spoken as a warning', async () => {
    await student.goto('/learn/1/diagram/parallel-circuit');
    const canvas = student.getByRole('application');
    await canvas.focus();
    for (const key of ['ArrowUp', 'ArrowRight', 'ArrowRight']) await student.keyboard.press(key);
    await expect(student.locator('.diagram [role=status]')).toHaveText(
      /^Warning: this label has not been checked by a teacher\. Resistor R2/,
    );
    await expectAccessible(student, 'DiagramVoice');
  });

  await context.close();
});
