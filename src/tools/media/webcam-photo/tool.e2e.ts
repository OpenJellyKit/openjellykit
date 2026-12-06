import type { Page } from '@playwright/test';
import { captureChoice, expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/*
 * The test browsers have no camera and the shared config passes no
 * fake-device flags, so getUserMedia is replaced before the page loads: with
 * a refusal, or with a 640 × 480 canvas animation as a real video stream.
 */
async function fakeCamera(page: Page, mode: 'canvas' | 'busy') {
  await page.addInitScript((wanted) => {
    if (typeof MediaDevices !== 'function') return;
    MediaDevices.prototype.getUserMedia = () => {
      if (wanted === 'busy') {
        return Promise.reject(new DOMException('Could not start', 'NotReadableError'));
      }
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext('2d');
      let frame = 0;
      const draw = () => {
        if (context) {
          context.fillStyle = frame % 2 ? '#204080' : '#208040';
          context.fillRect(0, 0, 640, 480);
          context.fillStyle = '#ffffff';
          context.fillRect((frame * 7) % 600, 200, 40, 40);
        }
        frame += 1;
        requestAnimationFrame(draw);
      };
      draw();
      return Promise.resolve(canvas.captureStream(30));
    };
  }, mode);
}

const turnOn = (page: Page) => page.getByRole('button', { name: 'Turn on camera' });
const offered = (page: Page) => captureChoice(page, turnOn(page), ['userMedia']);

function jpegSize(bytes: Buffer): { width: number; height: number } {
  let offset = 2;
  while (offset < bytes.length) {
    const marker = bytes[offset + 1] ?? 0;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc2) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return { width: 0, height: 0 };
}

test('says why a camera that is in use will not start', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'busy');
  await openTool(page, 'media/webcam-photo');
  if (await offered(page)) {
    await turnOn(page).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'The camera could not be started.' }),
    ).toContainText('Close other apps or tabs');
    await expect(turnOn(page)).toBeEnabled();
  }
  watch.assertClean();
});

test('takes a photo at the camera resolution, after a countdown', async ({ page }) => {
  const watch = watchPage(page);
  await fakeCamera(page, 'canvas');
  await openTool(page, 'media/webcam-photo');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await turnOn(page).click();
  await expect(page.getByText('640 × 480 pixels')).toBeVisible();

  await page.getByText('3 s', { exact: true }).click();
  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo 1, 640 × 480 pixels' })).toBeVisible({
    timeout: 8_000,
  });

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: /^Download photo-.*\.jpg$/ }).click(),
  );
  expect(name).toMatch(/^photo-\d{4}-\d\d-\d\d-\d{6}\.jpg$/);
  expect(bytes.readUInt16BE(0)).toBe(0xffd8);
  expect(jpegSize(bytes)).toEqual({ width: 640, height: 480 });

  await page.getByRole('button', { name: 'Turn off camera' }).click();
  await expect(page.getByRole('button', { name: 'Turn on camera' })).toBeVisible();
  watch.assertClean();
});
