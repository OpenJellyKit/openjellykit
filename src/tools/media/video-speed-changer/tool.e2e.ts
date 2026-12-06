import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot re-encode a clip. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

test('doubles the speed of a real clip, or says plainly why it cannot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-speed-changer');
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  // Without an H.264 encoder the synthetic clip is used: the verdict must then be in words.
  const buffer = Buffer.from(encoded ? await clipFromEncoded(encoded) : await syntheticClip(60));
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'walk.mp4', mimeType: 'video/mp4', buffer });
  const save = page.getByRole('button', { name: 'Change speed' });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 30_000 })
    .toBe(true);
  if (await save.isEnabled()) {
    // The new length is shown before anything is encoded: two seconds at 2× is one.
    await expect(page.getByText('New length', { exact: true })).toBeVisible();
    await expect(page.getByText('Was 0:02')).toBeVisible();
    await save.click();
    const download = page.getByRole('button', { name: 'Download video' });
    await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
    if (await download.isVisible()) {
      expect(encoded).not.toBeNull();
      const { name, bytes } = await savedFile(page, () => download.click());
      expect(name).toMatch(/^walk-2x\.(mp4|webm)$/);
      if (name.endsWith('.mp4')) {
        const output = await demux(bytesSource(new Uint8Array(bytes)));
        expect(output.facts.duration).toBeCloseTo(1, 1);
        // Every frame kept: 30 fps at 2× is 60 fps, within what players show.
        expect(output.video?.table.count).toBeGreaterThanOrEqual(58);
      } else {
        expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3);
      }
    }
  } else {
    await expect(cannot).toBeVisible();
  }
  watch.assertClean();
});
