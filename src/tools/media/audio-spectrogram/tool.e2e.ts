import { expect, makeWav, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('finds the strongest frequency of a file and saves the picture', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-spectrogram');
  // A 440 Hz sine at 8 kHz.
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(2) });
  await expect(page.getByText('Strongest frequency 440 Hz (A4)')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('img', { name: /Spectrogram of tone\.wav/ })).toBeVisible();

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(name).toBe('tone-spectrogram.png');
  expect(pngSize(bytes)).toEqual({ width: 1268, height: 516 });
  watch.assertClean();
});

test('offers a sample sound', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-spectrogram');
  await page.getByRole('button', { name: 'Try a sample sound' }).click();
  await expect(page.getByRole('img', { name: /Spectrogram of sample-sweep\.wav/ })).toBeVisible({
    timeout: 30_000,
  });
  watch.assertClean();
});
