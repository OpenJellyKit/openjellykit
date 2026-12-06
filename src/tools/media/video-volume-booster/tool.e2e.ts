import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import {
  clipFromEncoded,
  demux,
  encodeClipInPage,
  syntheticClip,
  writeVideoFile,
  type RawSample,
} from '@/engines/video-transcode';

/** The plain sentences the tool gives where this browser cannot change the sound. */
const CANNOT =
  /This browser cannot encode sound, so it cannot change the volume\.|This browser cannot re-encode video\.|could not read part of this file/;

type EncodedSound = {
  codec: string;
  description: string;
  sampleRate: number;
  channels: number;
  chunks: { ts: number; duration: number; data: string }[];
};

/**
 * Runs inside the page: two seconds of a 440 Hz tone at a quarter of full scale (-12 dBFS),
 * encoded with the page's AudioEncoder as AAC, else Opus. Null where there is neither.
 */
async function encodeToneInPage(seconds: number): Promise<EncodedSound | null> {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
  const toBase64 = (bytes: Uint8Array) => {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const sampleRate = 48000;
  const channels = 2;
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { codec, sampleRate, numberOfChannels: channels, bitrate: 128_000 };
    const ok = await AudioEncoder.isConfigSupported(config).then(
      (r) => r.supported === true,
      () => false,
    );
    if (!ok) continue;
    const chunks: EncodedSound['chunks'] = [];
    let description = '';
    let failed = false;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description;
        if (d) {
          const view = ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
            : new Uint8Array(d);
          description = toBase64(view);
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ ts: chunk.timestamp, duration: chunk.duration ?? 0, data: toBase64(data) });
      },
      error: () => {
        failed = true;
      },
    });
    encoder.configure(config);
    const block = 4800;
    const total = Math.round(seconds * sampleRate);
    for (let at = 0; at < total; at += block) {
      const frames = Math.min(block, total - at);
      const planar = new Float32Array(frames * channels);
      for (let i = 0; i < frames; i += 1) {
        const value = 0.25 * Math.sin((2 * Math.PI * 440 * (at + i)) / sampleRate);
        planar[i] = value;
        planar[frames + i] = value;
      }
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((at * 1e6) / sampleRate),
        data: planar,
      });
      if (encoder.state === 'configured') encoder.encode(data);
      data.close();
    }
    if (encoder.state === 'configured') await encoder.flush().catch(() => (failed = true));
    else failed = true;
    if (encoder.state !== 'closed') encoder.close();
    if (!failed && chunks.length > 0 && (description || codec === 'opus')) {
      return { codec, description, sampleRate, channels, chunks };
    }
  }
  return null;
}

/** AAC-LC, 48 kHz, stereo: an AudioSpecificConfig for packets that are not real sound. */
const SYNTHETIC_ASC = new Uint8Array([0x11, 0x90]);

function videoSamples(file: Uint8Array, demuxed: Awaited<ReturnType<typeof demux>>): RawSample[] {
  const table = demuxed.video!.table;
  return Array.from({ length: table.count }, (_, i) => ({
    data: file.subarray(table.offset[i]!, table.offset[i]! + table.size[i]!),
    key: table.sync[i] === 1,
    pts: table.cts[i]! / table.timescale,
    dts: table.dts[i]! / table.timescale,
    duration: table.duration[i]! / table.timescale,
  }));
}

