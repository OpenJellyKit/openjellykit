import { expect, makeWav, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('draws a file’s waveform and saves it as PNG and SVG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-waveform-image');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
  await expect(page.getByRole('img', { name: 'Waveform of tone.wav, 0:01 long' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Width', exact: true }).fill('600');
  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(png.name).toBe('tone-waveform.png');
  expect(pngSize(png.bytes)).toEqual({ width: 600, height: 240 });

  await page.getByRole('radio', { name: 'SVG' }).check({ force: true });
  const svg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SVG' }).click(),
  );
  expect(svg.name).toBe('tone-waveform.svg');
  expect(svg.bytes.toString('utf8')).toContain('width="600" height="240"');
  watch.assertClean();
});

test('offers a sample sound', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-waveform-image');
  await page.getByRole('button', { name: 'Try a sample sound' }).click();
  await expect(page.getByRole('img', { name: /Waveform of sample\.wav/ })).toBeVisible();
  watch.assertClean();
});
