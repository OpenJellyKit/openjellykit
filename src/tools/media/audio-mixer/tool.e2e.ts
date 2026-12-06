import { expect, makeWav, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

/** A stereo 16-bit WAV: a 330 Hz tone on the left, silence on the right. */
function stereoWav(seconds: number, sampleRate: number): Buffer {
  const frames = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(frames * 4);
  for (let index = 0; index < frames; index += 1) {
    const value = Math.round(Math.sin((index / sampleRate) * 2 * Math.PI * 330) * 8000);
    data.writeInt16LE(value, index * 4);
    data.writeInt16LE(0, index * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test('mixes a mono and a stereo track with an offset into one WAV', async ({ page }) => {
  const watch = watchPage(page);
  watch.allow(
    /Button failed to load, iconName = [\w-]+-placard/,
    'Playwright WebKit fails to load its own media-control placard icons for blob: audio',
  );
  await openTool(page, 'media/audio-mixer');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) },
    { name: 'left.wav', mimeType: 'audio/wav', buffer: stereoWav(0.5, 16_000) },
  ]);
  await expect(page.getByRole('heading', { name: 'Track 2: left.wav' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Track 2 starts at' }).fill('0.75');
  // The text equivalent of the timeline.
  await expect(page.getByText('Track 2: 0:00.75 to 0:01.25')).toBeVisible();

  await page.getByRole('button', { name: 'Mix tracks' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download mix.wav' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('mix.wav');
  expect(bytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
  // Stereo, because one track is stereo; the mono track is centred.
  expect(bytes.readUInt16LE(22)).toBe(2);
  // The higher of the two rates.
  expect(bytes.readUInt32LE(24)).toBe(16_000);
  // The latest end: 0.75 s + 0.5 s.
  expect(wavSeconds(bytes)).toBeCloseTo(1.25, 4);
  await expect(page.getByRole('region', { name: 'Mix' }).locator('audio')).toBeAttached();
  watch.assertClean();
});

test('names a file that cannot be decoded and keeps the other tracks', async ({ page }) => {
  await openTool(page, 'media/audio-mixer');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(0.5) },
    { name: 'broken.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not audio at all') },
  ]);
  const alert = page.getByRole('alert').filter({ hasText: '“broken.mp3” could not be added.' });
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await expect(alert).toContainText('could not read the audio in this file');
  await expect(page.getByRole('heading', { name: 'Track 1: tone.wav' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /broken\.mp3/ })).toHaveCount(0);
});

test('keeps the keyboard focus on the list after moving and removing tracks', async ({ page }) => {
  await openTool(page, 'media/audio-mixer');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'one.wav', mimeType: 'audio/wav', buffer: makeWav(0.5) },
    { name: 'two.wav', mimeType: 'audio/wav', buffer: makeWav(0.5) },
  ]);
  await expect(page.getByRole('heading', { name: 'Track 2: two.wav' })).toBeVisible();

  await page.getByRole('button', { name: 'Move track 1 (one.wav) down' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Track 2: one.wav' })).toBeVisible();
  // At the bottom now, so its own "up" button holds the focus.
  await expect(page.getByRole('button', { name: 'Move track 2 (one.wav) up' })).toBeFocused();

  await page.getByRole('button', { name: 'Remove track 1 (two.wav)' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '1 track' })).toBeFocused();

  // The last track gone, the focus goes to where files are added, not to the page itself.
  await page.getByRole('button', { name: 'Remove track 1 (one.wav)' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('No tracks yet')).toBeVisible();
  await expect(page.locator('input[type="file"]')).toBeFocused();

  // The same after removing every track at once.
  await page.getByRole('button', { name: 'Try sample tracks' }).click();
  await page.getByRole('button', { name: 'Remove all tracks' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('No tracks yet')).toBeVisible();
  await expect(page.locator('input[type="file"]')).toBeFocused();
});
