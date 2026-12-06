import type { Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { demux, presentationTime, writeVideoFile } from '@/engines/video-transcode';

const AVCC = [1, 0x4d, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x4d, 0, 0x1f, 1, 0, 2, 0x68, 0xee];

/**
 * 10 s at 25 fps with a keyframe every 2 s and AAC sound, built here at run time with the tool's
 * own writer. The samples are H.264-shaped but not a real picture: a fast cut never decodes them,
 * and a browser that cannot show the preview still lets the times be typed.
 */
async function tenSeconds(): Promise<Buffer> {
  const bytes = await writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 160, height: 90 },
      config: {
        codec: 'avc1.4d001f',
        description: new Uint8Array(AVCC),
        codedWidth: 160,
        codedHeight: 90,
      },
      samples: Array.from({ length: 250 }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 3, i % 50 === 0 ? 0x65 : 0x41, i & 0xff, i >> 8]),
        key: i % 50 === 0,
        pts: i / 25,
        duration: 1 / 25,
      })),
    },
    audio: {
      spec: { codec: 'aac', sampleRate: 48000, channels: 2 },
      config: { codec: 'mp4a.40.2', description: new Uint8Array([0x11, 0x90]) },
      samples: Array.from({ length: 468 }, (_, i) => ({
        data: new Uint8Array([0x21, i & 0xff, i >> 8]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: 1024 / 48000,
      })),
    },
  });
  return Buffer.from(bytes);
}

/** A real H.264 clip encoded from canvas frames in this browser, or null where it cannot. */
async function encodedClip(page: Page): Promise<Buffer | null> {
  const encoded = await page.evaluate(async () => {
    if (typeof VideoEncoder !== 'function' || typeof OffscreenCanvas !== 'function') return null;
    const toBase64 = (bytes: Uint8Array) => {
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    };
    for (const codec of ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f']) {
      const config: VideoEncoderConfig = {
        codec,
        width: 128,
        height: 96,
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
      const canvas = new OffscreenCanvas(128, 96);
      const context = canvas.getContext('2d');
      if (!context) return null;
      for (let i = 0; i < 90; i += 1) {
        context.fillStyle = `hsl(${i * 4} 80% 50%)`;
        context.fillRect(0, 0, 128, 96);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30) });
        if (encoder.state === 'configured') encoder.encode(frame, { keyFrame: i % 30 === 0 });
        frame.close();
      }
      if (encoder.state === 'configured') await encoder.flush().catch(() => (failed = true));
      else failed = true;
      if (encoder.state !== 'closed') encoder.close();
      if (!failed && description && chunks.length > 0) return { codec, description, chunks };
    }
    return null;
  });
  if (!encoded) return null;
  const bytes = await writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 128, height: 96 },
      config: {
        codec: encoded.codec,
        description: new Uint8Array(Buffer.from(encoded.description, 'base64')),
        codedWidth: 128,
        codedHeight: 96,
      },
      samples: encoded.chunks.map((c) => ({
        data: new Uint8Array(Buffer.from(c.data, 'base64')),
        key: c.key,
        pts: c.ts / 1e6,
        duration: 1 / 30,
      })),
    },
  });
  return Buffer.from(bytes);
}

const CANNOT =
  /This browser cannot re-encode video\.|This browser cannot read the picture in this file\.|This browser cannot encode video of|This browser’s video codecs stopped responding/;

async function load(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name, mimeType: 'video/mp4', buffer });
  // The plan is shown once the file is read and the browser asked what it can encode.
  await expect(page.getByText('Estimated size', { exact: true })).toBeVisible({ timeout: 30_000 });
}

test('a fast cut starts at the keyframe it shows, and keeps everything up to the end', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/trim-video');
  await load(page, 'beach.mp4', await tenSeconds());
  await page.getByRole('textbox', { name: 'Start' }).fill('3.3');
  await page.getByRole('textbox', { name: 'End' }).fill('7.5');
  await expect(page.getByText('so this clip starts at 0:02')).toBeVisible();
  await expect(
    page.getByText('Lossless: the picture and sound are copied untouched'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save clip' }).click();
  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download clip' }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('beach-clip.mp4');
  const output = await demux(bytesSource(new Uint8Array(bytes)));
  expect(output.facts.duration).toBeCloseTo(5.5, 2);
  expect(output.video?.table.count).toBe(138); // frames 50 to 187
  expect(output.facts.audio?.family).toBe('aac');
  watch.assertClean();
});

test('names a time it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/trim-video');
  await load(page, 'beach.mp4', await tenSeconds());
  await page.getByRole('textbox', { name: 'Start' }).fill('soon');
  await expect(page.getByText('soon')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save clip' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Start' }).fill('9');
  await page.getByRole('textbox', { name: 'End' }).fill('4');
  await expect(page.getByText('The end of the clip must come after its start.')).toBeVisible();
  watch.assertClean();
});

