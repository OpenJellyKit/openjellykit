import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

test('marks the sample frame and downloads the marked-up PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/short-video-safe-zones');
  await page.getByRole('button', { name: 'Try a sample frame' }).click();
  await expect(page.getByRole('img', { name: /phone screen/ })).toBeVisible();
  await expect(page.getByText(/Keep text and faces inside the outlined area/)).toBeVisible();
  await expect(page.getByText('870 × 1,220 px')).toBeVisible();

  await page.getByText('TikTok', { exact: true }).click();
  await expect(page.getByText('870 × 1,350 px')).toBeVisible();

  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(file.name).toBe('safe-zones.png');
  expect(pngSize(file.bytes)).toEqual({ width: 1080, height: 1920 });
  watch.assertClean();
});

test('warns about a landscape still and maps the clear area onto it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/short-video-safe-zones');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'still.png', mimeType: 'image/png', buffer: makePng(320, 180) });
  await expect(page.getByText(/This frame is 16:9, not 9:16/)).toBeVisible();
  await expect(page.getByText('320 × 180 px')).toBeVisible();
  await page.getByText('Fill screen', { exact: true }).click();
  await expect(page.getByText(/cuts off 109 px at each side/)).toBeVisible();
  watch.assertClean();
});

test('takes a frame from a video the browser can play', async ({ page, browserName }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/short-video-safe-zones');
  // A short clip recorded in the page itself, so no video file has to be kept with the tests.
  const clip = await page.evaluate(async () => {
    if (typeof MediaRecorder !== 'function' || !MediaRecorder.isTypeSupported('video/webm')) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    if (!context) return null;
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' });
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    const done = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (let i = 0; i < 12; i += 1) {
      context.fillStyle = i % 2 ? '#2244aa' : '#aa4422';
      context.fillRect(0, 0, 180, 320);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    recorder.stop();
    await done;
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
  });
  test.skip(clip === null, `${browserName} cannot record a WebM clip to test with`);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(clip ?? []) });
  await expect(page.getByText('180 × 320 px')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Keep text and faces inside the outlined area/)).toBeVisible();
  watch.assertClean();
});
