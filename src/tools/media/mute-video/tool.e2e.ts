import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { demux, rotationMatrix, writeVideoFile } from '@/engines/video-transcode';

/*
 * The fixture is built here, at run time, by the same MP4 writer the tool uses: H.264-shaped
 * samples (the bytes are not a real picture; removing the sound never decodes them) and AAC
 * packets. Nothing about it depends on the browser, so every browser runs the lossless path.
 */
const AVCC = [1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce];

async function phoneClip(withSound: boolean): Promise<Buffer> {
  const bytes = await writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 320, height: 240, matrix: rotationMatrix(90) },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array(AVCC),
        codedWidth: 320,
        codedHeight: 240,
      },
      samples: Array.from({ length: 60 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 3, i % 30 === 0 ? 0x65 : 0x41, i, 0x80]),
        key: i % 30 === 0,
        pts: i / 30,
        duration: 1 / 30,
      })),
    },
    ...(withSound
      ? {
          audio: {
            spec: { codec: 'aac' as const, sampleRate: 48000, channels: 2 },
            config: { codec: 'mp4a.40.2', description: new Uint8Array([0x11, 0x90]) },
            samples: Array.from({ length: 94 }, (_, i) => ({
              data: new Uint8Array([0x21, i]),
              key: true,
              pts: (i * 1024) / 48000,
              duration: 1024 / 48000,
            })),
          },
        }
      : {}),
  });
  return Buffer.from(bytes);
}

test('removes the sound and copies the picture untouched', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/mute-video');
  const input = await phoneClip(true);
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'IMG_0042.MOV', mimeType: 'video/quicktime', buffer: input });
  await page.getByRole('button', { name: 'Remove sound' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save IMG_0042-muted.mp4', exact: true })
      .click({ timeout: 60_000 }),
  );
  expect(name).toBe('IMG_0042-muted.mp4');
  const before = await demux(bytesSource(new Uint8Array(input)));
  const after = await demux(bytesSource(new Uint8Array(bytes)));
  expect(after.facts.audio).toBeNull();
  expect(after.facts.video?.rotation).toBe(90);
  expect(after.video?.table.count).toBe(60);
  for (let i = 0; i < 60; i += 1) {
    const a = before.video!.table;
    const b = after.video!.table;
    expect(bytes.subarray(b.offset[i]!, b.offset[i]! + b.size[i]!)).toEqual(
      input.subarray(a.offset[i]!, a.offset[i]! + a.size[i]!),
    );
  }
  watch.assertClean();
});

test('says so when a video is already silent', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/mute-video');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'quiet.mp4', mimeType: 'video/mp4', buffer: await phoneClip(false) });
  await page.getByRole('button', { name: 'Remove sound' }).click();
  await expect(page.getByText('This video has no sound to remove.')).toBeVisible({
    timeout: 30_000,
  });
  watch.assertClean();
});
