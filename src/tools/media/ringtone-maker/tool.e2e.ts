import type { Page } from '@playwright/test';
import {
  expect,
  makeWav,
  openTool,
  savedFile,
  stallAudioClock,
  test,
  watchPage,
  wavSeconds,
} from '@e2e/support';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

const TOOL = 'media/ringtone-maker';

const startHandle = (page: Page) => page.getByRole('slider', { name: 'Start of the ringtone' });
const endHandle = (page: Page) => page.getByRole('slider', { name: 'End of the ringtone' });
const selected = (page: Page) => page.locator('[data-selected-length]');
const startField = (page: Page) => page.getByRole('textbox', { name: 'Start', exact: true });
const endField = (page: Page) => page.getByRole('textbox', { name: 'End', exact: true });
const lengthChip = (page: Page, seconds: number) =>
  page.getByRole('button', { name: `Make the ringtone ${seconds} seconds long` });

async function openSample(page: Page) {
  await openTool(page, TOOL);
  await page.getByRole('button', { name: 'Try sample' }).click();
  await expect(startHandle(page)).toBeVisible({ timeout: 30_000 });
  // The waveform is drawn a moment after the track is on the page.
  await expect(page.getByText('Drawing the waveform…')).toHaveCount(0);
}

async function openFile(page: Page, name: string, buffer: Buffer) {
  await openTool(page, TOOL);
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: 'audio/wav', buffer });
  await expect(startHandle(page)).toBeVisible({ timeout: 30_000 });
}

async function typeTime(page: Page, field: ReturnType<typeof startField>, text: string) {
  await field.fill(text);
  await field.press('Enter');
}

/** The samples of a 16-bit PCM WAV, as the integers it holds. */
function wavSamples(wav: Buffer): number[] {
  const dataAt = wav.indexOf(Buffer.from('data', 'ascii'), 12) + 8;
  const samples: number[] = [];
  for (let offset = dataAt; offset + 1 < wav.length; offset += 2) {
    samples.push(wav.readInt16LE(offset));
  }
  return samples;
}

async function decodeInPage(
  page: Page,
  bytes: Buffer,
): Promise<{ duration: number; channels: number }> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(data.buffer);
    return { duration: buffer.duration, channels: buffer.numberOfChannels };
  }, bytes.toString('base64'));
}

test('the sample opens on a waveform with the first 30 seconds selected and the brief’s defaults', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openSample(page);

  await expect(page.getByRole('img', { name: 'Waveform of sample-chime.wav' })).toBeVisible();
  await expect(selected(page)).toHaveText('0:30.0');
  await expect(startField(page)).toHaveValue('0:00.0');
  await expect(endField(page)).toHaveValue('0:30.0');
  await expect(startHandle(page)).toHaveAttribute('aria-valuetext', '0:00.0 of 0:45.0');
  await expect(endHandle(page)).toHaveAttribute('aria-valuetext', '0:30.0 of 0:45.0');
  await expect(lengthChip(page, 30)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('45 s · stereo · 44.1 kHz')).toBeVisible();

  await expect(page.getByRole('slider', { name: 'Fade in' })).toHaveValue('0.5');
  await expect(page.getByRole('slider', { name: 'Fade out' })).toHaveValue('1');
  await expect(page.getByRole('switch', { name: 'Normalize volume' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'MP3', exact: true })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'MP3 bitrate' })).toHaveValue('192');
  await expect(page.getByRole('switch', { name: 'Loop' })).not.toBeChecked();

  // The waveform is really drawn: the canvas holds more than one color of pixel.
  const painted = await page
    .getByRole('img', { name: 'Waveform of sample-chime.wav' })
    .evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext('2d');
      if (!context || canvas.width === 0) return 0;
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let filled = 0;
      for (let index = 3; index < data.length; index += 4) if ((data[index] ?? 0) > 0) filled += 1;
      return filled / (data.length / 4);
    });
  expect(painted).toBeGreaterThan(0.02);
  expect(painted).toBeLessThan(0.9);
  watch.assertClean();
});

