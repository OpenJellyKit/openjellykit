import { expect, makeWav, openTool, test, watchPage } from '@e2e/support';

test('finds the tempo of the sample and compares taps with it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/bpm-detector');
  await page.getByRole('button', { name: 'Try a sample file' }).click();
  await expect(page.getByText('About 124 BPM.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('62.0 BPM')).toBeVisible();

  const pad = page.getByRole('button', { name: /^Tap in time/ });
  await pad.click();
  await expect(page.getByText('Keep tapping…')).toBeVisible();
  await pad.click();
  await expect(page.getByText(/^You tapped/)).toBeVisible();

  await page.getByLabel('Tempo range').selectOption('60-120');
  await expect(page.getByText('About 62 BPM.')).toBeVisible();
  watch.assertClean();
});

test('says when a steady tone has no beat', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/bpm-detector');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(8) });
  await expect(page.getByText(/No repeating beat was found/)).toBeVisible({ timeout: 30_000 });
  watch.assertClean();
});
