import type { Page } from '@playwright/test';
import { captureChoice, expect, openTool, test, watchPage } from '@e2e/support';

/*
 * The test browsers have no microphone, so getUserMedia is replaced before
 * the page loads: with a refusal, or with a sine of amplitude 0.5 made by
 * Web Audio, whose RMS is −9.03 dBFS and whose peak is −6.02 dBFS.
 */
async function fakeMicrophone(page: Page, mode: 'tone' | 'denied') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    // Replaced on the prototype, so every route to mediaDevices sees the fake.
    MediaDevices.prototype.getUserMedia = () => {
      if (wanted === 'denied') {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
      const Context = window.AudioContext ?? scope.webkitAudioContext;
      const context = new Context();
      const tone = context.createOscillator();
      tone.frequency.value = 440;
      const gain = context.createGain();
      gain.gain.value = 0.5;
      const destination = context.createMediaStreamDestination();
      tone.connect(gain).connect(destination);
      tone.start();
      void context.resume().catch(() => {});
      return Promise.resolve(destination.stream);
    };
  }, mode);
}

/*
 * A headless browser may never start an audio clock (Firefox here does not):
 * every analyser then reads silence, and the tool says so. The test asks the
 * browser and expects readings where its audio runs, that notice where not.
 */
async function audioRuns(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
    const Context = window.AudioContext ?? scope.webkitAudioContext;
    const context = new Context();
    await Promise.race([
      context.resume().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    const running = context.state === 'running';
    void context.close().catch(() => {});
    return running;
  });
}

const noSound = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'No sound is reaching the page' });
const startMeasuring = (page: Page) => page.getByRole('button', { name: 'Start measuring' });
const offered = (page: Page) => captureChoice(page, startMeasuring(page), ['userMedia']);

test('explains a refused microphone', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'denied');
  await openTool(page, 'media/sound-level-meter');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await expect(page.getByText(/not calibrated sound pressure/).first()).toBeVisible();
  await startMeasuring(page).click();
  const alert = page.getByRole('alert').filter({ hasText: 'not allowed to use the microphone' });
  await expect(alert).toBeVisible();
  watch.assertClean();
});

test('measures a known tone in dBFS, holds its peak and graphs it', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone');
  await openTool(page, 'media/sound-level-meter');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await startMeasuring(page).click();

  const meter = page.getByRole('meter', { name: 'Level now, in dBFS' });
  if (!(await audioRuns(page))) {
    await expect(noSound(page)).toBeVisible({ timeout: 10_000 });
    await expect(meter).toHaveAttribute('aria-valuetext', 'Silent');
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(noSound(page)).toHaveCount(0);
    watch.assertClean();
    return;
  }
  await expect(meter).toHaveAttribute('aria-valuetext', /^−(8\.\d|9\.\d|10\.0) dBFS$/, {
    timeout: 10_000,
  });
  await expect(page.getByText(/^−(5\.9|6\.0|6\.1) dBFS$/).first()).toBeVisible();
  await expect(page.getByRole('img', { name: /^Level over the last \d+ seconds?: / })).toBeVisible({
    timeout: 5_000,
  });
  await expect(noSound(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(startMeasuring(page)).toBeVisible();
  // The session's figures stay on screen after stopping.
  await expect(meter).toHaveAttribute('aria-valuetext', /dBFS$/);
  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect(page.getByText('The meter is not listening')).toBeVisible();
  watch.assertClean();
});