test('makes the sound louder with the picture copied byte for byte, or says why it cannot', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-volume-booster');
  const picture = await page.evaluate(encodeClipInPage, {
    width: 128,
    height: 96,
    frames: 60,
    rate: 30,
  });
  const sound = await page.evaluate(encodeToneInPage, 2);
  console.warn(
    `[codecs] ${test.info().project.name} video=${picture?.codec ?? 'none'} sound=${sound?.codec ?? 'none'}`,
  );
  // The picture is only copied, so the synthetic clip serves where there is no video encoder.
  const clip = picture ? await clipFromEncoded(picture) : await syntheticClip(60);
  const clipped = await demux(bytesSource(clip));
  const samples = videoSamples(clip, clipped);
  const audio = sound
    ? {
        spec: {
          codec: sound.codec === 'opus' ? ('opus' as const) : ('aac' as const),
          sampleRate: sound.sampleRate,
          channels: sound.channels,
        },
        config: {
          codec: sound.codec,
          sampleRate: sound.sampleRate,
          numberOfChannels: sound.channels,
          ...(sound.description
            ? { description: new Uint8Array(Buffer.from(sound.description, 'base64')) }
            : {}),
        },
        samples: sound.chunks.map((c) => ({
          data: new Uint8Array(Buffer.from(c.data, 'base64')),
          key: true,
          pts: c.ts / 1e6,
          duration: c.duration / 1e6,
        })),
      }
    : {
        // No audio encoder in this browser: packets that are never decoded, as the tool refuses.
        spec: { codec: 'aac' as const, sampleRate: 48000, channels: 2 },
        config: {
          codec: 'mp4a.40.2',
          sampleRate: 48000,
          numberOfChannels: 2,
          description: SYNTHETIC_ASC,
        },
        samples: Array.from({ length: 94 }, (_, i) => ({
          data: new Uint8Array([0x21, 0x10, i & 0xff]),
          key: true,
          pts: (i * 1024) / 48000,
          duration: 1024 / 48000,
        })),
      };
  const input = await writeVideoFile({
    video: {
      spec: {
        codec: clipped.video!.codec.startsWith('vp09') ? 'vp9' : 'avc',
        width: clipped.facts.video!.width,
        height: clipped.facts.video!.height,
      },
      config: {
        codec: clipped.video!.codec,
        ...(clipped.video!.description ? { description: clipped.video!.description } : {}),
        codedWidth: clipped.facts.video!.width,
        codedHeight: clipped.facts.video!.height,
        ...(clipped.facts.video!.colorSpace ? { colorSpace: clipped.facts.video!.colorSpace } : {}),
      },
      samples,
    },
    audio,
  });

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'party.mp4', mimeType: 'video/mp4', buffer: Buffer.from(input) });
  const save = page.getByRole('button', { name: 'Change volume' });
  const cannot = page.getByText(CANNOT).first();
  await expect
    .poll(async () => (await save.isEnabled()) || (await cannot.isVisible()), { timeout: 30_000 })
    .toBe(true);
  if (!(await save.isEnabled())) {
    expect(sound).toBeNull();
    await expect(cannot).toBeVisible();
    watch.assertClean();
    return;
  }
  expect(sound).not.toBeNull();
  await expect(
    page.getByText('The picture is copied untouched: not a single frame is re-encoded.'),
  ).toBeVisible();
  // Ask for the most: the guard holds it to what fits under the tone's -12 dB peak.
  await page.getByRole('slider', { name: 'Volume change' }).press('End');
  await expect(page.getByText('+20 dB', { exact: true }).first()).toBeVisible();
  await save.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download.or(cannot)).toBeVisible({ timeout: 90_000 });
  await expect(download).toBeVisible();
  await expect(page.getByText(/Applied \+1[01](\.\d)? dB instead of \+20 dB/)).toBeVisible();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe('party-louder.mp4');
  const source = await demux(bytesSource(input));
  const output = new Uint8Array(bytes);
  const result = await demux(bytesSource(output));
  expect(source.facts.duration).toBeGreaterThanOrEqual(1.95);
  expect(source.facts.duration).toBeLessThanOrEqual(2.15);
  expect(result.facts.duration).toBeCloseTo(source.facts.duration!, 1);
  expect(result.audio).not.toBeNull();
  // The picture: the same samples, byte for byte.
  const before = samples.map((x) => Buffer.from(x.data).toString('base64'));
  const after = videoSamples(output, result).map((x) => Buffer.from(x.data).toString('base64'));
  expect(after).toEqual(before);
  watch.assertClean();
});
