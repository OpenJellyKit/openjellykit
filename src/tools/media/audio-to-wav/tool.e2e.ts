import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('converts to 24-bit stereo at a chosen rate', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-wav');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(2) });
  await page.getByText('24-bit', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Sample rate' }).selectOption('16000');
  await page.getByText('Stereo', { exact: true }).click();
  await page.getByRole('button', { name: 'Convert to WAV' }).click();

  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save tone-converted.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-converted.wav');
  expect(bytes.readUInt16LE(22)).toBe(2);
  expect(bytes.readUInt32LE(24)).toBe(16_000);
  expect(bytes.readUInt16LE(34)).toBe(24);
  expect(wavSeconds(bytes)).toBeCloseTo(2, 3);
  watch.assertClean();
});
