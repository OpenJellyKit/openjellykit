import { expect, makePng, makeWav, openTool, savedFile, test, watchPage } from '@e2e/support';

const FRAME = 417;

/** Silent MPEG-1 Layer III frames, 128 kbps, 44.1 kHz, mono. */
function silence(frames: number): Buffer {
  const out = Buffer.alloc(FRAME * frames);
  for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x90, 0xc4], i * FRAME);
  return out;
}

function syncsafe(n: number): number[] {
  return [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127];
}

/** An ID3v2.4 tag with a UTF-8 title and lyrics. */
function tag24(): Buffer {
  const frame = (id: string, body: Buffer) =>
    Buffer.concat([
      Buffer.from(id, 'latin1'),
      Buffer.from(syncsafe(body.length)),
      Buffer.from([0, 0]),
      body,
    ]);
  const title = frame('TIT2', Buffer.concat([Buffer.from([3]), Buffer.from('Old title', 'utf8')]));
  const lyrics = frame(
    'USLT',
    Buffer.concat([
      Buffer.from([3]),
      Buffer.from('eng', 'latin1'),
      Buffer.from([0]),
      Buffer.from('Words ♪', 'utf8'),
    ]),
  );
  const body = Buffer.concat([title, lyrics, Buffer.alloc(64)]);
  return Buffer.concat([
    Buffer.from('ID3', 'latin1'),
    Buffer.from([4, 0, 0, ...syncsafe(body.length)]),
    body,
  ]);
}

function tagLength(bytes: Buffer): number {
  expect(bytes.subarray(0, 3).toString('latin1')).toBe('ID3');
  return 10 + ((bytes[6]! << 21) | (bytes[7]! << 14) | (bytes[8]! << 7) | bytes[9]!);
}

test('edits the sample’s tags and saves the audio unchanged', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-tag-editor');
  await page.getByRole('button', { name: 'Try a sample MP3' }).click();
  const title = page.getByRole('textbox', { name: 'Title' });
  await expect(title).toHaveValue('Morning Static');
  await expect(page.getByRole('textbox', { name: 'Track' })).toHaveValue('3/9');
  await expect(page.getByText('Audio: MPEG-1 Layer III, 128 kbps, 44.1 kHz, mono')).toBeVisible();

  await title.fill('Ünïcødé 日本 🎵');
  const saved = await savedFile(page, () => page.getByRole('button', { name: 'Save MP3' }).click());
  expect(saved.name).toBe('sample-silence.mp3');
  const bytes = saved.bytes;
  expect(bytes[3]).toBe(3);
  const utf16 = Buffer.from('Ünïcødé 日本 🎵', 'utf16le');
  expect(bytes.includes(utf16)).toBe(true);
  expect(bytes.subarray(tagLength(bytes)).equals(silence(383))).toBe(true);
  await expect(page.getByText(/^Saved sample-silence\.mp3/)).toBeVisible();
  watch.assertClean();
});

test('keeps lyrics, replaces the cover and copies the audio byte for byte', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-tag-editor');
  const audio = silence(60);
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'song.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.concat([tag24(), audio]),
    });
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Old title');
  await expect(page.getByText('Lyrics (USLT)')).toBeVisible();
  await expect(page.getByText('No cover art')).toBeVisible();

  const cover = makePng(32, 32);
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: cover });
  await expect(page.getByRole('img', { name: 'Cover art for song.mp3' })).toBeVisible();

  const saved = await savedFile(page, () => page.getByRole('button', { name: 'Save MP3' }).click());
  const bytes = saved.bytes;
  const end = tagLength(bytes);
  const tag = bytes.subarray(0, end);
  expect(tag.includes(Buffer.from('APIC', 'latin1'))).toBe(true);
  expect(tag.includes(cover)).toBe(true);
  expect(tag.includes(Buffer.from('USLT', 'latin1'))).toBe(true);
  expect(bytes.subarray(end).equals(audio)).toBe(true);
  watch.assertClean();
});

test('refuses a WAV named as an MP3, and a cover that is not an image', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-tag-editor');
  await page
    .locator('input[type="file"]')
    .first()
    // Named as an MP3, so only its content gives it away.
    .setInputFiles({ name: 'tone.mp3', mimeType: 'audio/mpeg', buffer: makeWav(1) });
  await expect(page.getByText(/This is a WAV file, not an MP3/)).toBeVisible();

  await page.getByRole('button', { name: 'Try a sample MP3' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Morning Static');
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not a picture'),
    });
  await expect(page.getByText(/not a JPEG or PNG image/)).toBeVisible();
  watch.assertClean();
});

test('refuses WAV and FLAC files by their own names, saying what it edits', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-tag-editor');
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
  await expect(
    page.getByText('This is a WAV file, not an MP3. This tool edits the tags of MP3 files only.'),
  ).toBeVisible();
  const flac = Buffer.concat([Buffer.from('fLaC', 'latin1'), Buffer.alloc(2000)]);
  // Many systems give a FLAC file no type at all: only its name says what it is.
  await input.setInputFiles({ name: 'song.flac', mimeType: '', buffer: flac });
  await expect(
    page.getByText('This is a FLAC file, not an MP3. This tool edits the tags of MP3 files only.'),
  ).toBeVisible();
  watch.assertClean();
});
