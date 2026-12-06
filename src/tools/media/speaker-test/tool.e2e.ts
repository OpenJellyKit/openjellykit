import type { Page } from '@playwright/test';
import { expect, openTool, stallAudioClock, test, watchPage } from '@e2e/support';

/*
 * The test machines may have no sound device. Pressing a test must start it and Stop must stop
 * it either way; where the browser gets no audio output the page says so in words. The second
 * test forces that case in every browser.
 */

const now = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

test('plays left, right and both, names the speaker, and stops on Stop or Escape', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/speaker-test');
  await expect(now(page, 'Nothing is playing.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
  await expect(page.getByText(/^Play a test to see how many channels/)).toBeVisible();
  // The advice to turn the volume down is on the page before anything can play.
  await expect(page.getByText(/^Turn your device’s volume down before you start/)).toBeVisible();

  await page.getByRole('button', { name: 'Left', exact: true }).click();
  await expect(now(page, 'Left speaker only')).toBeVisible();
  // Whatever this machine's output is, the page says what the browser reports about it.
  await expect(
    page.getByText(
      /^The browser (reports that this output takes (up to \d+ channels|1 channel: it is mono)|does not say how many channels)/,
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(now(page, 'Stopped.')).toBeVisible();

  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await expect(now(page, 'Right speaker only')).toBeVisible();
  await page.getByRole('button', { name: 'Both', exact: true }).click();
  await expect(now(page, 'Both speakers together')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(now(page, 'Stopped.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
  watch.assertClean();
});

test('with no audio output it says so, follows left and right on screen, and ends on time', async ({
  page,
}) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/speaker-test');
  await page.getByRole('button', { name: 'Left, then right' }).click();
  await expect(now(page, 'Left speaker only')).toBeVisible();
  await expect(
    now(page, /^No sound: this device is not giving the browser an audio output/),
  ).toBeVisible();
  await expect(now(page, 'Right speaker only')).toBeVisible({ timeout: 5_000 });
  await expect(now(page, 'Left speaker only')).toBeVisible({ timeout: 5_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(now(page, 'Stopped.')).toBeVisible();

  // The three beeps on one side end by themselves after 2.6 seconds.
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await expect(now(page, 'Right speaker only')).toBeVisible();
  await expect(now(page, 'Stopped.')).toBeVisible({ timeout: 10_000 });
  watch.assertClean();
});

test('warns before the sweep and shows it rising', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/speaker-test');
  await expect(page.getByText(/^The sweep ends with very high tones/)).toBeVisible();
  await page.getByRole('button', { name: 'Sweep 20 Hz to 20 kHz' }).click();
  await expect(now(page, /^Sweep on both speakers, rising from 20 Hz to [\d,]+ Hz$/)).toBeVisible();
  await expect(page.getByText(/^\d[\d,]* Hz$/)).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(now(page, 'Stopped.')).toBeVisible();
  watch.assertClean();
});

test('hiding the page stops the sound', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/speaker-test');
  await page.getByRole('button', { name: 'Left, then right' }).click();
  await expect(now(page, 'Left speaker only')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(now(page, 'Stopped.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
  watch.assertClean();
});

for (const [count, words] of [
  [
    1,
    /^The browser reports that this output takes 1 channel: it is mono\. Left and Right both play/,
  ],
  [6, /^The browser reports that this output takes up to 6 channels\. These tests are stereo/],
] as const) {
  test(`says what a test means on an output of ${count} channel${count > 1 ? 's' : ''}`, async ({
    page,
  }) => {
    const watch = watchPage(page);
    await stallAudioClock(page);
    await page.addInitScript((reported) => {
      if (typeof AudioDestinationNode === 'undefined') return;
      Object.defineProperty(AudioDestinationNode.prototype, 'maxChannelCount', {
        configurable: true,
        get: () => reported,
      });
    }, count);
    await openTool(page, 'media/speaker-test');
    await page.getByRole('button', { name: 'Left', exact: true }).click();
    await expect(now(page, 'Left speaker only')).toBeVisible();
    await expect(page.getByText(words)).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    watch.assertClean();
  });
}
