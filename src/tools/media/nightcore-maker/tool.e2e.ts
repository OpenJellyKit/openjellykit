import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

/*
 * This route is a preset of media/audio-speed-changer, opened at 1.25×. The host has no browser
 * test of its own; this one proves the route's promise with the options untouched: the song comes
 * back 1.25 times shorter and 1.25 times higher (about 3.86 semitones).
 */

/** Frequency of a mono 16-bit PCM WAV's tone, from its rising zero crossings. */
function toneHz(wav: Buffer): number {
  const rate = wav.readUInt32LE(24);
  const dataAt = wav.indexOf(Buffer.from('data', 'ascii'), 12) + 8;
  let crossings = 0;
  let first = -1;
  let last = -1;
  for (let offset = dataAt + 2; offset + 1 < wav.length; offset += 2) {
    if (wav.readInt16LE(offset - 2) < 0 && wav.readInt16LE(offset) >= 0) {
      if (first < 0) first = offset;
      last = offset;
      crossings += 1;
    }
  }
  return ((crossings - 1) * rate) / ((last - first) / 2);
}

test('speeds a song up 1.25 times, pitch and all, without touching the options', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/nightcore-maker');
  await expect(page.getByRole('textbox', { name: 'Speed', exact: true })).toHaveValue('1.25');

  // Two seconds of a 440 Hz tone.
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: makeWav(2) });
  await page.getByRole('button', { name: 'Change speed' }).click();

  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save song-1.25x.wav', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('song-1.25x.wav');
  expect(bytes.readUInt16LE(34)).toBe(16);
  expect(wavSeconds(bytes)).toBeCloseTo(2 / 1.25, 3);
  // 440 Hz × 1.25 = 550 Hz.
  expect(toneHz(bytes)).toBeCloseTo(550, 0);
  watch.assertClean();
});
