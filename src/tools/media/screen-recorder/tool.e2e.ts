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
 * The test browsers cannot show a real screen picker, and the shared config
 * passes no fake-capture flags, so getDisplayMedia is replaced before the page
 * loads: removed (as on a phone), refused (the picker was cancelled), or a
 * canvas animation as a real video stream that the browser's own
 * MediaRecorder records. A "fake-stop-sharing" event on window ends the fake
 * track the way the browser's Stop sharing button does. Playwright's Firefox
 * runs init scripts in a sandbox whose synthetic track events never reach
 * listeners, so there the test stops with the page's own button instead; the
 * engine's unit tests cover a track ending by itself.
 */
async function fakeScreen(page: Page, mode: 'missing' | 'cancelled' | 'canvas') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    const proto = MediaDevices.prototype as unknown as Record<string, unknown>;
    if (wanted === 'missing') {
      delete proto.getDisplayMedia;
      return;
    }
    proto.getDisplayMedia = () => {
      if (wanted === 'cancelled') {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 270;
      const context = canvas.getContext('2d');
      let frame = 0;
      const draw = () => {
        if (context) {
          context.fillStyle = frame % 2 ? '#334455' : '#556677';
          context.fillRect(0, 0, 480, 270);
        }
        frame += 1;
        requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(30);
      window.addEventListener('fake-stop-sharing', () => {
        for (const track of stream.getVideoTracks()) {
          track.stop();
          track.dispatchEvent(new Event('ended'));
        }
      });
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

const choose = (page: Page) => page.getByRole('button', { name: 'Choose what to record' });

const MAGIC: Record<string, (bytes: Buffer) => boolean> = {
  webm: (b) => b.readUInt32BE(0) === 0x1a45dfa3,
  mp4: (b) => b.toString('latin1', 4, 8) === 'ftyp',
};

test('says in words that a browser without screen capture cannot record', async ({ page }) => {
  const watch = watchPage(page);
  await fakeScreen(page, 'missing');
  await openTool(page, 'media/screen-recorder');
  expect(await captureChoice(page, choose(page), ['screen', 'recording'])).toBe(false);
  await expect(page.getByText('This browser cannot record the screen.')).toBeVisible();
  await expect(page.getByText(/Phones and tablets do not offer it/)).toBeVisible();
  watch.assertClean();
});

test('says in words that a browser without MediaRecorder cannot record', async ({ page }) => {
  const watch = watchPage(page);
  await withoutMediaRecorder(page);
  await fakeScreen(page, 'canvas');
  await openTool(page, 'media/screen-recorder');
  expect(await captureChoice(page, choose(page), ['screen', 'recording'])).toBe(false);
  await expect(
    page.getByText('A current version of Chrome, Edge, Firefox or Safari can.'),
  ).toBeVisible();
  watch.assertClean();
});

test('treats a cancelled picker as a choice, not a failure', async ({ page }) => {
  const watch = watchPage(page);
  await fakeScreen(page, 'cancelled');
  await openTool(page, 'media/screen-recorder');
  if (await captureChoice(page, choose(page), ['screen', 'recording'])) {
    await choose(page).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Nothing is being shared' }),
    ).toBeVisible();
    await expect(choose(page)).toBeEnabled();
  }
  watch.assertClean();
});

test('records until sharing is stopped, then saves it named for its format', async ({
  page,
  browserName,
}) => {
  const watch = watchPage(page);
  await fakeScreen(page, 'canvas');
  await openTool(page, 'media/screen-recorder');
  if (!(await captureChoice(page, choose(page), ['screen', 'recording']))) {
    watch.assertClean();
    return;
  }

  await choose(page).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Recording what you shared' }),
  ).toBeVisible();
  await expect(page.getByText(/No screen sound is being recorded/)).toBeVisible();
  await expect(page.getByRole('timer')).toContainText('0:01 of 1:00:00', { timeout: 5_000 });

  // What the browser's own Stop sharing button does to the track.
  if (browserName === 'firefox') {
    await page.getByRole('button', { name: 'Stop recording' }).click();
  } else {
    await page.evaluate(() => window.dispatchEvent(new Event('fake-stop-sharing')));
    await expect(page.getByText(/Sharing was stopped, so the recording ended/)).toBeVisible();
  }
  await expect(page.getByText(/^Recorded 0:0\d\.$/)).toBeVisible();

  const download = page.getByRole('button', { name: /^Save screen-.+\.(webm|mp4), / });
  const extension = /\.(\w+), /.exec((await download.getAttribute('aria-label')) ?? '')?.[1] ?? '';
  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toMatch(new RegExp(`^screen-\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.${extension}$`));
  expect(MAGIC[extension]?.(saved.bytes)).toBe(true);
  dropWebKitControlIcons(watch.problems);
  watch.assertClean();
});
