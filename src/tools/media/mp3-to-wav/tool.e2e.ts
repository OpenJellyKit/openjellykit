import { expect, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';

/*
 * This route is a preset of media/audio-to-wav, opened at 16-bit and 44,100 Hz. The host's own
 * test converts a WAV at other settings; this one proves the route's promise: an MP3 in, a 16-bit
 * 44.1 kHz WAV out, untouched options.
 */

const FRAME_SAMPLES = 1152;
const MP3_RATE = 48_000;

/**
 * A valid MPEG-1 Layer III stream of silent mono frames at 48 kHz and 128 kbps, so that the WAV
 * must be resampled to reach 44.1 kHz. Each frame is a 4-byte header followed by side information
 * and main data that are all zero: no spectral data, which every decoder reads as silence.
 */
function silentMp3(seconds: number): { bytes: Buffer; frames: number } {
  const frames = Math.ceil((seconds * MP3_RATE) / FRAME_SAMPLES);
  const frameBytes = (144 * 128_000) / MP3_RATE; // 384, no padding at 48 kHz
  const frame = Buffer.alloc(frameBytes);
  // Sync, MPEG-1, Layer III, no CRC; 128 kbps, 48 kHz, no padding; mono.
  frame.set([0xff, 0xfb, 0x94, 0xc0]);
  return { bytes: Buffer.concat(Array.from({ length: frames }, () => frame)), frames };
}

test('turns an MP3 into a 16-bit, 44.1 kHz WAV without touching the options', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/mp3-to-wav');
  await expect(page.getByRole('radio', { name: '16-bit (CD quality)' })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Sample rate' })).toHaveValue('44100');

  const mp3 = silentMp3(2);
  // Ask this browser whether it can decode MP3 at all, rather than assume.
  const decodes = await page.evaluate(
    async (data) => {
      const Context = window.OfflineAudioContext as typeof OfflineAudioContext | undefined;
      if (!Context) return false;
      try {
        const buffer = await new Context(1, 1, 44_100).decodeAudioData(
          Uint8Array.from(data).buffer,
        );
        return buffer.length > 0;
      } catch {
        return false;
      }
    },
    [...mp3.bytes],
  );

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: mp3.bytes });
  await page.getByRole('button', { name: 'Convert to WAV' }).click();

  if (!decodes) {
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'This browser could not read the audio in this file.',
      { timeout: 60_000 },
    );
    watch.assertClean();
    return;
  }

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save song.wav', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('song.wav');
  expect(bytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
  expect(bytes.readUInt16LE(20), 'PCM').toBe(1);
  expect(bytes.readUInt16LE(22), 'a mono MP3 stays mono').toBe(1);
  expect(bytes.readUInt32LE(24)).toBe(44_100);
  expect(bytes.readUInt16LE(34)).toBe(16);
  // Decoders may drop or add up to a frame or two of priming; the length is otherwise kept.
  const source = (mp3.frames * FRAME_SAMPLES) / MP3_RATE;
  expect(Math.abs(wavSeconds(bytes) - source)).toBeLessThan(0.1);
  watch.assertClean();
});