test('chips, arrow keys and typed times move the selection, and the handles are 44 px targets', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openSample(page);

  await lengthChip(page, 15).click();
  await expect(selected(page)).toHaveText('0:15.0');
  await expect(lengthChip(page, 15)).toHaveAttribute('aria-pressed', 'true');
  await expect(lengthChip(page, 30)).toHaveAttribute('aria-pressed', 'false');

  // Arrow keys nudge a handle by a tenth of a second; with Shift, by a second.
  await startHandle(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(startField(page)).toHaveValue('0:01.2');
  await page.keyboard.press('ArrowLeft');
  await expect(startHandle(page)).toHaveAttribute('aria-valuetext', '0:01.1 of 0:45.0');
  await expect(selected(page)).toHaveText('0:13.9');
  await endHandle(page).focus();
  await page.keyboard.press('End');
  await expect(endField(page)).toHaveValue('0:45.0');
  await page.keyboard.press('Home');
  // The end cannot pass the start: it stops half a second after it.
  await expect(endField(page)).toHaveValue('0:01.6');

  // A chip sets the length from where the selection starts, and stops at the end of the track.
  await typeTime(page, endField(page), '25');
  await typeTime(page, startField(page), '20');
  await lengthChip(page, 40).click();
  await expect(startField(page)).toHaveValue('0:20.0');
  await expect(endField(page)).toHaveValue('0:45.0');
  await expect(selected(page)).toHaveText('0:25.0');

  // Exact times, in seconds or minutes and seconds; a time that cannot be used is explained.
  await typeTime(page, startField(page), '0:05.5');
  await typeTime(page, endField(page), '17.25');
  await expect(endField(page)).toHaveValue('0:17.25');
  await expect(selected(page)).toHaveText('0:11.8');
  await typeTime(page, endField(page), '2:00');
  await expect(page.getByText('The track ends at 0:45.0.')).toBeVisible();
  await typeTime(page, endField(page), 'soon');
  await expect(page.getByText('“soon” is not a time.')).toBeVisible();
  await typeTime(page, endField(page), '3');
  await expect(page.getByText('The end must come after the start.')).toBeVisible();
  await endField(page).press('Escape');
  await expect(endField(page)).toHaveValue('0:17.25');

  for (const handle of [startHandle(page), endHandle(page)]) {
    const box = await handle.boundingBox();
    // To the hundredth of a pixel: Firefox reports 44 px as 43.99999.
    expect(Math.round((box?.width ?? 0) * 100) / 100).toBeGreaterThanOrEqual(44);
    expect(Math.round((box?.height ?? 0) * 100) / 100).toBeGreaterThanOrEqual(44);
  }
  watch.assertClean();
});

test('dragging a handle, the selection and the dimmed part moves the selection', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openSample(page);
  const stage = page.locator('[data-wave-stage]');
  await stage.scrollIntoViewIfNeeded();
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const xAt = (seconds: number) => box.x + (seconds / 45) * box.width;
  const middle = box.y + box.height / 2;

  // The end handle, taken by its grip (drawn just outside the selection) and let go at 20 s.
  await page.mouse.move(xAt(30) + 7, middle);
  await page.mouse.down();
  await page.mouse.move(xAt(25) + 7, middle, { steps: 4 });
  await page.mouse.move(xAt(20) + 7, middle, { steps: 4 });
  await page.mouse.up();
  await expect(startField(page)).toHaveValue('0:00.0');
  const end = Number((await endHandle(page).getAttribute('aria-valuenow')) ?? 0);
  expect(Math.abs(end - 20)).toBeLessThanOrEqual(0.3);

  // Dragging inside the selection slides it whole: the length stays.
  const length = await selected(page).textContent();
  await page.mouse.move(xAt(10), middle);
  await page.mouse.down();
  await page.mouse.move(xAt(18), middle, { steps: 4 });
  await page.mouse.move(xAt(22), middle, { steps: 4 });
  await page.mouse.up();
  await expect(selected(page)).toHaveText(length ?? '');
  const start = Number((await startHandle(page).getAttribute('aria-valuenow')) ?? 0);
  expect(Math.abs(start - 12)).toBeLessThanOrEqual(0.3);

  // A press on the dimmed part brings the nearer edge there.
  await page.mouse.click(xAt(40), middle);
  const moved = Number((await endHandle(page).getAttribute('aria-valuenow')) ?? 0);
  expect(Math.abs(moved - 40)).toBeLessThanOrEqual(0.3);
  expect(Number((await startHandle(page).getAttribute('aria-valuenow')) ?? 0)).toBe(start);
  watch.assertClean();
});

