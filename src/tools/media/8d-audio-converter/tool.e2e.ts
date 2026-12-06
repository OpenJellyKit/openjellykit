import { expect, openTool, savedFile, test, type PageWatch } from '@e2e/support';

/** A 16-bit PCM WAV of a tone, built here so the test brings no file of its own. */
function toneWav(seconds: number, rate: number, channels: number): Buffer {
  const frames = Math.round(seconds * rate);
  const data = Buffer.alloc(frames * channels * 2);
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const value = Math.sin((2 * Math.PI * (220 + 110 * c) * i) / rate) * 9000;
      data.writeInt16LE(Math.round(value), (i * channels + c) * 2);
    }
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** What a saved WAV's header says. */
function wavFacts(bytes: Buffer) {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE');
  const channels = bytes.readUInt16LE(22);
  const bits = bytes.readUInt16LE(34);
  const at = bytes.indexOf(Buffer.from('data', 'ascii'), 12);
  return {
    channels,
    sampleRate: bytes.readUInt32LE(24),
    bits,
    frames: bytes.readUInt32LE(at + 4) / (channels * (bits / 8)),
  };
}

/**
 * Playwright's WebKit logs that it could not load the icons of its own media
 * controls when a player gets a blob: source. That is the test browser's
 * chrome, not this page; anything else still fails.
 */
function allowWebKitControlIcons(watch: PageWatch) {
  watch.allow(
    /Button failed to load, iconName = [\w-]+-placard/,
    "WebKit's own media-control icons, not the page",
  );
}

const RATE = 22_050;

test('turns a mono tone into stereo moving around the head', async ({ page, watch }) => {
  allowWebKitControlIcons(watch);
  await openTool(page, 'media/8d-audio-converter');
  await expect(
    page.getByText(/^Made for headphones\. This is stereo panning .* not surround sound/),
  ).toBeVisible();
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: toneWav(2, RATE, 1) });
  await expect(page.getByRole('button', { name: 'Make WAV' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByText(/The result is a 16-bit stereo WAV file/)).toBeVisible();

  await page.getByRole('button', { name: 'Preview 15 seconds' }).click();
  await expect(page.getByLabel('Play the preview')).toHaveAttribute('src', /^blob:/, {
    timeout: 60_000,
  });
  // The preview's arrival is announced, not only shown.
  await expect(
    page.getByRole('status').filter({ hasText: 'A preview of 0:00 to 0:02' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Make WAV' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download tone-8d.wav' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-8d.wav');
  // Always stereo; the default room (30) rings for 1.32 s after 15 ms.
  expect(wavFacts(bytes)).toEqual({
    channels: 2,
    sampleRate: RATE,
    bits: 16,
    frames: 2 * RATE + Math.round((1.32 + 0.015) * RATE),
  });
  watch.assertClean();
});

test('with no room it keeps the length exactly', async ({ page, watch }) => {
  allowWebKitControlIcons(watch);
  await openTool(page, 'media/8d-audio-converter');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: toneWav(2, RATE, 1) });
  await expect(page.getByRole('button', { name: 'Make WAV' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('slider', { name: 'Room' }).fill('0');
  await page.getByRole('button', { name: 'Make WAV' }).click();
  const { bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download tone-8d.wav' }).click({ timeout: 60_000 }),
  );
  expect(wavFacts(bytes)).toEqual({ channels: 2, sampleRate: RATE, bits: 16, frames: 2 * RATE });
  watch.assertClean();
});
