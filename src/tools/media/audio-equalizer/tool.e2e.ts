import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('refuses a flat setting, then saves a preset', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-equalizer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });

  await page.getByRole('button', { name: 'Equalize' }).click();
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
    'Every band is set to 0 dB and no filter is on',
  );

  await page.getByRole('combobox', { name: 'Equalizer' }).selectOption('treble-cut');
  await page.getByRole('button', { name: 'Equalize' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save tone-eq.wav', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-eq.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(1, 3);
  watch.assertClean();
});
