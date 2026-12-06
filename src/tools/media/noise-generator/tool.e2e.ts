import type { Page } from '@playwright/test';
import {
  expect,
  openTool,
  savedFile,
  stallAudioClock,
  test,
  watchPage,
  wavSeconds,
} from '@e2e/support';

const SILENT =
  'No sound: this device is not giving the browser an audio output, so the pink noise cannot be heard.';
const SILENT_FOR = `${SILENT} The timer still stops it after 5 min.`;

/*
 * A machine with no audio output (the Linux CI runner's Firefox) gives the page an audio clock
 * that never moves. There the tool says so instead of "Playing", and the timer keeps real time;
 * everywhere else it plays. The first test holds in both.
 */

test('plays, stops and saves a WAV of the chosen length', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/noise-generator');

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'pink noise' })).toHaveText(
    new RegExp(`^(Playing pink noise\\.|${escape(SILENT)})$`),
  );
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stopped.' })).toBeVisible();

  // The countdown ticks every second; it must not sit in the live region, or a
  // screen reader would read it out every second for as long as the timer runs.
  await page.getByRole('combobox', { name: 'Stop after' }).selectOption('5');
  await page.getByRole('button', { name: 'Play' }).click();
  const live = page.getByRole('status').filter({ hasText: 'pink noise' });
  const either = new RegExp(`^(Playing pink noise\\. Stops after 5 min\\.|${escape(SILENT_FOR)})$`);
  await expect(live).toHaveText(either);
  await expect(page.getByText(/^Stops in 4:5\d\.$/)).toBeVisible({ timeout: 15_000 });
  await expect(live).toHaveText(either);
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('combobox', { name: 'Stop after' }).selectOption('0');

  await page.getByRole('radio', { name: 'Pink' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Brown' })).toBeChecked();
  await page.getByRole('switch', { name: /Stereo/ }).uncheck();
  await page.getByRole('textbox', { name: 'File length' }).fill('2');
  await page.getByRole('button', { name: 'Make WAV file' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download brown-noise-2s.wav' }).click({ timeout: 30_000 }),
  );
  expect(name).toBe('brown-noise-2s.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(2, 3);
  // Mono, 16-bit, 48 kHz.
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(24)).toBe(48000);
  watch.assertClean();
});

test('counts down and stops on time when the device gives no audio output', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await page.clock.install();
  await openTool(page, 'media/noise-generator');

  await page.getByRole('combobox', { name: 'Stop after' }).selectOption('5');
  await page.getByRole('button', { name: 'Play' }).click();
  const live = page.getByRole('status').filter({ hasText: 'pink noise' });
  await expect(live).toHaveText(SILENT_FOR);
  await page.clock.runFor(10_000);
  // Real time also passes while a loaded machine runs the test, so the reading is a range.
  await expect(page.getByText(/^Stops in 4:[0-5]\d\.$/)).toBeVisible();
  // The countdown sits outside the live region, which names the timer once.
  await expect(live).toHaveText(SILENT_FOR);
  // From here only the test moves time: the noise plays until the countdown runs out, not before.
  const left = await pauseAndRead(page);
  await page.clock.runFor((left - 3) * 1000);
  await expect(live).toHaveText(SILENT_FOR);
  await page.clock.runFor(4_000);
  await expect(
    page.getByRole('status').filter({ hasText: 'The timer ran out, so the noise stopped.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.getByText(/^Stops in/)).toHaveCount(0);
  watch.assertClean();
});

test('returns to the audio clock when the output appears, without the countdown jumping', async ({
  page,
}) => {
  const watch = watchPage(page);
  await page.clock.install();
  // An audio clock the test switches on: stuck at 0 and suspended, then running from 50 s, as a
  // device that appears late would start from a reading unrelated to the time already shown.
  await page.addInitScript(() => {
    const scope = globalThis as typeof globalThis & {
      webkitAudioContext?: typeof AudioContext;
      fakeAudio?: { since: number | null };
    };
    const Context = scope.AudioContext ?? scope.webkitAudioContext;
    if (!Context) return;
    const fake = { since: null as number | null };
    scope.fakeAudio = fake;
    Object.defineProperty(Context.prototype, 'currentTime', {
      configurable: true,
      get: () => (fake.since === null ? 0 : 50 + (performance.now() - fake.since) / 1000),
    });
    Object.defineProperty(Context.prototype, 'state', {
      configurable: true,
      get: () => (fake.since === null ? 'suspended' : 'running'),
    });
    Context.prototype.resume = () => Promise.resolve();
  });
  await openTool(page, 'media/noise-generator');

  await page.getByRole('combobox', { name: 'Stop after' }).selectOption('5');
  await page.getByRole('button', { name: 'Play' }).click();
  const live = page.getByRole('status').filter({ hasText: 'pink noise' });
  await expect(live).toHaveText(SILENT_FOR);
  await page.clock.runFor(30_000);
  const stalled = await pauseAndRead(page);
  expect(stalled).toBeLessThan(275);

  await page.evaluate(() => {
    const scope = globalThis as typeof globalThis & { fakeAudio?: { since: number | null } };
    if (scope.fakeAudio) scope.fakeAudio.since = performance.now();
  });
  await page.clock.runFor(2_000);
  await expect(live).toHaveText('Playing pink noise. Stops after 5 min.');
  // Two seconds on, the countdown is two seconds lower (it shows whole seconds, read every 0.5 s).
  const back = await readCountdown(page);
  expect(stalled - back).toBeGreaterThanOrEqual(1);
  expect(stalled - back).toBeLessThanOrEqual(3);
  await page.clock.runFor(60_000);
  const later = await readCountdown(page);
  expect(back - later).toBeGreaterThanOrEqual(59);
  expect(back - later).toBeLessThanOrEqual(61);
  await page.clock.runFor((later - 3) * 1000);
  await expect(live).toHaveText('Playing pink noise. Stops after 5 min.');
  await page.clock.runFor(4_000);
  await expect(
    page.getByRole('status').filter({ hasText: 'The timer ran out, so the noise stopped.' }),
  ).toBeVisible();
  watch.assertClean();
});

/** Stops the page's clock where it is and returns the countdown it shows, in seconds. */
async function pauseAndRead(page: Page): Promise<number> {
  // Pausing jumps the clock forward to the given time, which must not have passed when it arrives.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
  return readCountdown(page);
}

/** The countdown shown, in whole seconds, once its half-second tick has caught up. */
async function readCountdown(page: Page): Promise<number> {
  await page.clock.runFor(600);
  const text = (await page.getByText(/^Stops in \d+:\d\d\.$/).textContent()) ?? '';
  const [, minutes, seconds] = /(\d+):(\d\d)/.exec(text) ?? [];
  return Number(minutes) * 60 + Number(seconds);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
