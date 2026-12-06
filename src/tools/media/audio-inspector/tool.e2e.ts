import { expect, makeWav, openTool, test, watchPage } from '@e2e/support';

test('reports a WAV’s details and levels and draws its waveform', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-inspector');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(2) });
  await expect(page.getByText('WAV with PCM, 0:02')).toBeVisible();
  await expect(page.getByText('8,000 Hz')).toBeVisible();
  await expect(page.getByText('128 kbps')).toBeVisible();
  // The tone peaks at 12000 of 32768: -8.7 dBFS.
  await expect(page.getByText('-8.7 dBFS')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('img', { name: /Waveform of tone\.wav/ })).toBeVisible();
  watch.assertClean();
});

test('offers a sample file, and says when a file is not audio', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-inspector');
  await page.getByRole('button', { name: 'Try a sample file' }).click();
  await expect(page.getByText('WAV with PCM, 0:03')).toBeVisible();
  await expect(page.getByText('Stereo', { exact: true }).first()).toBeVisible();

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') });
  await expect(
    page.getByText(/does not recognise the format|could not decode it as audio/),
  ).toBeVisible({
    timeout: 30_000,
  });
  watch.assertClean();
});
