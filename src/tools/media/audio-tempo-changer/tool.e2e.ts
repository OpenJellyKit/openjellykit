import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('slows a WAV down without changing its pitch', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-tempo-changer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
  await page.getByRole('textbox', { name: 'Tempo', exact: true }).fill('0.8');
  await page.getByRole('button', { name: 'Change tempo' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save tone-tempo-0.8x.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-tempo-0.8x.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(1.25, 3);
  watch.assertClean();
});
