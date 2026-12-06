import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot re-encode a clip. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

test('starts from the largest centred square, and keeps only the rectangle set', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/crop-video');
  // The clip is red on the left half and blue on the right.
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 30,
    rate: 30,
  });
  const buffer = Buffer.from(
    encoded ? await clipFromEncoded(encoded) : await syntheticClip(30, 30, 128, 96),
  );
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer });
  const width = page.getByRole('textbox', { name: 'Width' });
  await expect(width).toHaveValue('96', { timeout: 30_000 });
  await expect(page.getByRole('textbox', { name: 'Left' })).toHaveValue('16');

  // Keep the blue right half: 64 × 96 from x = 64.
  await page.getByText('Free', { exact: true }).click();
  await width.fill('64');
  await page.getByRole('textbox', { name: 'Left' }).fill('64');
  const save = page.getByRole('button', { name: 'Crop video' });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 15_000 })
    .toBe(true);
  if (!(await save.isEnabled())) {
    await expect(cannot).toBeVisible();
    watch.assertClean();
    return;
  }
  await expect(page.getByText('64 × 96', { exact: true })).toBeVisible();
  await save.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (!(await download.isVisible())) {
    watch.assertClean();
    return;
  }
  expect(encoded).not.toBeNull();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toMatch(/^clip-cropped\.(mp4|webm)$/);
  if (name.endsWith('.mp4')) {
    const output = await demux(bytesSource(new Uint8Array(bytes)));
    expect(output.facts.video).toMatchObject({ width: 64, height: 96 });
    expect(output.video?.table.count).toBe(30);
  }
  // Where this browser can play the result, its pixels are the blue half only.
  const colour = await page.evaluate(async () => {
    const video = document.querySelector<HTMLVideoElement>('video[aria-label="The cropped video"]');
    if (!video) return null;
    const ready = await new Promise<boolean>((resolve) => {
      if (video.readyState >= 2) return resolve(true);
      video.addEventListener('loadeddata', () => resolve(true), { once: true });
      video.addEventListener('error', () => resolve(false), { once: true });
      setTimeout(() => resolve(false), 10_000);
    });
    if (!ready || !video.videoWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(video, 0, 0);
    const [r, g, b] = context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
    return { r: r ?? 0, g: g ?? 0, b: b ?? 0, width: canvas.width, height: canvas.height };
  });
  if (colour) {
    expect(colour).toMatchObject({ width: 64, height: 96 });
    expect(colour.b).toBeGreaterThan(150);
    expect(colour.r).toBeLessThan(80);
  }
  watch.assertClean();
});
