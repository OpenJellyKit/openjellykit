import type { Page } from '@playwright/test';
import { captureChoice, expect, openTool, test, watchPage } from '@e2e/support';

/*
 * The test browsers have no microphone or camera, so the page's
 * mediaDevices are replaced before it loads: getUserMedia answers with a
 * refusal, or with a 440 Hz tone (Web Audio) and a 640 × 480 canvas
 * animation, both real streams; enumerateDevices lists named devices,
 * a speaker among them.
 */
async function fakeDevices(page: Page, mode: 'working' | 'denied') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    // Replaced on the prototype, so every route to mediaDevices sees the fake.
    MediaDevices.prototype.enumerateDevices = () =>
      Promise.resolve(
        [
          { deviceId: 'mic-a', kind: 'audioinput', label: 'Test microphone', groupId: 'g' },
          { deviceId: 'cam-a', kind: 'videoinput', label: 'Test camera', groupId: 'g' },
          { deviceId: 'out-a', kind: 'audiooutput', label: 'Test headphones', groupId: 'g' },
        ].map((device) => ({ ...device, toJSON: () => device })) as unknown as MediaDeviceInfo[],
      );
    MediaDevices.prototype.getUserMedia = (constraints?: MediaStreamConstraints) => {
      if (wanted === 'denied') {
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
      if (constraints?.video) {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const context = canvas.getContext('2d');
        let frame = 0;
        const draw = () => {
          if (context) {
            context.fillStyle = frame % 2 ? '#204080' : '#208040';
            context.fillRect(0, 0, 640, 480);
          }
          frame += 1;
          requestAnimationFrame(draw);
        };
        draw();
        return Promise.resolve(canvas.captureStream(30));
      }
      const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
      const Context = window.AudioContext ?? scope.webkitAudioContext;
      const context = new Context();
      const tone = context.createOscillator();
      tone.frequency.value = 440;
      const destination = context.createMediaStreamDestination();
      tone.connect(destination);
      tone.start();
      void context.resume().catch(() => {});
      return Promise.resolve(destination.stream);
    };
  }, mode);
}

/*
 * A headless browser may never start an audio clock (Firefox here does not):
 * every analyser then reads silence, and the tool says so. The test asks the
 * browser and expects readings where its audio runs, that notice where not.
 */
async function audioRuns(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
    const Context = window.AudioContext ?? scope.webkitAudioContext;
    const context = new Context();
    await Promise.race([
      context.resume().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    const running = context.state === 'running';
    void context.close().catch(() => {});
    return running;
  });
}

const noSound = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'No sound is reaching the page' });
const turnOnMic = (page: Page) => page.getByRole('button', { name: 'Turn on microphone' });
const turnOnCam = (page: Page) => page.getByRole('button', { name: 'Turn on camera' });
const offeredMic = (page: Page) => captureChoice(page, turnOnMic(page), ['userMedia']);
const offeredCam = (page: Page) => captureChoice(page, turnOnCam(page), ['userMedia']);

test('lists devices, shows the microphone level, reports it and plays a test sound', async ({
  page,
}) => {
  const watch = watchPage(page);
  await fakeDevices(page, 'working');
  await openTool(page, 'media/mic-camera-test');
  if (!(await offeredMic(page))) {
    watch.assertClean();
    return;
  }
  await expect(page.getByRole('listitem').filter({ hasText: 'Test microphone' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Test camera' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Test headphones' })).toBeVisible();

  await turnOnMic(page).click();
  if (await audioRuns(page)) {
    await expect(page.getByRole('meter', { name: 'Input level' })).toHaveAttribute(
      'aria-valuetext',
      /dBFS$/,
      { timeout: 10_000 },
    );
  } else {
    await expect(noSound(page)).toBeVisible({ timeout: 10_000 });
  }
  await expect(page.getByRole('term').filter({ hasText: 'Echo cancellation' })).toBeVisible();
  await page.getByRole('button', { name: 'Play a test sound' }).click();

  await page.getByRole('button', { name: 'Turn off microphone' }).click();
  await expect(turnOnMic(page)).toBeVisible();
  await expect(noSound(page)).toHaveCount(0);
  watch.assertClean();
});

test('shows the camera, reports what it delivers, and turns it off when hidden', async ({
  page,
}) => {
  const watch = watchPage(page);
  await fakeDevices(page, 'working');
  await openTool(page, 'media/mic-camera-test');
  if (!(await offeredMic(page))) {
    watch.assertClean();
    return;
  }
  await turnOnMic(page).click();
  await expect(page.getByRole('meter', { name: 'Input level' })).toBeVisible();

  await turnOnCam(page).click();
  await expect(page.getByLabel('Camera preview')).toBeVisible();
  await expect(page.getByText('640 × 480', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('4:3', { exact: true })).toBeVisible();

  // Hiding the page turns the camera off; the microphone stays on.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText(/camera was turned off while this page was hidden/)).toBeVisible();
  await expect(turnOnCam(page)).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Input level' })).toBeVisible();

  await page.getByRole('button', { name: 'Turn off microphone' }).click();
  await expect(turnOnMic(page)).toBeVisible();
  watch.assertClean();
});

test('explains a refused camera and how to allow it', async ({ page }) => {
  const watch = watchPage(page);
  await fakeDevices(page, 'denied');
  await openTool(page, 'media/mic-camera-test');
  if (!(await offeredCam(page))) {
    watch.assertClean();
    return;
  }
  await turnOnCam(page).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'not allowed to use the camera' }),
  ).toBeVisible();
  await expect(turnOnCam(page)).toBeEnabled();
  watch.assertClean();
});
