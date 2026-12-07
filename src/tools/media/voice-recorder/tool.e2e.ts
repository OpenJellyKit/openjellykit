import type { Page } from '@playwright/test';
import {
  captureChoice,
  expect,
  openTool,
  otherWayToSave,
  savedFile,
  test,
  watchPage,
  withoutMediaRecorder,
} from '@e2e/support';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

/*
 * The test browsers have no microphone, and the shared config passes no
 * fake-device flags, so getUserMedia is replaced before the page loads: with
 * a refusal, or with a 440 Hz tone made by Web Audio. The tone is a real
 * MediaStream, so the browser's own MediaRecorder records it in every engine.
 */
async function fakeMicrophone(page: Page, mode: 'tone' | 'denied') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    // On the prototype: WebKit ignores a replacement set on the instance.
    MediaDevices.prototype.getUserMedia = () => {
      if (wanted === 'denied') {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
      const Context = window.AudioContext ?? scope.webkitAudioContext;
      const context = new Context();
      const tone = context.createOscillator();
      tone.frequency.value = 440;
      const destination = context.createMediaStreamDestination();
      tone.connect(destination);
      tone.start();
      void context.resume();
      return Promise.resolve(destination.stream);
    };
  }, mode);
}

/**
 * Playwright's WebKit logs that it could not load the icons of its own media
 * controls (picture-in-picture, AirPlay) when a player gets a blob: source.
 * That is the test browser's chrome, not this page; anything else still fails.
 */
function dropWebKitControlIcons(problems: string[]) {
  for (let i = problems.length - 1; i >= 0; i -= 1) {
    if (/Button failed to load, iconName = [\w-]+-placard/.test(problems[i] ?? '')) {
      problems.splice(i, 1);
    }
  }
}

const turnOn = (page: Page) => page.getByRole('button', { name: 'Turn on microphone' });
const offered = (page: Page) => captureChoice(page, turnOn(page), ['userMedia', 'recording']);

const MAGIC: Record<string, (bytes: Buffer) => boolean> = {
  webm: (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  m4a: (b) => b.toString('latin1', 4, 8) === 'ftyp',
  ogg: (b) => b.toString('latin1', 0, 4) === 'OggS',
};

test('says in words that a browser without MediaRecorder cannot record', async ({ page }) => {
  const watch = watchPage(page);
  await withoutMediaRecorder(page);
  await fakeMicrophone(page, 'tone');
  await openTool(page, 'media/voice-recorder');
  expect(await offered(page)).toBe(false);
  await expect(
    page.getByText('A current version of Chrome, Edge, Firefox or Safari can.'),
  ).toBeVisible();
  watch.assertClean();
});

test('explains a refused microphone and how to allow it', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'denied');
  await openTool(page, 'media/voice-recorder');
  await expect(page.getByText(/Recording happens in this tab only/)).toBeVisible();
  if (await offered(page)) {
    await turnOn(page).click();
    const alert = page.getByRole('alert').filter({ hasText: 'not allowed to use the microphone' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('set the microphone to Allow');
    await expect(turnOn(page)).toBeEnabled();
  }
  watch.assertClean();
});

test('records, plays back and saves in the format it really is', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone');
  await openTool(page, 'media/voice-recorder');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }

  await turnOn(page).click();
  await expect(page.getByRole('meter', { name: 'Input level' })).toBeVisible();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Recording' })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText('0:01 of 1:00:00', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
  await expect(page.getByLabel('Play back the recording')).toHaveAttribute('src', /^blob:/);

  const download = page.getByRole('button', { name: /^Save voice-.+\.(webm|m4a|ogg), / });
  const label = (await download.getAttribute('aria-label')) ?? '';
  const extension = /\.(\w+), /.exec(label)?.[1] ?? '';
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toMatch(new RegExp(`^voice-\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.${extension}$`));
  expect(saved.bytes.length).toBeGreaterThan(100);
  expect(MAGIC[extension]?.(saved.bytes)).toBe(true);

  await page.getByRole('button', { name: 'Convert to WAV' }).click();
  const wav = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Save as WAV')).click({ timeout: 30_000 }),
  );
  expect(wav.name).toBe(saved.name.replace(/\.\w+$/, '.wav'));
  expect(wav.bytes.toString('latin1', 0, 4)).toBe('RIFF');
  expect(wav.bytes.toString('latin1', 8, 12)).toBe('WAVE');

  await page.getByRole('button', { name: 'Turn off microphone' }).click();
  await expect(page.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});

