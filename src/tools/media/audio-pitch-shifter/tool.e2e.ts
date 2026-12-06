import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

test('shifts the pitch of a WAV and keeps its length', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-pitch-shifter');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
  await page.getByRole('textbox', { name: 'Semitones', exact: true }).fill('-3');
  await page.getByRole('button', { name: 'Change pitch' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save tone-pitch-3.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-pitch-3.wav');
  expect(wavSeconds(bytes)).toBeCloseTo(1, 3);
  watch.assertClean();
});
