import type { Page } from '@playwright/test';
import { expect, makeWav, openTool, savedFile, test, watchPage } from '@e2e/support';

/** Whether this browser offers an Opus encoder through WebCodecs, asked as the tool asks. */
function canEncodeOpus(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    if (typeof AudioEncoder !== 'function') return false;
    try {
      const answer = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        sampleRate: 48_000,
        numberOfChannels: 2,
        bitrate: 64_000,
      });
      return answer.supported === true;
    } catch {
      return false;
    }
  });
}

type Decoded =
  | { ok: true; duration: number; channels: number; canPlay: string }
  | { ok: false; error: string; canPlay: string };

/** The browser decodes what the tool wrote, as any page playing it would. */
function decodeInPage(page: Page, bytes: Buffer, mime: string): Promise<Decoded> {
  return page.evaluate(
    async ({ base64, type }) => {
      const canPlay = document.createElement('audio').canPlayType(type);
      const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      try {
        const context = new OfflineAudioContext(1, 1, 48_000);
        const buffer = await context.decodeAudioData(data.buffer);
        return {
          ok: true as const,
          duration: buffer.duration,
          channels: buffer.numberOfChannels,
          canPlay,
        };
      } catch (error) {
        return { ok: false as const, error: String(error), canPlay };
      }
    },
    { base64: bytes.toString('base64'), type: mime },
  );
}

/** A 16-bit mono WAV: silence, then a 1 kHz tone at half scale from `onset` seconds to the end. */
function toneFrom(seconds: number, onset: number, sampleRate: number): Buffer {
  const samples = Math.round(seconds * sampleRate);
  const start = Math.round(onset * sampleRate);
  const data = Buffer.alloc(samples * 2);
  for (let index = start; index < samples; index += 1) {
    const phase = ((index - start) / sampleRate) * 2 * Math.PI * 1000;
    data.writeInt16LE(Math.round(Math.sin(phase) * 16_384), index * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** The decoded length, and where the sound first rises above a fifth of full scale, in seconds. */
function onsetInPage(page: Page, bytes: Buffer): Promise<{ duration: number; onset: number }> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const buffer = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(data.buffer);
    const samples = buffer.getChannelData(0);
    const first = samples.findIndex((value) => Math.abs(value) > 0.2);
    return { duration: buffer.duration, onset: first / buffer.sampleRate };
  }, bytes.toString('base64'));
}

/** The same Ogg file with its last page claiming `seconds` of audio (CRC recomputed). */
function claimLength(file: Buffer, seconds: number): Buffer {
  const out = Buffer.from(file);
  const last = out.lastIndexOf('OggS');
  out.writeBigUInt64LE(BigInt(Math.round(seconds * 48_000)), last + 6);
  out.writeUInt32LE(0, last + 22);
  let crc = 0;
  for (const byte of out.subarray(last)) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit += 1)
      crc = (crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1) >>> 0;
  }
  out.writeUInt32LE(crc >>> 0, last + 22);
  return out;
}

async function convert(
  page: Page,
  input: { name: string; buffer: Buffer },
  choose: (page: Page) => Promise<void>,
  download: string,
) {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: input.name, mimeType: 'audio/wav', buffer: input.buffer });
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByText(/kHz/)).toBeVisible();
  await choose(page);
  await page.getByRole('button', { name: 'Convert to Opus' }).click();
  return savedFile(page, () =>
    page.getByRole('button', { name: `Save ${download}`, exact: true }).click({ timeout: 60_000 }),
  );
}

test('makes an .opus file that plays for as long as the source', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-opus');
  if (!(await canEncodeOpus(page))) {
    await expect(page.getByText('This browser cannot encode Opus', { exact: false })).toBeVisible();
    return;
  }
  // 44.1 kHz is not a rate Opus takes, so the tool resamples and says so.
  const wav = makeWav(2, 44_100);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav });
  await expect(page.getByText('resampled to 48 kHz for Opus', { exact: false })).toBeVisible();
  await page.getByText('Stereo', { exact: true }).click();
  await page.getByRole('button', { name: 'Convert to Opus' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save tone.opus', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone.opus');
  expect(bytes.subarray(0, 4).toString('ascii')).toBe('OggS');
  expect(bytes.subarray(28, 36).toString('ascii')).toBe('OpusHead');
  expect(bytes[37]).toBe(2); // channels
  expect(bytes.readUInt32LE(40)).toBe(44_100); // the source's rate, for information
  // 2 s at 96 kbps is about 24 KB, against 176 KB of WAV.
  expect(bytes.length).toBeLessThan(40_000);

  const decoded = await decodeInPage(page, bytes, 'audio/ogg; codecs=opus');
  if (decoded.ok) {
    expect(decoded.channels).toBe(2);
    // Ogg trims the encoder's delay and padding: within a millisecond of the source.
    expect(Math.abs(decoded.duration - 2)).toBeLessThan(0.002);
  } else {
    // Only a browser with no Opus decoder at all may fail to read it.
    expect(decoded.canPlay, decoded.error).toBe('');
  }
  watch.assertClean();
});