test('voice clean-up cannot drift from the open microphone while recording', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone');
  await openTool(page, 'media/voice-recorder');
  if (!(await offered(page))) return;
  await turnOn(page).click();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
  // A change now could not reach the open microphone, so the next take
  // would not be recorded the way the switch says.
  await expect(page.getByRole('switch', { name: 'Voice clean-up' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Voice clean-up' })).toBeEnabled();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});

test('a new recording never inherits the WAV of the one before', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone');
  // Slow the decoder down, so the first conversion is still running when the
  // second recording starts.
  await page.addInitScript(() => {
    if (typeof BaseAudioContext !== 'function') return;
    const original = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (this: BaseAudioContext, data) {
      return new Promise((resolve) => setTimeout(resolve, 2500)).then(() =>
        original.call(this, data),
      );
    } as typeof original;
  });
  await openTool(page, 'media/voice-recorder');
  if (!(await offered(page))) return;

  await turnOn(page).click();
  for (let take = 0; take < 2; take += 1) {
    await page.getByRole('button', { name: 'Record' }).click();
    await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
    if (take === 0) await page.getByRole('button', { name: 'Convert to WAV' }).click();
  }
  // Long enough for the first conversion to have finished, had it not been cancelled.
  await page.waitForTimeout(3_000);
  await expect(page.getByRole('button', { name: 'More ways to save' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Convert to WAV' })).toBeEnabled();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});

test('converts a take to a valid MP3, and fetches the encoder only when MP3 is asked for', async ({
  page,
}) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone');
  // Every request for the MP3 encoder the page or its workers make, as far as the browser tells.
  const encoderRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/vendor/mp3/')) encoderRequests.push(request.url());
  });
  await openTool(page, 'media/voice-recorder');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }

  await turnOn(page).click();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();

  // Recording, playback and the WAV copy never touch the encoder.
  const original = page.getByRole('button', { name: /^Save voice-.+\.(webm|m4a|ogg), / });
  const label = (await original.getAttribute('aria-label')) ?? '';
  const recorded = /^Save (voice-[^,]+), /.exec(label)?.[1] ?? '';
  await page.getByRole('button', { name: 'Convert to WAV' }).click();
  await expect(page.getByText('The WAV is ready: open the arrow beside Save.')).toBeVisible({
    timeout: 30_000,
  });
  expect(encoderRequests).toEqual([]);

  await page.getByRole('button', { name: 'Convert to MP3' }).click();
  await expect(
    page.getByText('The WAV and the MP3 are ready: open the arrow beside Save.'),
  ).toBeVisible({ timeout: 60_000 });
  // Both copies have been made, so neither is offered again.
  await expect(page.getByRole('button', { name: 'Convert to MP3' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Convert to WAV' })).toHaveCount(0);

  const mp3 = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Save as MP3')).click({ timeout: 30_000 }),
  );
  expect(mp3.name).toBe(recorded.replace(/\.\w+$/, '.mp3'));
  expect(mp3.name).toMatch(/^voice-\d{4}-\d\d-\d\d-\d{6}\.mp3$/);
  const stream = readMp3Stream(mp3.bytes);
  expect(stream).not.toBeNull();
  expect([1, 2]).toContain(stream!.channels);
  // One voice at 128 kbps, a stereo recording at 192.
  expect(stream!.bitrates).toEqual([stream!.channels === 1 ? 128 : 192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    frames: stream!.frames,
    bytes: mp3.bytes.length,
    crcMatches: true,
    musicCrcMatches: true,
  });
  const seconds = await page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const scope = window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext };
    const Context = window.OfflineAudioContext ?? scope.webkitOfflineAudioContext;
    return (await new Context(1, 1, 44_100).decodeAudioData(data.buffer)).duration;
  }, mp3.bytes.toString('base64'));
  expect(seconds).toBeGreaterThan(0.5);
  expect(seconds).toBeLessThan(6);

  // The original is still the file Save gives, in the format it was recorded in.
  await page.keyboard.press('Escape');
  await expect(original).toBeVisible();

  // A new take starts clean: no MP3 or WAV of the one before, and both offered again.
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'More ways to save' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Convert to MP3' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Convert to WAV' })).toBeEnabled();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});
