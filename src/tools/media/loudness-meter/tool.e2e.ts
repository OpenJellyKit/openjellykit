import { expect, makeWav, openTool, test, watchPage } from '@e2e/support';

test('measures a WAV and judges it against the targets', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/loudness-meter');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(5) });
  // The tone peaks at 12000 of 32768: -8.7 dBFS.
  await expect(page.getByText('-8.7 dBFS')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/LUFS integrated, .* LU range, true peak/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Short-term loudness of tone\.wav/ })).toBeVisible();
  await expect(page.getByRole('cell', { name: /EBU R128 broadcast/ })).toBeVisible();
  watch.assertClean();
});

test('offers a sample, and says when a file is not audio', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/loudness-meter');
  await page.getByRole('button', { name: 'Try a sample file' }).click();
  await expect(page.getByText(/LUFS integrated/)).toBeVisible({ timeout: 30_000 });

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') });
  await expect(page.getByRole('alert').filter({ hasText: /audio|format|decode/i })).toBeVisible({
    timeout: 30_000,
  });
  watch.assertClean();
});
