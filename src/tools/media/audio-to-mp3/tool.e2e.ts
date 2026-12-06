import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { expect, makeWav, openTool, savedFile, test, watchPage } from '@e2e/support';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

async function decodeMp3InPage(
  page: Page,
  bytes: Buffer,
): Promise<{ duration: number; channels: number }> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(data.buffer);
    return { duration: buffer.duration, channels: buffer.numberOfChannels };
  }, bytes.toString('base64'));
}

test('converts WAV to a valid 192 kbps CBR MP3 with default settings and decodes back cleanly', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-mp3');

  await expect(page.getByRole('radio', { name: 'Constant (CBR)' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Bitrate' })).toHaveValue('192');
  await expect(page.getByRole('radio', { name: 'Keep original' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Sample rate' })).toHaveValue('original');

  const wav = makeWav(2, 44_100);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav });
  await page.getByRole('button', { name: 'Convert to MP3' }).click();

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save tone.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone.mp3');
  expect(bytes.length).toBeLessThan(wav.length);

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(44_100);
  expect(stream!.channels).toBe(1);
  expect(stream!.bitrates).toEqual([192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    frames: stream!.frames,
    bytes: bytes.length,
    crcMatches: true,
    musicCrcMatches: true,
  });

  const decoded = await decodeMp3InPage(page, bytes);
  expect(decoded.channels).toBe(1);
  expect(Math.abs(decoded.duration - 2)).toBeLessThan(0.15);

  watch.assertClean();
});

test('supports VBR mode, stereo upmix and 48 kHz resampling', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-mp3');

  await page.getByText('Variable (VBR)', { exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'VBR quality' })).toHaveValue('2');
  await expect(page.getByRole('combobox', { name: 'Bitrate' })).toHaveCount(0);

  await page.getByText('Stereo', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Sample rate' }).selectOption('48000');

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'voice.wav', mimeType: 'audio/wav', buffer: makeWav(1.5, 8_000) });
  await page.getByRole('button', { name: 'Convert to MP3' }).click();

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save voice.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('voice.mp3');

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(48_000);
  expect(stream!.channels).toBe(2);
  expect(stream!.tag).toMatchObject({
    kind: 'Xing',
    frames: stream!.frames,
    bytes: bytes.length,
    crcMatches: true,
    musicCrcMatches: true,
  });

  watch.assertClean();
});

test('batch converts multiple files into a zip of valid MP3s', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-mp3');

  await page.locator('input[type="file"]').setInputFiles([
    { name: 'one.wav', mimeType: 'audio/wav', buffer: makeWav(0.8, 44_100) },
    { name: 'two.wav', mimeType: 'audio/wav', buffer: makeWav(0.6, 44_100) },
  ]);
  await page.getByRole('button', { name: 'Convert to MP3' }).click();

  await expect(page.getByRole('button', { name: 'Save one.mp3', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('button', { name: 'Save two.mp3', exact: true })).toBeVisible({
    timeout: 60_000,
  });

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: /Save all as ZIP/i }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('mp3-files.zip');
  const entries = unzipSync(bytes);
  expect(Object.keys(entries).sort()).toEqual(['one.mp3', 'two.mp3']);
  for (const data of Object.values(entries)) {
    const stream = readMp3Stream(data);
    expect(stream?.tag?.crcMatches).toBe(true);
    expect(stream?.tag?.musicCrcMatches).toBe(true);
  }

  watch.assertClean();
});