test('an exact cut re-encodes from the frame chosen, or says plainly why it cannot', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/trim-video');
  const clip = await encodedClip(page);
  // Without an H.264 encoder, the synthetic file still asks for an exact cut: the planner must
  // then refuse in words (or, where WebCodecs exists but cannot read it, say that).
  await load(page, 'clip.mp4', clip ?? (await tenSeconds()));
  await page.getByRole('textbox', { name: 'Start' }).fill('0.5');
  await page.getByRole('textbox', { name: 'End' }).fill('2.5');
  await page.getByText('Exact, re-encoded', { exact: true }).click();
  const save = page.getByRole('button', { name: 'Save clip' });
  const cannot = page.getByText(CANNOT).first();
  // The exact plan is ready when saving is possible, or refused in words.
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 15_000 })
    .toBe(true);
  if (!clip || !(await save.isEnabled())) {
    // Nothing decodable to cut, or a browser that cannot re-encode: the verdict must be in words.
    if (!(await save.isEnabled())) await expect(cannot).toBeVisible();
    watch.assertClean();
    return;
  }
  await save.click();
  const download = page.getByRole('button', { name: 'Download clip' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  if (await download.isVisible()) {
    const { bytes } = await savedFile(page, () => download.click());
    if (bytes.readUInt32BE(0) === 0x1a45dfa3) {
      expect(bytes.length).toBeGreaterThan(200); // WebM
    } else {
      const output = await demux(bytesSource(new Uint8Array(bytes)));
      expect(output.facts.duration).toBeCloseTo(2, 1);
      // Re-encoded from 0.5 s: about 60 frames at 30 fps, starting with a keyframe.
      expect(output.video?.table.count).toBeGreaterThanOrEqual(58);
      expect(output.video?.table.sync[0]).toBe(1);
    }
  }
  watch.assertClean();
});

/** How the stand-in codecs behave for the job (they always pass the engine's test encode). */
type FakeCodecs = 'stalled-encoder' | 'stalled-decoder' | 'slow-reordering-encoder';

/**
 * Stand-ins for the browser's video codecs, put into every worker the page starts by prefixing
 * the bundler's worker bootstrap. They answer the engine's small test encode (320 × 240) like
 * working codecs; for the job itself, a stalled one takes frames and never returns anything or
 * settles a flush (what some real browsers do), and the slow reordering encoder hands its chunks
 * over late and in decode order with B-frames, P before the two B frames shown before it (what
 * Firefox's H.264 encoder does on a busy Linux machine).
 */
function fakeCodecs(mode: FakeCodecs): string {
  return `(() => {
  const MODE = ${JSON.stringify(mode)};
  const AVCC = ${JSON.stringify(AVCC)};
  if (typeof self.VideoFrame !== 'function' || typeof self.EncodedVideoChunk !== 'function') return;
  const supported = (config) => Promise.resolve({ supported: true, config });
  const reorder = MODE === 'slow-reordering-encoder';
  const delay = reorder ? 15 : 0;
  class Encoder {
    static isConfigSupported(config) { return supported(config); }
    constructor(init) {
      this.init = init;
      this.state = 'unconfigured';
      this.encodeQueueSize = 0;
      this.frames = 0;
      this.sent = 0;
      this.held = [];
      this.chain = Promise.resolve();
    }
    configure(config) {
      this.config = config;
      this.state = 'configured';
      this.stalled = MODE === 'stalled-encoder' && config.width !== 320;
    }
    encode(frame, options) {
      this.encodeQueueSize += 1;
      if (this.stalled) return;
      const key = this.frames === 0 || Boolean(options && options.keyFrame);
      this.frames += 1;
      const entry = { key, timestamp: frame.timestamp, duration: frame.duration ?? undefined };
      if (!reorder || key) {
        this.release();
        this.emit(entry);
      } else {
        this.held.push(entry);
        if (this.held.length === 3) this.release();
      }
    }
    release() {
      const held = this.held;
      this.held = [];
      const last = held.pop();
      if (last) this.emit(last);
      for (const entry of held) this.emit(entry);
    }
    emit(entry) {
      const first = this.sent === 0;
      this.sent += 1;
      const chunk = new EncodedVideoChunk({
        type: entry.key ? 'key' : 'delta',
        timestamp: entry.timestamp,
        duration: entry.duration,
        data: new Uint8Array([0, 0, 0, 3, entry.key ? 0x65 : 0x41, this.sent & 255, this.sent >> 8]),
      });
      const c = this.config;
      const description = c.codec.startsWith('avc1') ? new Uint8Array(AVCC) : undefined;
      const meta = first
        ? { decoderConfig: { codec: c.codec, codedWidth: c.width, codedHeight: c.height, description } }
        : {};
      this.chain = this.chain
        .then(() => new Promise((done) => setTimeout(done, delay)))
        .then(() => {
          this.encodeQueueSize -= 1;
          if (this.state === 'configured') this.init.output(chunk, meta);
        });
    }
    flush() {
      if (this.stalled) return new Promise(() => {});
      this.release();
      return this.chain.then(() => undefined);
    }
    close() { this.state = 'closed'; }
    reset() {}
  }
  class Decoder {
    static isConfigSupported(config) { return supported(config); }
    constructor(init) {
      this.init = init;
      this.state = 'unconfigured';
      this.decodeQueueSize = 0;
      this.chain = Promise.resolve();
    }
    configure(config) {
      this.config = config;
      this.state = 'configured';
      this.stalled = MODE === 'stalled-decoder' && config.codedWidth !== 320;
    }
    decode(chunk) {
      this.decodeQueueSize += 1;
      if (this.stalled) return;
      const width = this.config.codedWidth || 320;
      const height = this.config.codedHeight || 240;
      const data = new Uint8Array(width * height * 1.5).fill(128);
      const timestamp = chunk.timestamp;
      const duration = chunk.duration ?? undefined;
      this.chain = this.chain
        .then(() => new Promise((done) => setTimeout(done, 0)))
        .then(() => {
          this.decodeQueueSize -= 1;
          if (this.state !== 'configured') return;
          this.init.output(
            new VideoFrame(data, { format: 'I420', codedWidth: width, codedHeight: height, timestamp, duration }),
          );
        });
    }
    flush() {
      if (this.stalled) return new Promise(() => {});
      return this.chain.then(() => undefined);
    }
    close() { this.state = 'closed'; }
    reset() {}
  }
  self.VideoEncoder = Encoder;
  self.VideoDecoder = Decoder;
})();
`;
}