test('makes a valid 192 kbps MP3 of the selection, named after the track', async ({ page }) => {
  const watch = watchPage(page);
  await openSample(page);
  await typeTime(page, startField(page), '4');
  await typeTime(page, endField(page), '10');
  await expect(selected(page)).toHaveText('0:06.0');
  await expect(page.getByText('About 141 KB for 6 s')).toBeVisible();

  await page.getByRole('button', { name: 'Make ringtone' }).click();
  const save = page.getByRole('button', { name: /^Save sample-chime-ringtone\.mp3, / });
  await expect(save).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('6 s · MP3 192 kbps')).toBeVisible();
  const { name, bytes } = await savedFile(page, () => save.click());
  expect(name).toBe('sample-chime-ringtone.mp3');

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(44_100);
  expect(stream!.channels).toBe(2);
  expect(stream!.bitrates).toEqual([192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    frames: stream!.frames,
    bytes: bytes.length,
    crcMatches: true,
    musicCrcMatches: true,
  });
  const decoded = await decodeInPage(page, bytes);
  expect(decoded.channels).toBe(2);
  expect(Math.abs(decoded.duration - 6)).toBeLessThan(0.15);

  // A change after the ringtone was made marks it as made from the earlier settings.
  await page.getByRole('combobox', { name: 'MP3 bitrate' }).selectOption('128');
  await expect(page.getByText('Made with your earlier selection or settings.')).toBeVisible();
  await page.getByRole('button', { name: 'Make ringtone again' }).click();
  await expect(page.getByText('6 s · MP3 128 kbps')).toBeVisible({ timeout: 60_000 });
  const again = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save sample-chime-ringtone\.mp3, / }).click(),
  );
  expect(readMp3Stream(again.bytes)?.bitrates).toEqual([128]);
  expect(again.bytes.length).toBeLessThan(bytes.length);
  watch.assertClean();
});