const SPEECH = '32';
const MUSIC = '96';

test('makes a mono WebM file at a speech bit rate', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-opus');
  if (!(await canEncodeOpus(page))) {
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'voice.wav', mimeType: 'audio/wav', buffer: makeWav(1) });
    await page.getByRole('button', { name: 'Convert to Opus' }).click();
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'This browser cannot encode Opus',
    );
    return;
  }
  const webmAt = (bitrate: string) =>
    convert(
      page,
      { name: 'voice.wav', buffer: makeWav(1.5) },
      async () => {
        await page.getByRole('combobox', { name: 'Bit rate' }).selectOption(bitrate);
        await page.getByText('Mono', { exact: true }).click();
        await page.getByText('WebM (.webm)', { exact: true }).click();
      },
      'voice.webm',
    );
  const { name, bytes } = await webmAt(SPEECH);
  expect(name).toBe('voice.webm');
  expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  // The same audio at the default 96 kbps, in the same browser: 64 kbps more for 1.5 s is 12 000
  // bytes more Opus. The muxer adds the same 9.2 KB to both, so the difference is all payload.
  // Measured (32 / 96 kbps, whole file): Chromium 15 522 / 27 784, WebKit 16 389 / 30 966,
  // Firefox 20 366 / 36 354 (its encoder overshoots both on a pure tone). Half the nominal
  // difference is the bar: a bit rate that was not applied leaves the two files the same size.
  await openTool(page, 'media/audio-to-opus');
  const higher = await webmAt(MUSIC);
  expect(higher.bytes.length - bytes.length).toBeGreaterThan(6000);

  const decoded = await decodeInPage(page, bytes, 'audio/webm; codecs=opus');
  if (decoded.ok) {
    expect(decoded.channels).toBe(1);
    // WebM cannot trim the encoder's delay or the last frame's padding: up to two frames over.
    expect(decoded.duration).toBeGreaterThan(1.5 - 0.001);
    expect(decoded.duration).toBeLessThan(1.5 + 0.041);
  } else {
    expect(decoded.canPlay, decoded.error).toBe('');
  }
  watch.assertClean();
});

test('keeps a 16 kHz recording in time and to the millisecond', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-opus');
  if (!(await canEncodeOpus(page))) {
    await expect(page.getByText('This browser cannot encode Opus', { exact: false })).toBeVisible();
    return;
  }
  // 1.99 s is not a whole number of 20 ms frames: the end must be trimmed inside the last packet.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'click.wav',
    mimeType: 'audio/wav',
    buffer: toneFrom(1.99, 0.5, 16_000),
  });
  await expect(
    page.getByText('16 kHz, resampled to 48 kHz for Opus', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Convert to Opus' }).click();
  const { bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save click.opus', exact: true }).click({ timeout: 60_000 }),
  );
  expect(bytes[37]).toBe(1);
  expect(bytes.readUInt32LE(40)).toBe(16_000);
  if ((await decodeInPage(page, bytes, 'audio/ogg; codecs=opus')).ok) {
    const { duration, onset } = await onsetInPage(page, bytes);
    expect(Math.abs(duration - 1.99)).toBeLessThan(0.002);
    // The pre-skip the file declares must be the encoder's delay in 48 kHz samples, or the
    // tone would start late (or early) by the difference.
    expect(Math.abs(onset - 0.5)).toBeLessThan(0.0015);
  }
  watch.assertClean();
});

test('refuses audio over the length limit before decoding it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audio-to-opus');
  if (!(await canEncodeOpus(page))) return;
  const short = await convert(
    page,
    { name: 'blip.wav', buffer: makeWav(0.3) },
    async () => {},
    'blip.opus',
  );
  const long = claimLength(short.bytes, 3 * 3600);
  // The length is known before decoding only where the browser reads it from the metadata, as the
  // tool asks it to (Chromium and Firefox take the last page's position; WebKit may not).
  const reported = await page.evaluate(
    (base64) =>
      new Promise<number>((resolve) => {
        const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const media = document.createElement('audio');
        media.preload = 'metadata';
        media.onloadedmetadata = () => resolve(media.duration);
        media.onerror = () => resolve(Number.NaN);
        setTimeout(() => resolve(Number.NaN), 5000);
        media.src = URL.createObjectURL(new Blob([data], { type: 'audio/ogg' }));
      }),
    long.toString('base64'),
  );
  await openTool(page, 'media/audio-to-opus');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'long.opus', mimeType: 'audio/ogg', buffer: long });
  await expect(page.getByRole('region', { name: 'Files (1)' }).getByText(/kHz/)).toBeVisible();
  await page.getByRole('button', { name: 'Convert to Opus' }).click();
  if (Number.isFinite(reported) && reported > 3600) {
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'too long',
    );
  } else {
    // Unknown up front: decoded, it is the 0.3 s it really holds, well within the limit.
    await expect(
      page.getByRole('button', { name: 'Save long-converted.opus', exact: true }),
    ).toBeVisible({
      timeout: 60_000,
    });
  }
  watch.assertClean();
});
