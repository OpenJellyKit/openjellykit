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
  'No sound: this device is not giving the browser an audio output. The beat is shown at 120 BPM in 4/4.';

/*
 * A machine with no audio output (the Linux CI runner's Firefox) gives the page an audio clock
 * that never moves. There the tool says so instead of "Playing", and keeps the beat in real
 * time; everywhere else it plays. This test holds in both.
 */

test('ticks through the bar, follows taps and saves a click track', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/metronome');

  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('status').filter({ hasText: '120 BPM in 4/4.' })).toHaveText(
    /^(Playing at 120 BPM in 4\/4\.|No sound: .+ The beat is shown at 120 BPM in 4\/4\.)$/,
  );
  await expect(page.getByRole('img', { name: /^Beat [1-4] of 4$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stopped.' })).toBeVisible();

  const tap = page.getByRole('button', { name: 'Tap tempo' });
  await tap.click();
  await tap.click();
  await tap.click();
  const tapped = page.getByRole('status').filter({ hasText: /^Tapped tempo: \d+ BPM\.$/ });
  await expect(tapped).toBeVisible();
  const bpm = /(\d+)/.exec((await tapped.textContent()) ?? '')?.[1];
  await expect(page.getByRole('textbox', { name: 'Tempo' })).toHaveValue(bpm ?? 'missing');

  await page.getByRole('textbox', { name: 'Tempo' }).fill('60');
  await page.getByRole('textbox', { name: 'Bars in the file' }).fill('1');
  await page.getByRole('button', { name: 'Make WAV file' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Download click-track-60bpm-4-4.wav' })
      .click({ timeout: 30_000 }),
  );
  expect(name).toBe('click-track-60bpm-4-4.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(4, 3);
  watch.assertClean();
});

test('keeps the beat on screen when the device gives no audio output', async ({ page }) => {
  const watch = watchPage(page);
  await stallAudioClock(page);
  await openTool(page, 'media/metronome');

  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('status').filter({ hasText: SILENT })).toHaveText(SILENT);
  // The beat moves on from the monotonic clock: two different beats are shown in turn.
  const shown = page.getByRole('img', { name: /^Beat [1-4] of 4$/ });
  await expect(shown).toBeVisible();
  const first = await shown.getAttribute('aria-label');
  await expect(shown).not.toHaveAttribute('aria-label', first ?? '');
  // At 120 BPM a bar is 2 s: the beat comes round again.
  await expect(shown).toHaveAttribute('aria-label', first ?? '', { timeout: 5_000 });

  // Tap tempo works as ever, and a new tempo is shown at once.
  await page.getByRole('textbox', { name: 'Tempo' }).fill('90');
  await expect(page.getByRole('status').filter({ hasText: 'No sound' })).toHaveText(
    'No sound: this device is not giving the browser an audio output. The beat is shown at 90 BPM in 4/4.',
  );
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stopped.' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Beats' })).toBeVisible();
  const tap = page.getByRole('button', { name: 'Tap tempo' });
  await tap.press('Enter');
  await tap.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: /^Tapped tempo: \d+ BPM\.$/ }),
  ).toBeVisible();
  watch.assertClean();
});
