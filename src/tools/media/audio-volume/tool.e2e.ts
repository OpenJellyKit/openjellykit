import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('stops before clipping, then saves a safe change', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-volume');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });

  // The tone peaks at 12000 of 32767, about -8.7 dBFS.
  const change = page.getByRole('textbox', { name: 'Change', exact: true });
  await change.fill('12');
  await page.getByRole('button', { name: 'Change volume' }).click();
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
    'Changing the volume by +12 dB would clip: the loudest peak would reach +3.3 dBFS',
  );
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
    'Use +8.7 dB or less',
  );

  await change.fill('6');
  await page.getByRole('button', { name: 'Change volume' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save tone-volume.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-volume.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(1, 3);
  let peak = 0;
  for (let offset = 44; offset < bytes.length; offset += 2) {
    peak = Math.max(peak, Math.abs(bytes.readInt16LE(offset)));
  }
  expect(peak).toBeGreaterThan(23_800);
  expect(peak).toBeLessThan(24_000);
  watch.assertClean();
});
