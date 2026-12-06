import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot re-encode a clip. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

test('scales a real clip to an exact width with its shape kept, or says why not', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/resize-video');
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
  await expect(page.getByText('128 × 96')).toBeVisible({ timeout: 30_000 });
  await page.getByText('Exact size', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Width' }).fill('64');
  await page.getByRole('textbox', { name: 'Height' }).fill('0');
  await page.getByRole('button', { name: 'Resize', exact: true }).click();
  const download = page.getByRole('button', { name: /^Save clip-64x48\.\w+$/ });
  const cannot = page.getByText(CANNOT).first();
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (await download.isVisible()) {
    expect(encoded).not.toBeNull();
    const { name, bytes } = await savedFile(page, () => download.click());
    if (name.endsWith('.mp4')) {
      const output = await demux(bytesSource(new Uint8Array(bytes)));
      expect(output.facts.video).toMatchObject({ width: 64, height: 48 });
      expect(output.video?.table.count).toBe(30);
    } else {
      expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3);
    }
  }
  watch.assertClean();
});

test('does not enlarge a small video, and says so', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/resize-video');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'tiny.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from(await syntheticClip(10, 10, 320, 240)),
    });
  await page.getByText('1080p', { exact: true }).click();
  await page.getByRole('button', { name: 'Resize', exact: true }).click();
  await expect(
    page.getByText('This video is 320 × 240, already no larger than the size chosen.'),
  ).toBeVisible({ timeout: 30_000 });
  watch.assertClean();
});
