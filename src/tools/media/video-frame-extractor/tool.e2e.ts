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

test('saves the frame on show as a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-frame-extractor');
  const clip = await recordClip(page);
  test.skip(!clip, 'This browser cannot record a clip to test with.');
  if (!clip) return;
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: clip.name, mimeType: clip.type, buffer: clip.bytes });
  await expect(page.getByRole('img', { name: /The video frame at/ })).toBeVisible({
    timeout: 40_000,
  });
  await page.getByRole('button', { name: 'Forward one second' }).click();
  await expect(page.getByRole('img', { name: 'The video frame at 0:01.000' })).toBeVisible();
  await page.getByRole('button', { name: 'Save this frame' }).click();
  await expect(page.getByText(/Frame at 0:01.000 ready/)).toBeVisible({ timeout: 40_000 });
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download', exact: true }).click(),
  );
  expect(file.name).toBe('clip-00h00m01.000s.png');
  expect(file.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(file.bytes.readUInt32BE(16)).toBe(64);
  expect(file.bytes.readUInt32BE(20)).toBe(48);
  watch.assertClean();
});

/** The segmented control's radios are visually hidden; its label is what a person taps. */
async function choose(page: Page, name: string) {
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name }) })
    .click();
  await expect(page.getByRole('radio', { name })).toBeChecked();
}

test('packs frames every half second into a ZIP', async ({ page }) => {
  await openTool(page, 'media/video-frame-extractor');
  const clip = await recordClip(page);
  test.skip(!clip, 'This browser cannot record a clip to test with.');
  if (!clip) return;
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: clip.name, mimeType: clip.type, buffer: clip.bytes });
  await choose(page, 'Every N seconds');
  await page.getByRole('textbox', { name: 'Every' }).fill('0.5');
  await choose(page, 'JPEG');
  await page.getByRole('button', { name: 'Save frames' }).click();
  await expect(page.getByText(/frames ready in one ZIP file/)).toBeVisible({ timeout: 60_000 });
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download ZIP' }).click(),
  );
  expect(file.name).toBe('clip-frames.zip');
  expect(file.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(file.bytes.includes(Buffer.from('clip-00h00m00.500s.jpg'))).toBe(true);
});