/** Opens the tool with stand-in codecs, or skips where the browser has no WebCodecs at all. */
async function openWithFakeCodecs(page: Page, mode: FakeCodecs, [start, end] = ['0.5', '2.5']) {
  await page.route(
    (url) => url.pathname.includes('/turbopack-worker-'),
    async (route) => {
      const response = await route.fetch();
      const body = `${fakeCodecs(mode)}\n${await response.text()}`;
      await route.fulfill({ response, body });
    },
  );
  await openTool(page, 'media/trim-video');
  test.skip(
    !(await page.evaluate(() => typeof VideoFrame === 'function')),
    'This browser has no WebCodecs: there are no codecs to stand in for.',
  );
  await load(page, 'beach.mp4', await tenSeconds());
  await page.getByRole('textbox', { name: 'Start' }).fill(start);
  await page.getByRole('textbox', { name: 'End' }).fill(end);
  await page.getByText('Exact, re-encoded', { exact: true }).click();
  const save = page.getByRole('button', { name: 'Save clip' });
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await save.click();
}

test.describe('stand-in codecs', () => {
  // The site's service worker would answer the worker's script itself, out of reach of the route.
  test.use({ serviceWorkers: 'block' });

  for (const stalled of ['encoder', 'decoder'] as const) {
    test(`a stalled ${stalled} ends the exact cut in words, not a progress bar for ever`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const watch = watchPage(page);
      await openWithFakeCodecs(page, `stalled-${stalled}`);
      const alert = page.getByRole('alert').filter({ hasText: 'stopped responding' });
      await expect(alert).toContainText(
        'This browser’s video codecs stopped responding, so the video was not re-encoded.',
        { timeout: 60_000 },
      );
      await expect(alert).toContainText('Nothing was decoded or encoded for 20 seconds');
      await expect(alert).toContainText('a fast cut at a keyframe still work here');
      await expect(page.getByRole('button', { name: 'Download clip' })).toHaveCount(0);
      // What still works does: the fast cut copies the samples without any codec.
      await page.getByText('Fast, at a keyframe', { exact: true }).click();
      await page.getByRole('button', { name: 'Save clip' }).click();
      await expect(page.getByRole('button', { name: 'Download clip' })).toBeVisible({
        timeout: 30_000,
      });
      watch.assertClean();
    });
  }

  test('a slow encoder with B-frames loses no frame, and the clip starts at zero', async ({
    page,
  }) => {
    const watch = watchPage(page);
    // From frame 12 (0.48 s) up to frame 62 (2.48 s), so every frame is whole.
    await openWithFakeCodecs(page, 'slow-reordering-encoder', ['0.48', '2.48']);
    const { bytes } = await savedFile(page, () =>
      page.getByRole('button', { name: 'Download clip' }).click({ timeout: 60_000 }),
    );
    const output = await demux(bytesSource(new Uint8Array(bytes)));
    const table = output.video?.table;
    // Every one of the 50 frames, shown 1/25 s apart from zero.
    expect(table?.count).toBe(50);
    expect(table?.sync[0]).toBe(1);
    const shown = Array.from({ length: table?.count ?? 0 }, (_, i) =>
      table ? Math.round(presentationTime(table, i) * 25) : -1,
    );
    expect(shown.slice(0, 4)).toEqual([0, 3, 1, 2]);
    expect([...shown].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    expect(output.facts.duration).toBeCloseTo(2, 2);
    watch.assertClean();
  });
});
