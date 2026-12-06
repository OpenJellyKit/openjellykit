import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import {
  clipFromEncoded,
  demux,
  encodeClipInPage,
  presentationTime,
  syntheticClip,
} from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot draw on a video. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|could not read part of this file/;

type Probe = {
  codec: string;
  description: string;
  samples: { data: string; key: boolean; ts: number }[];
  x: number;
  y: number;
  times: number[];
};

/**
 * Runs inside the page: decodes the saved samples with the page's VideoDecoder and returns the
 * colour of one pixel in the frame shown at each of `times` (seconds). Self-contained.
 */
async function pixelsInPage(probe: Probe): Promise<number[][] | null> {
  if (typeof VideoDecoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const frames: VideoFrame[] = [];
  let failed = false;
  const decoder = new VideoDecoder({
    output: (frame) => frames.push(frame),
    error: () => {
      failed = true;
    },
  });
  decoder.configure({
    codec: probe.codec,
    ...(probe.description ? { description: fromBase64(probe.description) } : {}),
  });
  for (const sample of probe.samples) {
    decoder.decode(
      new EncodedVideoChunk({
        type: sample.key ? 'key' : 'delta',
        timestamp: sample.ts,
        data: fromBase64(sample.data),
      }),
    );
  }
  await decoder.flush().catch(() => (failed = true));
  decoder.close();
  if (failed || frames.length === 0) return null;
  frames.sort((a, b) => a.timestamp - b.timestamp);
  const result: number[][] = [];
  for (const time of probe.times) {
    const us = time * 1e6;
    const frame = frames.reduce((best, f) =>
      Math.abs(f.timestamp - us) < Math.abs(best.timestamp - us) ? f : best,
    );
    const canvas = new OffscreenCanvas(frame.displayWidth, frame.displayHeight);
    const context = canvas.getContext('2d')!;
    context.drawImage(frame, 0, 0);
    result.push([...context.getImageData(probe.x, probe.y, 1, 1).data.slice(0, 3)]);
  }
  for (const frame of frames) frame.close();
  return result;
}

const isGreen = ([r = 0, g = 0, b = 0]: number[]) => g > 170 && r < 90 && b < 90;
const isRed = ([r = 0, g = 0, b = 0]: number[]) => r > 150 && g < 90 && b < 90;

test('burns a caption in only between its times, as the preview shows, or says why it cannot', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/add-text-to-video');
  // Left half red, right half blue, 2 s at 30 fps.
  const encoded = await page.evaluate(encodeClipInPage, {
    width: 320,
    height: 240,
    frames: 60,
    rate: 30,
  });
  console.warn(`[codecs] ${test.info().project.name} video=${encoded?.codec ?? 'none'}`);
  const buffer = Buffer.from(encoded ? await clipFromEncoded(encoded) : await syntheticClip(60));
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'trip.mp4', mimeType: 'video/mp4', buffer });

  const first = page.getByRole('region', { name: 'Caption 1' });
  await first.getByRole('textbox', { name: 'Text', exact: true }).fill('HELLO');
  await first.getByRole('textbox', { name: 'From' }).fill('0.5');
  await first.getByRole('textbox', { name: 'Until' }).fill('1.5');
  await first.getByRole('combobox', { name: 'Position' }).selectOption('center');
  const size = first.getByRole('slider', { name: 'Text size' });
  await size.press('End');
  for (let i = 0; i < 10; i += 1) await size.press('ArrowLeft');
  await expect(size).toHaveValue('25');
  await first.getByRole('radio', { name: 'Box' }).check({ force: true });
  await first.getByRole('textbox', { name: 'Outline or box colour', exact: true }).fill('#00ff00');
  await first.getByRole('slider', { name: 'Box opacity' }).press('End');

  const save = page.getByRole('button', { name: 'Save video' });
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

  // A 25% caption on a 240-line picture: 60 px text in a box padded by 18 px, centred, so the box
  // runs from y = 65 to 176 and about x = 45 to 275. The point (100, 72) is in its top padding,
  // over the red half.
  const point = { x: 100, y: 72 };
  const preview = page.getByRole('img', { name: /The frame at 0:01/ });
  const noPreview = page.getByText('This browser cannot show this video, so there is no preview.');
  await expect(preview.or(noPreview)).toBeVisible({ timeout: 30_000 });
  if (await preview.isVisible()) {
    await expect(preview).toHaveAccessibleName(/with 1 caption on show/);
    const shown = await preview.evaluate((canvas, at) => {
      const context = (canvas as HTMLCanvasElement).getContext('2d')!;
      return [...context.getImageData(at.x, at.y, 1, 1).data.slice(0, 3)];
    }, point);
    expect(isGreen(shown), `preview pixel ${shown.join(',')}`).toBe(true);
  }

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
  expect(name).toMatch(/^trip-captioned\.(mp4|webm)$/);
  if (name.endsWith('.webm')) {
    expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3);
    watch.assertClean();
    return;
  }
  const output = new Uint8Array(bytes);
  const result = await demux(bytesSource(output));
  const track = result.video!;
  const table = track.table;
  expect(table.count).toBe(60);
  expect(result.facts.video).toMatchObject({ width: 320, height: 240 });
  const pixels = await page.evaluate(pixelsInPage, {
    codec: track.codec,
    description: track.description ? Buffer.from(track.description).toString('base64') : '',
    samples: Array.from({ length: table.count }, (_, i) => ({
      data: Buffer.from(
        output.subarray(table.offset[i]!, table.offset[i]! + table.size[i]!),
      ).toString('base64'),
      key: table.sync[i] === 1,
      ts: Math.round(presentationTime(table, i) * 1e6),
    })),
    ...point,
    times: [0.2, 0.6, 1.0, 1.4, 1.8],
  });
  expect(pixels).not.toBeNull();
  if (pixels) {
    const [before, start, middle, late, after] = pixels;
    expect(isRed(before!), `0.2 s: ${before!.join(',')}`).toBe(true);
    expect(isGreen(start!), `0.6 s: ${start!.join(',')}`).toBe(true);
    expect(isGreen(middle!), `1.0 s: ${middle!.join(',')}`).toBe(true);
    expect(isGreen(late!), `1.4 s: ${late!.join(',')}`).toBe(true);
    expect(isRed(after!), `1.8 s: ${after!.join(',')}`).toBe(true);
  }
  watch.assertClean();
});

test('keeps the captions when the video is replaced', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/add-text-to-video');
  const input = page.locator('input[type="file"]').first();
  const small = Buffer.from(await syntheticClip(30));
  await input.setInputFiles({ name: 'first.mp4', mimeType: 'video/mp4', buffer: small });
  await expect(page.getByText('320 × 240')).toBeVisible();
  const text = page
    .getByRole('region', { name: 'Caption 1' })
    .getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('KEEP ME');
  await page.getByRole('button', { name: 'Add a caption' }).click();
  await expect(page.getByRole('region', { name: 'Caption 2' })).toBeVisible();

  const large = Buffer.from(await syntheticClip(30, 30, 640, 480));
  await input.setInputFiles({ name: 'second.mp4', mimeType: 'video/mp4', buffer: large });
  await expect(page.getByText('640 × 480')).toBeVisible();
  await expect(text).toHaveValue('KEEP ME');
  await expect(page.getByRole('region', { name: 'Caption 2' })).toBeVisible();
  watch.assertClean();
});
