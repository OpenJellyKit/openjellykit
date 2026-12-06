import type { Page } from '@playwright/test';
import { captureChoice, expect, openTool, savedFile, test, type PageWatch } from '@e2e/support';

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
const recordButton = (page: Page) => page.getByRole('button', { name: 'Record', exact: true });
const offered = (page: Page) => captureChoice(page, recordButton(page), ['userMedia', 'recording']);

async function upload(page: Page) {
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: toneWav(2, RATE, 1) });
  await expect(page.getByRole('button', { name: 'Make WAV' })).toBeEnabled({ timeout: 30_000 });
}

test('previews and saves a deep voice as a WAV of the same length', async ({ page, watch }) => {
  allowWebKitControlIcons(watch);
  await openTool(page, 'media/voice-changer');
  await offered(page);
  await upload(page);
  await expect(page.getByText('The result is a 16-bit WAV file, 0:02 long')).toBeVisible();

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
    page.getByRole('button', { name: 'Download tone-deep.wav' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('tone-deep.wav');
  // Deep keeps the length exactly, and a mono file stays mono.
  expect(wavFacts(bytes)).toEqual({ channels: 1, sampleRate: RATE, bits: 16, frames: 2 * RATE });
  watch.assertClean();
});

test('the big hall voice makes stereo with its reverb tail', async ({ page, watch }) => {
  allowWebKitControlIcons(watch);
  await openTool(page, 'media/voice-changer');
  await offered(page);
  await upload(page);
  await page.getByRole('combobox', { name: 'Voice', exact: true }).selectOption('hall');
  await page.getByRole('button', { name: 'Make WAV' }).click();
  const { bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download tone-hall.wav' }).click({ timeout: 60_000 }),
  );
  // At strength 50 the hall rings for 3 s after a 20 ms pre-delay.
  expect(wavFacts(bytes)).toEqual({
    channels: 2,
    sampleRate: RATE,
    bits: 16,
    frames: 2 * RATE + Math.round(3.02 * RATE),
  });
  watch.assertClean();
});

test('without a microphone it says so in words, and a file still works', async ({
  page,
  watch,
}) => {
  // The test machines have no microphone; make every engine answer the same way.
  await page.addInitScript(() => {
    if (typeof MediaDevices !== 'function') return;
    MediaDevices.prototype.getUserMedia = () =>
      Promise.reject(new DOMException('Requested device not found', 'NotFoundError'));
  });
  await openTool(page, 'media/voice-changer');
  if (await offered(page)) {
    const record = recordButton(page);
    await record.click();
    const alert = page.getByRole('alert').filter({ hasText: 'No microphone was found.' });
    await expect(alert).toBeVisible();
    await expect(record).toBeEnabled();
  }
  await upload(page);
  await expect(page.getByRole('button', { name: 'Preview 15 seconds' })).toBeEnabled();
  watch.assertClean();
});

test('records from a microphone, announces it once, closes the microphone and loads the take', async ({
  page,
  watch,
}) => {
  allowWebKitControlIcons(watch);
  // The test machines have no microphone: hand the page a generated tone as one, and keep the
  // stream so the test can see whether the page closed it.
  await page.addInitScript(() => {
    if (typeof MediaDevices !== 'function') return;
    MediaDevices.prototype.getUserMedia = async () => {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      (window as unknown as { testStream: MediaStream }).testStream = destination.stream;
      return destination.stream;
    };
  });
  await openTool(page, 'media/voice-changer');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await recordButton(page).click();
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await expect(stop).toBeVisible();
  // The live region says "Recording" once; the running clock is a timer, which is not read out
  // every second.
  await expect(page.getByRole('status').filter({ hasText: 'Recording' })).toHaveText('Recording');
  await expect(page.getByRole('timer')).toHaveText(/^0:0\d$/);
  await expect(page.getByRole('timer')).toHaveText(/^0:0[1-9]$/, { timeout: 10_000 });
  await stop.click();
  await expect(page.getByRole('button', { name: 'Make WAV' })).toBeEnabled({ timeout: 30_000 });
  const tracks = await page.evaluate(() =>
    (window as unknown as { testStream: MediaStream }).testStream
      .getTracks()
      .map((track) => track.readyState),
  );
  expect(tracks.length).toBeGreaterThan(0);
  expect(tracks.every((state) => state === 'ended')).toBe(true);
  watch.assertClean();
});
