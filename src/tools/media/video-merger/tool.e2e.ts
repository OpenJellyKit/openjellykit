import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import {
  clipFromEncoded,
  demux,
  encodeClipInPage,
  syntheticClip,
  type EncodedClip,
} from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot re-encode what it was given. */
const CANNOT =
  /These clips differ, so joining them means re-encoding, which this browser cannot do\.|This browser cannot read the picture in clip|This browser cannot encode video of|video encoder stopped with an error|video decoder could not read part of this file|video codecs stopped responding/;

/** The result plays in a <video> with the browser's own controls. */
const PLACARDS = /Button failed to load, iconName = [\w-]+-placard/;
const PLACARDS_WHY =
  'Playwright WebKit fails to load its own media-control placard icons for a blob: video';

/** The bytes of sample `index` of an MP4's video track. */
async function videoSample(file: Uint8Array, index: number): Promise<Uint8Array> {
  const table = (await demux(bytesSource(file))).video?.table;
  if (!table) throw new Error('no video track');
  const offset = table.offset[index] ?? 0;
  return file.subarray(offset, offset + (table.size[index] ?? 0));
}

test('joins two clips without re-encoding, in the order chosen, in every browser', async ({
  page,
}) => {
  const watch = watchPage(page);
  watch.allow(PLACARDS, PLACARDS_WHY);
  await openTool(page, 'media/video-merger');
  const encoded: EncodedClip | null = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  console.warn(`[codecs] ${test.info().project.name} video=${encoded?.codec ?? 'none'}`);
  // A real clip of two seconds and its first second as a clip of its own (one group of pictures,
  // so it stands alone): both from one encoder, as two takes from one camera are. Copying never
  // decodes, so clips that are not real pictures serve where there is no video encoder.
  const real = encoded?.codec.startsWith('avc1') ? encoded : null;
  const main = real ? await clipFromEncoded(real) : await syntheticClip(60);
  const intro = real
    ? await clipFromEncoded({ ...real, chunks: real.chunks.slice(0, 30) })
    : await syntheticClip(30);
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([
      { name: 'main.mp4', mimeType: 'video/mp4', buffer: Buffer.from(main) },
      { name: 'intro.mp4', mimeType: 'video/mp4', buffer: Buffer.from(intro) },
    ]);
  const join = page.getByRole('button', { name: 'Join clips' });
  await expect(join).toBeEnabled({ timeout: 30_000 });
  const rows = page.locator('li[data-row]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('main.mp4');
  await expect(rows.nth(0)).toContainText('0:02');
  await expect(rows.nth(1)).toContainText('intro.mp4');
  await expect(rows.nth(1)).toContainText('0:01');
  await expect(rows.nth(0)).toContainText(real ? '128 × 96' : '320 × 240');
  await expect(rows.nth(0)).toContainText('H.264');
  await expect(rows.nth(0)).toContainText('No sound');

  // The summary before anything is written.
  const summary = page.getByRole('region', { name: 'Join', exact: true });
  await expect(summary.getByText('Total clips', { exact: true })).toBeVisible();
  await expect(summary.getByText('0:03', { exact: true })).toBeVisible();
  await expect(summary.getByText('Lossless copy', { exact: true })).toBeVisible();
  await expect(summary.getByText(/^Lossless copy: these clips share one codec/)).toBeVisible();

  // The intro goes first.
  await page.getByRole('button', { name: 'Move intro.mp4 up' }).click();
  await expect(rows.nth(0)).toContainText('intro.mp4');
  await expect(rows.nth(1)).toContainText('main.mp4');
  await expect(page.getByRole('button', { name: 'Move intro.mp4 up' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Move main.mp4 down' })).toBeDisabled();
  await expect(join).toBeEnabled({ timeout: 30_000 });

  await join.click();
  const download = page.getByRole('button', { name: 'Download merged video' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^Ready: 0:03, /)).toBeVisible();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe('merged-video.mp4');
  const file = new Uint8Array(bytes);
  const output = await demux(bytesSource(file));
  expect(output.facts.duration).toBeCloseTo(3, 2);
  expect(output.video?.table.count).toBe(90);
  expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([0, 1, 2]);
  expect(output.facts.video).toMatchObject(
    real ? { width: 128, height: 96, family: 'avc' } : { width: 320, height: 240, family: 'avc' },
  );
  // The frames are the clips' own, the intro's thirty and then the main clip's sixty.
  expect(await videoSample(file, 0)).toEqual(await videoSample(intro, 0));
  expect(await videoSample(file, 29)).toEqual(await videoSample(intro, 29));
  expect(await videoSample(file, 30)).toEqual(await videoSample(main, 0));
  expect(await videoSample(file, 89)).toEqual(await videoSample(main, 59));

  if (real) {
    // Real pictures: the browser itself plays the joined file from end to end.
    const played = await page.getByLabel('The merged video').evaluate(async (node) => {
      const video = node as HTMLVideoElement;
      const until = (event: string) =>
        new Promise<void>((resolve, reject) => {
          video.addEventListener(event, () => resolve(), { once: true });
          video.addEventListener('error', () => reject(new Error(video.error?.message)), {
            once: true,
          });
        });
      if (video.readyState < 1) await until('loadedmetadata');
      const duration = video.duration;
      // Into the second clip, past the join: the frame there must decode.
      video.currentTime = 2.5;
      await until('seeked');
      if (video.readyState < 2) await until('loadeddata');
      return {
        duration,
        width: video.videoWidth,
        height: video.videoHeight,
        at: video.currentTime,
      };
    });
    expect(played.duration).toBeCloseTo(3, 1);
    expect(played).toMatchObject({ width: 128, height: 96 });
    expect(played.at).toBeCloseTo(2.5, 1);
  }
  watch.assertClean();
});

test('re-encodes clips of different sizes onto one picture, or says plainly why it cannot', async ({
  page,
}) => {
  const watch = watchPage(page);
  watch.allow(PLACARDS, PLACARDS_WHY);
  await openTool(page, 'media/video-merger');
  const wide = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 30,
    rate: 30,
  });
  const square = wide
    ? await page.evaluate(encodeClipInPage, { width: 96, height: 96, frames: 30, rate: 30 })
    : null;
  console.warn(`[codecs] ${test.info().project.name} video=${wide?.codec ?? 'none'}`);
  // Without a video encoder the clips are not real pictures: the verdict must then be in words.
  const encoded = wide && square ? { wide, square } : null;
  const first = encoded ? await clipFromEncoded(encoded.wide) : await syntheticClip(30);
  const second = encoded
    ? await clipFromEncoded(encoded.square)
    : await syntheticClip(30, 30, 160, 120);
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([
      { name: 'wide.mp4', mimeType: 'video/mp4', buffer: Buffer.from(first) },
      { name: 'square.mp4', mimeType: 'video/mp4', buffer: Buffer.from(second) },
    ]);
  await expect(page.locator('li[data-row]')).toHaveCount(2);
  const summary = page.getByRole('region', { name: 'Join', exact: true });
  // Why is said either way, before anything is tried.
  await expect(summary.getByText('Re-encode', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText(/^Re-encoding is needed because /)).toBeVisible();
  const join = page.getByRole('button', { name: 'Join clips' });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await join.isEnabled()) || (await cannot.isVisible()), { timeout: 30_000 })
    .toBe(true);
  if (!(await join.isEnabled())) {
    await expect(cannot).toBeVisible();
    // Only a browser that could not encode the test clips itself may lack what the tool needs.
    expect(encoded, await cannot.innerText()).toBeNull();
    watch.assertClean();
    return;
  }
  await join.click();
  const download = page.getByRole('button', { name: 'Download merged video' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (!(await download.isVisible())) {
    await expect(cannot).toBeVisible();
    expect(encoded, await cannot.innerText()).toBeNull();
    watch.assertClean();
    return;
  }
  expect(encoded).not.toBeNull();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toMatch(/^merged-video\.(mp4|webm)$/);
  if (name.endsWith('.mp4')) {
    const output = await demux(bytesSource(new Uint8Array(bytes)));
    // The first clip's picture; the square one is centred on it between bars.
    expect(output.facts.video).toMatchObject({ width: 128, height: 96 });
    expect(output.facts.duration).toBeCloseTo(2, 1);
    expect(output.video?.table.count).toBe(60);
  } else {
    expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3);
  }
  watch.assertClean();
});

test('makes sample clips to try a join with, or says why it cannot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-merger');
  const canEncode = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 2,
    rate: 30,
  });
  await page.getByRole('button', { name: 'Try sample clips' }).click();
  const rows = page.locator('li[data-row]');
  const refused = page.getByText('This browser has no video encoder, so it cannot make the sample');
  await expect(rows.nth(1).or(refused)).toBeVisible({ timeout: 30_000 });
  if (await refused.isVisible()) {
    // Only a browser with no working video encoder may be without samples.
    expect(canEncode).toBeNull();
    watch.assertClean();
    return;
  }
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('sample-clip-1.mp4');
  await expect(rows.nth(0)).toContainText('0:02');
  await expect(rows.nth(1)).toContainText('sample-clip-2.mp4');
  await expect(rows.nth(1)).toContainText('0:01.5');
  const summary = page.getByRole('region', { name: 'Join', exact: true });
  await expect(summary.getByText('0:03.5', { exact: true })).toBeVisible({ timeout: 30_000 });
  // Removing a clip leaves one, which is not enough to join; adding it back is.
  await page.getByRole('button', { name: 'Remove sample-clip-2.mp4' }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText('Add at least one more clip to join.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join clips' })).toBeDisabled();
  watch.assertClean();
});
