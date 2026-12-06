import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/**
 * Records a short clip of a changing canvas with the browser's own MediaRecorder, as a real video
 * file to feed the tool. Null where this browser cannot record one (then there is no fixture).
 */
async function recordClip(
  page: Page,
): Promise<{ name: string; type: string; bytes: Buffer } | null> {
  const clip = await page.evaluate(async () => {
    if (typeof MediaRecorder === 'undefined') return null;
    const type = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    if (!type) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    if (!context || !('captureStream' in canvas)) return null;
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start(100);
    const started = performance.now();
    while (performance.now() - started < 1500) {
      const hue = Math.round((performance.now() - started) / 5) % 360;
      context.fillStyle = `hsl(${hue} 80% 50%)`;
      context.fillRect(0, 0, 64, 48);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    recorder.stop();
    await stopped;
    const blob = new Blob(chunks, { type });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { type: type.split(';')[0] ?? type, base64: btoa(binary) };
  });
  if (!clip || clip.base64.length < 100) return null;
  const extension = clip.type === 'video/mp4' ? 'mp4' : 'webm';
  return { name: `clip.${extension}`, type: clip.type, bytes: Buffer.from(clip.base64, 'base64') };
}

test('says in words when the browser cannot play a file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-to-gif');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('this is not a video file at all, just some text'),
    });
  await expect(page.getByText('This browser cannot play this video file.')).toBeVisible({
    timeout: 40_000,
  });
  watch.assertClean();
});

test('makes a GIF from a recorded clip', async ({ page }) => {
  await openTool(page, 'media/video-to-gif');
  const clip = await recordClip(page);
  test.skip(!clip, 'This browser cannot record a clip to test with.');
  if (!clip) return;
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: clip.name, mimeType: clip.type, buffer: clip.bytes });
  await expect(page.getByText(/Estimated size/)).toBeVisible({ timeout: 40_000 });
  await page.getByRole('button', { name: 'Make GIF' }).click();
  await expect(page.getByRole('heading', { name: /GIF ready/ })).toBeVisible({ timeout: 60_000 });
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save .+\.gif, / }).click(),
  );
  expect(file.bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a');
  expect(file.bytes.readUInt16LE(6)).toBe(64);
  expect(file.bytes.readUInt16LE(8)).toBe(48);
});
