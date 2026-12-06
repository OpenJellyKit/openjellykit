import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

/**
 * Valid silent stereo AAC-LC raw frame (CPE with zero spectral data + END element) at 44.1 kHz,
 * paired with AudioSpecificConfig [0x12, 0x10] (AAC-LC, 44.1 kHz, 2ch). Decodes natively in
 * Chromium, WebKit and Firefox without relying on a WebCodecs AAC encoder.
 */
const SILENT_AAC_FRAME = new Uint8Array([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);
const AAC_LC_44100_STEREO_ASC = new Uint8Array([0x12, 0x10]);

function makeSilentM4a(seconds: number): Buffer {
  const sampleRate = 44_100;
  const frameSamples = 1024;
  const frameCount = Math.ceil((seconds * sampleRate) / frameSamples);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    fastStart: 'in-memory',
    audio: {
      codec: 'aac',
      numberOfChannels: 2,
      sampleRate,
    },
  });
  for (let i = 0; i < frameCount; i += 1) {
    const timestamp = Math.round((i * frameSamples * 1_000_000) / sampleRate);
    const duration = Math.round((frameSamples * 1_000_000) / sampleRate);
    muxer.addAudioChunkRaw(
      SILENT_AAC_FRAME,
      'key',
      timestamp,
      duration,
      i === 0
        ? {
            decoderConfig: {
              codec: 'mp4a.40.2',
              numberOfChannels: 2,
              sampleRate,
              description: AAC_LC_44100_STEREO_ASC,
            },
          }
        : undefined,
    );
  }
  muxer.finalize();
  return Buffer.from(target.buffer);
}

test('converts an M4A recording into a 192 kbps MP3 without touching the options', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/m4a-to-mp3');

  await expect(page.getByRole('radio', { name: 'Constant (CBR)' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Bitrate' })).toHaveValue('192');

  const m4a = makeSilentM4a(1.5);
  const decodes = await page.evaluate(async (base64) => {
    try {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(data.buffer);
      return buffer.length > 0;
    } catch {
      return false;
    }
  }, m4a.toString('base64'));

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'memo.m4a', mimeType: 'audio/mp4', buffer: m4a });
  await page.getByRole('button', { name: 'Convert to MP3' }).click();

  if (!decodes) {
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'This browser could not read the audio in this file.',
      { timeout: 60_000 },
    );
    watch.assertClean();
    return;
  }

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save memo.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('memo.mp3');

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(44_100);
  expect(stream!.channels).toBe(2);
  expect(stream!.bitrates).toEqual([192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    crcMatches: true,
    musicCrcMatches: true,
  });

  watch.assertClean();
});
