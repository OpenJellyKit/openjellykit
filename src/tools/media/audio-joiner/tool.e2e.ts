import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('joins two WAV files with a gap between them', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-joiner');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'one.wav', mimeType: 'audio/wav', buffer: makeWav(1) },
    { name: 'two.wav', mimeType: 'audio/wav', buffer: makeWav(0.5, 16_000) },
  ]);
  await page.getByRole('radio', { name: 'Silence' }).check({ force: true });
  await page.getByRole('textbox', { name: 'Length', exact: true }).fill('0.25');
  await page.getByRole('button', { name: 'Join files' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download joined.wav' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('joined.wav');
  // Resampled to 16 kHz, the higher of the two rates.
  expect(bytes.readUInt32LE(24)).toBe(16_000);
  expect(wavSeconds(bytes)).toBeCloseTo(1.75, 3);
  watch.assertClean();
});
