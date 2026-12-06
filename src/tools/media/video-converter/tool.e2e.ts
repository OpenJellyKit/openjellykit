import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot make a format. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|This browser has no (H\.264|VP9|VP8) encoder|could not read part of this file/;

async function load(page: Page, name: string, type: string, buffer: Buffer) {
  await page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: type, buffer });
  await expect(page.getByText('In this browser', { exact: true })).toBeVisible({ timeout: 30_000 });
}

test('copies an H.264 MOV into an MP4 without re-encoding, in every browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-converter');
  await load(page, 'IMG_0042.mov', 'video/quicktime', Buffer.from(await syntheticClip(30, 30)));
  await expect(page.getByText('Copied, not re-encoded', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Available without re-encoding: the picture is already H.264'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download video' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('IMG_0042.mp4');
  const output = await demux(bytesSource(new Uint8Array(bytes)));
  expect(output.facts.video?.family).toBe('avc');
  expect(output.video?.table.count).toBe(30);
  watch.assertClean();
});

test('re-encodes to WebM, or says plainly why this browser cannot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-converter');
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 30,
    rate: 30,
  });
  test.skip(!encoded, 'This browser has no H.264 encoder to make a test clip with.');
  if (!encoded) return;
  await load(page, 'clip.mp4', 'video/mp4', Buffer.from(await clipFromEncoded(encoded)));
  await page.getByText('WebM', { exact: true }).click();
  const save = page.getByRole('button', { name: 'Convert', exact: true });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 15_000 })
    .toBe(true);
  if (!(await save.isEnabled())) {
    await expect(cannot).toBeVisible();
    watch.assertClean();
    return;
  }
  await save.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (await download.isVisible()) {
    const { name, bytes } = await savedFile(page, () => download.click());
    expect(name).toBe('clip.webm');
    expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML: a WebM
    expect(bytes.length).toBeGreaterThan(500);
  }
  watch.assertClean();
});
