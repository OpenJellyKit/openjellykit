import type { Page } from '@playwright/test';
import { expect, openTool, stallAudioClock, test, watchPage } from '@e2e/support';

/*
 * The test machines may have no sound device, so the tests make every browser behave as one with
 * no audio output: the tool then says so in words, and the answers work the same.
 */

const status = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

test('plays a tone only on a press, takes answers by keyboard and shows the range heard', async ({
  page,
}) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/hearing-test');
  await expect(page.getByText('Tone 7 of 22: 1,000 Hz')).toBeVisible();
  await expect(status(page, 'No answers yet. Play the first tone to begin.')).toBeAttached();
  await expect(page.getByRole('button', { name: 'I hear it' })).toBeDisabled();
  await expect(
    page.getByText(/^Turn your device’s volume down before the first tone/),
  ).toBeVisible();

  const play = page.getByRole('button', { name: 'Play tone' });
  await play.focus();
  await page.keyboard.press('Enter');
  await expect(status(page, 'Playing 1,000 Hz.')).toBeVisible();
  await expect(
    status(page, /^No sound: this device is not giving the browser an audio output/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(status(page, 'Played 1,000 Hz. Did you hear it?')).toBeVisible();

  await page.getByRole('button', { name: 'I do not hear it' }).press('Enter');
  await expect(status(page, '1,000 Hz: Not heard.')).toBeVisible();
  await expect(page.getByText('Tone 8 of 22: 2,000 Hz')).toBeVisible();

  await play.click();
  await page.keyboard.press('Escape');
  await expect(status(page, 'Played 2,000 Hz. Did you hear it?')).toBeVisible();
  await page.getByRole('button', { name: 'I hear it' }).press('Space');
  await expect(page.getByText('Tone 9 of 22: 4,000 Hz')).toBeVisible();

  // Jump to a high tone: the page warns before it plays.
  await page.getByRole('button', { name: 'Test 15,000 Hz' }).click();
  await expect(page.getByText('Tone 17 of 22: 15,000 Hz')).toBeVisible();
  await expect(page.getByText(/^High tone\. Do not turn the volume up/)).toBeVisible();
  await play.click();
  await page.getByRole('button', { name: 'I hear it' }).click();

  await expect(
    status(
      page,
      'You heard tones from 2,000 Hz to 15,000 Hz on this device, at this volume (3 of 22 tones answered).',
    ),
  ).toBeAttached();
  await expect(page.getByRole('row', { name: '1,000 Hz Not heard' })).toBeVisible();
  await expect(page.getByRole('row', { name: '15,000 Hz Heard' })).toBeVisible();

  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(status(page, 'No answers yet. Play the first tone to begin.')).toBeAttached();
  await expect(page.getByText('Tone 7 of 22: 1,000 Hz')).toBeVisible();
  watch.assertClean();
});

test('leaves out tones the output’s sample rate cannot carry, and says so', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await page.addInitScript(() => {
    const scope = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const Context = scope.AudioContext ?? scope.webkitAudioContext;
    if (!Context) return;
    const proto = Object.getPrototypeOf(Context.prototype) as object;
    Object.defineProperty(proto, 'sampleRate', { configurable: true, get: () => 32_000 });
  });
  await openTool(page, 'media/hearing-test');
  await page.getByRole('button', { name: 'Test 20,000 Hz' }).click();
  await page.getByRole('button', { name: 'Play tone' }).click();
  await expect(
    page.getByText(
      'This output runs at 32,000 samples a second, so it cannot carry tones at or above 16,000 Hz. Left out: 16,000 Hz, 17,000 Hz, 18,000 Hz, 19,000 Hz, 20,000 Hz.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test 20,000 Hz' })).toHaveCount(0);
  await expect(status(page, 'Playing 15,000 Hz.')).toBeVisible();
  await expect(page.getByText('Tone 17 of 17: 15,000 Hz')).toBeVisible();
  watch.assertClean();
});

test('hiding the page stops the tone', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/hearing-test');
  await page.getByRole('button', { name: 'Play tone' }).click();
  await expect(status(page, /^Playing /)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(status(page, /^Played .* Did you hear it\?$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
  watch.assertClean();
});
