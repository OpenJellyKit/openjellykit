import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { clipFromEncoded, demux, encodeClipInPage, syntheticClip } from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot make a boomerang. */
const CANNOT =
  /This browser cannot make a boomerang|This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

test('repeats a clip three times without re-encoding, in every browser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-looper');
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  console.warn(`[codecs] ${test.info().project.name} video=${encoded?.codec ?? 'none'}`);
  // Copying never decodes, so the synthetic clip serves where there is no video encoder.
  const buffer = Buffer.from(encoded ? await clipFromEncoded(encoded) : await syntheticClip(60));
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'waves.mp4', mimeType: 'video/mp4', buffer });
  const save = page.getByRole('button', { name: 'Make loop' });
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByText('New length', { exact: true })).toBeVisible();
  await expect(page.getByText('The clip is 0:02')).toBeVisible();
  await expect(page.getByText(/^Lossless:/)).toBeVisible();
  await save.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe('waves-loop.mp4');
  const output = await demux(bytesSource(new Uint8Array(bytes)));
  expect(output.facts.duration).toBeCloseTo(6, 2);
  expect(output.video?.table.count).toBe(180);
  expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([
    0, 1, 2, 3, 4, 5,
  ]);
  watch.assertClean();
});

test('makes a boomerang of a real clip, or says plainly why it cannot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-looper');
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  console.warn(`[codecs] ${test.info().project.name} video=${encoded?.codec ?? 'none'}`);
  // Without a video encoder the synthetic clip is used: the verdict must then be in words.
  const buffer = Buffer.from(encoded ? await clipFromEncoded(encoded) : await syntheticClip(60));
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'cat.mp4', mimeType: 'video/mp4', buffer });
  await page.getByRole('radio', { name: 'Boomerang' }).check({ force: true });
  await page.getByRole('slider', { name: 'Times there and back' }).press('Home');
  const save = page.getByRole('button', { name: 'Make loop' });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 30_000 })
    .toBe(true);
  if (!(await save.isEnabled())) {
    await expect(cannot).toBeVisible();
    // Only a browser that could not encode the test clip itself may lack what the tool needs.
    expect(encoded, await cannot.innerText()).toBeNull();
    watch.assertClean();
    return;
  }
  await expect(page.getByText('there and back once')).toBeVisible();
  await save.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (!(await download.isVisible())) {
    await expect(cannot).toBeVisible();
    // Only a browser that could not encode the test clip itself may lack what the tool needs.
    expect(encoded, await cannot.innerText()).toBeNull();
    watch.assertClean();
    return;
  }
  expect(encoded).not.toBeNull();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toMatch(/^cat-boomerang\.(mp4|webm)$/);
  if (name.endsWith('.mp4')) {
    const output = await demux(bytesSource(new Uint8Array(bytes)));
    // 60 frames forwards, then 58 back: the turning frame and the first are not shown twice.
    expect(output.video?.table.count).toBe(118);
    expect(output.facts.duration).toBeCloseTo(118 / 30, 1);
  } else {
    expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3);
  }
  watch.assertClean();
});
