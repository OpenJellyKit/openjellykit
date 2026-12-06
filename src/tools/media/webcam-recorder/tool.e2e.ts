import type { Page } from '@playwright/test';
import {
  captureChoice,
  expect,
  openTool,
  savedFile,
  test,
  watchPage,
  withoutMediaRecorder,
} from '@e2e/support';

/*
 * The test browsers have no camera and the shared config passes no
 * fake-device flags, so getUserMedia is replaced before the page loads: with
 * "no device found", or with a canvas animation plus a Web Audio tone as a
 * real stream that the browser's own MediaRecorder records.
 */
async function fakeCamera(page: Page, mode: 'live' | 'missing') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    MediaDevices.prototype.getUserMedia = (constraints) => {
      if (wanted === 'missing') {
        return Promise.reject(new DOMException('No device', 'NotFoundError'));
      }
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const context = canvas.getContext('2d');
      let frame = 0;
      const draw = () => {
        if (context) {
          context.fillStyle = frame % 2 ? '#803020' : '#208040';
          context.fillRect(0, 0, 320, 240);
        }
        frame += 1;
        requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(30);
      if (constraints?.audio) {
        const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
        const Context = window.AudioContext ?? scope.webkitAudioContext;
        const audio = new Context();
        const tone = audio.createOscillator();
        const destination = audio.createMediaStreamDestination();
        tone.connect(destination);
        tone.start();
        void audio.resume();
        for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
      }
      return Promise.resolve(stream);
    };
  }, mode);
}

/** See voice-recorder: Playwright's WebKit cannot load its own player icons. */
function dropWebKitControlIcons(problems: string[]) {
  for (let i = problems.length - 1; i >= 0; i -= 1) {
    if (/Button failed to load, iconName = [\w-]+-placard/.test(problems[i] ?? '')) {
      problems.splice(i, 1);
    }
  }
}

const turnOn = (page: Page) => page.getByRole('button', { name: 'Turn on camera' });
const offered = (page: Page) => captureChoice(page, turnOn(page), ['userMedia', 'recording']);

const MAGIC: Record<string, (bytes: Buffer) => boolean> = {
  webm: (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  mp4: (b) => b.toString('latin1', 4, 8) === 'ftyp',
};

test('says in words that a browser without MediaRecorder cannot record', async ({ page }) => {
  const watch = watchPage(page);
  await withoutMediaRecorder(page);
  await fakeCamera(page, 'live');
  await openTool(page, 'media/webcam-recorder');
  expect(await offered(page)).toBe(false);
  await expect(
    page.getByText('A current version of Chrome, Edge, Firefox or Safari can.'),
  ).toBeVisible();
  watch.assertClean();
});

test('says plainly when there is no camera', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'missing');
  await openTool(page, 'media/webcam-recorder');
  if (await offered(page)) {
    await turnOn(page).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'No camera or microphone was found.' }),
    ).toBeVisible();
    await expect(turnOn(page)).toBeEnabled();
  }
  watch.assertClean();
});

test('records video with sound, pauses, and saves it named for its format', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'live');
  await openTool(page, 'media/webcam-recorder');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }

  await turnOn(page).click();
  await expect(page.getByText('320 × 240 pixels, with sound')).toBeVisible();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01 of 30:00', { timeout: 5_000 });
  const pause = page.getByRole('button', { name: 'Pause' });
  if (await pause.isVisible()) {
    await pause.click();
    await expect(page.getByRole('status').filter({ hasText: 'Paused' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
  }
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();

  const download = page.getByRole('button', { name: /^Download \.(webm|mp4)$/ });
  const extension = ((await download.textContent()) ?? '').replace(/^.*\./, '');
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toMatch(new RegExp(`^webcam-\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.${extension}$`));
  expect(MAGIC[extension]?.(saved.bytes)).toBe(true);

  await page.getByRole('button', { name: 'Turn off camera' }).click();
  await expect(page.getByRole('button', { name: 'Turn on camera' })).toBeVisible();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});

test('records video without sound when the microphone is left out', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'live');
  await openTool(page, 'media/webcam-recorder');
  if (!(await offered(page))) return;
  await page.getByRole('switch', { name: 'Record sound' }).click();
  await turnOn(page).click();
  await expect(page.getByText('320 × 240 pixels, no sound')).toBeVisible();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});

test('options cannot drift from the open camera while recording', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'live');
  await openTool(page, 'media/webcam-recorder');
  if (!(await offered(page))) return;
  await turnOn(page).click();
  await expect(page.getByText('320 × 240 pixels, with sound')).toBeVisible();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('timer')).toContainText('0:01', { timeout: 5_000 });
  // Turning sound off now could not change this recording, and the next one
  // would still record the microphone with the switch showing off.
  await expect(page.getByRole('switch', { name: 'Record sound' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Record sound' })).toBeEnabled();
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});
