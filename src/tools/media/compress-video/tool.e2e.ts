import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot re-encode a clip. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

test('estimates, compresses and reports the real size, offering the original if larger', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/compress-video');
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  const input = Buffer.from(encoded ? await clipFromEncoded(encoded) : await syntheticClip(60));
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'holiday.mp4', mimeType: 'video/mp4', buffer: input });
  const save = page.getByRole('button', { name: 'Compress', exact: true });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 30_000 })
    .toBe(true);
  if (!(await save.isEnabled())) {
    await expect(cannot).toBeVisible();
    watch.assertClean();
    return;
  }
  await expect(page.getByText('Estimated size', { exact: true })).toBeVisible();
  await page.getByText('Smaller', { exact: true }).click();
  await save.click();
  const compressed = page.getByRole('button', { name: 'Download compressed video' });
  const original = page.getByRole('button', { name: 'Download the original' });
  await expect(compressed.or(original).or(cannot)).toBeVisible({ timeout: 90_000 });
  if (await original.isVisible()) {
    // A clip this small may not shrink: the tool says so and hands back the original.
    await expect(page.getByText(/came out larger than the original/)).toBeVisible();
    const { bytes } = await savedFile(page, () => original.click());
    expect(bytes.equals(input)).toBe(true);
    await expect(
      page.getByRole('button', { name: 'Download the larger file anyway' }),
    ).toBeVisible();
  } else if (await compressed.isVisible()) {
    await expect(page.getByText(/^Done: .* smaller\)\.$/)).toBeVisible();
    const { name, bytes } = await savedFile(page, () => compressed.click());
    expect(bytes.length).toBeLessThan(input.length);
    if (name.endsWith('.mp4')) {
      const output = await demux(bytesSource(new Uint8Array(bytes)));
      expect(output.facts.video?.family).toBe('avc');
      expect(output.video?.table.count).toBeGreaterThanOrEqual(58);
    }
  }
  watch.assertClean();
});

test('refuses a target size nothing fits, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/compress-video');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'long.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from(await syntheticClip(600, 10)),
    });
  await expect(page.getByText(/0:01:00|1:00/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByText('Target size', { exact: true }).first().click();
  await page.getByRole('textbox', { name: 'Target size' }).fill('0.1');
  // A minute needs more than 0.1 MB even at the lowest quality; a browser that cannot re-encode
  // at all says that instead.
  await expect(
    page.getByText(/That size is too small for this video|This browser cannot re-encode video\./),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Compress', exact: true })).toBeDisabled();
  watch.assertClean();
});
