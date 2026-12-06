import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { demux, rotationMatrix, writeVideoFile } from '@/engines/video-transcode';

const AVCC = [1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce];

/** Built here at run time with the tool's own writer; rotating never decodes the samples. */
async function sidewaysClip(): Promise<Buffer> {
  const bytes = await writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 320, height: 240, matrix: rotationMatrix(270) },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array(AVCC),
        codedWidth: 320,
        codedHeight: 240,
      },
      samples: Array.from({ length: 30 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 2, i === 0 ? 0x65 : 0x41, i]),
        key: i === 0,
        pts: i / 30,
        duration: 1 / 30,
      })),
    },
  });
  return Buffer.from(bytes);
}

/**
 * A real, decodable clip made in this browser: canvas frames through VideoEncoder (H.264), muxed
 * here; or, where that encoder is missing, a MediaRecorder recording. Null when neither exists.
 */
async function realClip(
  page: Page,
): Promise<{ name: string; type: string; buffer: Buffer } | null> {
  const encoded = await page.evaluate(async () => {
    if (typeof VideoEncoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
    const width = 128;
    const height = 96;
    const toBase64 = (bytes: Uint8Array) => {
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    };
    for (const codec of ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f']) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate: 400_000,
        framerate: 30,
        avc: { format: 'avc' },
      };
      const ok = await VideoEncoder.isConfigSupported(config).then(
        (r) => r.supported,
        () => false,
      );
      if (!ok) continue;
      const chunks: { key: boolean; ts: number; data: string }[] = [];
      let description = '';
      let failed = false;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          const d = meta?.decoderConfig?.description;
          if (d)
            description = toBase64(
              new Uint8Array(d instanceof ArrayBuffer ? d : (d as ArrayBufferView).buffer),
            );
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          chunks.push({ key: chunk.type === 'key', ts: chunk.timestamp, data: toBase64(data) });
        },
        error: () => {
          failed = true;
        },
      });
      encoder.configure(config);
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) return null;
      for (let i = 0; i < 30; i += 1) {
        context.fillStyle = '#d00';
        context.fillRect(0, 0, width / 2, height);
        context.fillStyle = '#00d';
        context.fillRect(width / 2, 0, width / 2, height);
        context.fillStyle = '#fff';
        context.fillRect(i * 3, 40, 8, 8);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30) });
        if (encoder.state === 'configured') encoder.encode(frame, { keyFrame: i % 15 === 0 });
        frame.close();
      }
      if (encoder.state === 'configured') await encoder.flush().catch(() => (failed = true));
      else failed = true;
      if (encoder.state !== 'closed') encoder.close();
      if (!failed && description && chunks.length > 0)
        return { codec, description, chunks, width, height };
    }
    return null;
  });
  if (encoded) {
    const bytes = await writeVideoFile({
      video: {
        spec: { codec: 'avc', width: encoded.width, height: encoded.height },
        config: {
          codec: encoded.codec,
          description: new Uint8Array(Buffer.from(encoded.description, 'base64')),
          codedWidth: encoded.width,
          codedHeight: encoded.height,
        },
        samples: encoded.chunks.map((c) => ({
          data: new Uint8Array(Buffer.from(c.data, 'base64')),
          key: c.key,
          pts: c.ts / 1e6,
          duration: 1 / 30,
        })),
      },
    });
    return { name: 'clip.mp4', type: 'video/mp4', buffer: Buffer.from(bytes) };
  }
  const recorded = await page.evaluate(async () => {
    if (typeof MediaRecorder === 'undefined') return null;
    const type = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    if (!type || !context || !('captureStream' in canvas)) return null;
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start(100);
    const started = performance.now();
    while (performance.now() - started < 1200) {
      context.fillStyle = `hsl(${Math.round(performance.now() - started) % 360} 80% 50%)`;
      context.fillRect(0, 0, 64, 48);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { type: type.split(';')[0] ?? type, base64: btoa(binary) };
  });
  if (!recorded || recorded.base64.length < 100) return null;
  const extension = recorded.type === 'video/mp4' ? 'mp4' : 'webm';
  return {
    name: `clip.${extension}`,
    type: recorded.type,
    buffer: Buffer.from(recorded.base64, 'base64'),
  };
}

/** The plain sentences the tool gives where this browser cannot re-encode a clip. */
const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|This browser cannot play this video file\.|This browser’s video codecs stopped responding/;

test('rotates by the setting without re-encoding', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/rotate-flip-video');
  const input = await sidewaysClip();
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'sideways.mp4', mimeType: 'video/mp4', buffer: input });
  await expect(page.getByText('shown turned 270°')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Rotate or flip' }).click();
  const { bytes } = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save sideways-rotated.mp4', exact: true })
      .click({ timeout: 60_000 }),
  );
  const output = await demux(bytesSource(new Uint8Array(bytes)));
  expect(output.facts.video?.rotation).toBe(0); // 270 + 90
  expect(output.video?.table.count).toBe(30);
  watch.assertClean();
});

test('flips by re-encoding, or says plainly why this browser cannot', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/rotate-flip-video');
  const clip = await realClip(page);
  test.skip(!clip, 'This browser can neither encode nor record a clip to test with.');
  if (!clip) return;
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: clip.name, mimeType: clip.type, buffer: clip.buffer });
  await page.getByText('None', { exact: true }).first().click();
  await page.getByText('Left to right', { exact: true }).click();
  await page.getByRole('button', { name: 'Rotate or flip' }).click();
  const download = page.getByRole('button', { name: /^Save clip-flipped\.\w+$/ });
  await expect(download.or(page.getByText(CANNOT))).toBeVisible({ timeout: 90_000 });
  if (await download.isVisible()) {
    const { name, bytes } = await savedFile(page, () => download.click());
    if (name.endsWith('.mp4')) {
      const output = await demux(bytesSource(new Uint8Array(bytes)));
      expect(output.facts.video?.family).toBe('avc');
      expect(output.video?.table.count).toBeGreaterThan(10);
    } else {
      expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML: a WebM
    }
  }
  watch.assertClean();
});