test('cuts a dropped file to the exact samples, normalized and faded, as a 16-bit WAV', async ({
  page,
}) => {
  const watch = watchPage(page);
  // Six seconds of a 440 Hz tone at about a third of full scale.
  await openFile(page, 'door bell.wav', makeWav(6, 8000));
  await expect(selected(page)).toHaveText('0:06.0');
  await expect(page.getByText('6 s · mono · 8 kHz')).toBeVisible();

  await typeTime(page, startField(page), '1');
  await typeTime(page, endField(page), '3.5');
  await page.locator('label[data-choice="wav"]').click();
  await expect(page.getByRole('combobox', { name: 'MP3 bitrate' })).toHaveCount(0);
  await expect(page.getByText(/^Uncompressed 16-bit WAV/)).toBeVisible();

  await page.getByRole('button', { name: 'Make ringtone' }).click();
  const save = page.getByRole('button', { name: /^Save door bell-ringtone\.wav, / });
  await expect(save).toBeVisible({ timeout: 60_000 });
  const { name, bytes } = await savedFile(page, () => save.click());
  expect(name).toBe('door bell-ringtone.wav');
  expect(bytes.toString('latin1', 0, 4)).toBe('RIFF');
  expect(bytes.readUInt16LE(20)).toBe(1);
  expect(bytes.readUInt16LE(22)).toBe(1);
  expect(bytes.readUInt32LE(24)).toBe(8000);
  expect(bytes.readUInt16LE(34)).toBe(16);
  expect(wavSeconds(bytes)).toBe(2.5);

  const samples = wavSamples(bytes);
  expect(samples).toHaveLength(20_000);
  // The fades end in exact silence, and rise and fall in between.
  expect(samples[0]).toBe(0);
  expect(samples[samples.length - 1]).toBe(0);
  const loudest = (from: number, to: number) =>
    Math.max(...samples.slice(from, to).map((value) => Math.abs(value)));
  expect(loudest(0, 400)).toBeLessThan(loudest(3600, 4000));
  expect(loudest(19_600, 20_000)).toBeLessThan(loudest(12_000, 12_400));
  // Between the fades the peak sits at -1 dBFS: 0.891 of full scale, up from about 0.37.
  expect(Math.abs(loudest(4000, 12_000) - 29_204)).toBeLessThan(40);

  // With normalizing and the fades off, the cut is the source's own samples.
  await page.getByRole('switch', { name: 'Normalize volume' }).uncheck();
  await page.getByRole('slider', { name: 'Fade in' }).fill('0');
  await page.getByRole('slider', { name: 'Fade out' }).fill('0');
  await page.getByRole('button', { name: 'Make ringtone again' }).click();
  await expect(page.getByText('Made with your earlier selection or settings.')).toHaveCount(0, {
    timeout: 60_000,
  });
  const plain = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save door bell-ringtone\.wav, / }).click(),
  );
  const source = wavSamples(makeWav(6, 8000)).slice(8000, 28_000);
  expect(wavSamples(plain.bytes)).toEqual(source);
  watch.assertClean();
});

test('plays only the selection, shows a playhead, and says so where nothing can be heard', async ({
  page,
}) => {
  const watch = watchPage(page);
  // As on a machine with no sound device: the preview must still run to its end and say why
  // it is silent, in every browser the tests use.
  await stallAudioClock(page);
  await openFile(page, 'short.wav', makeWav(3, 8000));
  await typeTime(page, startField(page), '1');
  await typeTime(page, endField(page), '2');

  const playhead = page.locator('[data-wave-playhead]');
  await expect(playhead).toBeHidden();
  await page.getByRole('button', { name: 'Play selection' }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(playhead).toBeVisible();
  await expect(page.getByText(/^Nothing can be heard: this device is giving/)).toBeVisible();
  // One second of selection: the preview ends by itself, and the playhead goes with it.
  await expect(page.getByRole('button', { name: 'Play selection' })).toBeVisible({
    timeout: 8_000,
  });
  await expect(playhead).toBeHidden();
  await expect(page.getByText(/^Nothing can be heard/)).toHaveCount(0);

  // Looped, it keeps going until it is stopped; moving the selection stops it too.
  await page.getByRole('switch', { name: 'Loop' }).check();
  await page.getByRole('button', { name: 'Play selection' }).click();
  await page.waitForTimeout(2500);
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play selection' })).toBeVisible();
  await page.getByRole('button', { name: 'Play selection' }).click();
  await startHandle(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Play selection' })).toBeVisible();
  watch.assertClean();
});

test('notes a selection longer than phones play, and refuses a file that holds no audio', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openSample(page);
  const note = page.getByText(/^Many phones play only the first 30 to 40 seconds of a ringtone/);
  await expect(note).toHaveCount(0);
  await lengthChip(page, 40).click();
  await expect(selected(page)).toHaveText('0:40.0');
  await expect(note).toHaveCount(0);
  await typeTime(page, endField(page), '45');
  await expect(note).toBeVisible();
  await lengthChip(page, 30).click();
  await expect(note).toHaveCount(0);

  // Removing the track brings the drop area back; a file that is not audio is refused in words.
  await page.getByRole('button', { name: 'Remove audio' }).click();
  await expect(page.getByRole('button', { name: 'Try sample' })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('these are words, not sound'),
  });
  await expect(
    page.getByRole('alert').filter({ hasText: 'This browser could not read the audio' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try sample' })).toBeEnabled();
  watch.assertClean();
});
