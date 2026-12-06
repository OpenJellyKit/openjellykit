import type { Page } from '@playwright/test';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { expect, openTool, savedFile, test, watchPage, wavSeconds } from '@e2e/support';
import { bytesSource } from '@/engines/media-container';
import { demux, syntheticClip, writeVideoFile, type RawSample } from '@/engines/video-transcode';
import { readMp3Stream } from '@/lib/vendor/mp3-format';

const SILENT_AAC_FRAME = new Uint8Array([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);
const AAC_LC_44100_STEREO_ASC = new Uint8Array([0x12, 0x10]);

async function makeMp4WithAudio(seconds: number): Promise<Buffer> {
  const sampleRate = 44_100;
  const frameSamples = 1024;
  const audioFrames = Math.ceil((seconds * sampleRate) / frameSamples);
  const videoFrames = Math.max(2, Math.round(seconds * 30));
  const clip = await syntheticClip(videoFrames);
  const demuxed = await demux(bytesSource(clip));
  const table = demuxed.video!.table;
  const videoSamples: RawSample[] = Array.from({ length: table.count }, (_, i) => ({
    data: clip.subarray(table.offset[i]!, table.offset[i]! + table.size[i]!),
    key: table.sync[i] === 1,
    pts: table.cts[i]! / table.timescale,
    dts: table.dts[i]! / table.timescale,
    duration: table.duration[i]! / table.timescale,
  }));
  const audioSamples: RawSample[] = Array.from({ length: audioFrames }, (_, i) => ({
    data: SILENT_AAC_FRAME,
    key: true,
    pts: (i * frameSamples) / sampleRate,
    duration: frameSamples / sampleRate,
  }));
  const bytes = await writeVideoFile({
    video: {
      spec: {
        codec: 'avc',
        width: demuxed.facts.video!.width,
        height: demuxed.facts.video!.height,
      },
      config: {
        codec: demuxed.video!.codec,
        ...(demuxed.video!.description ? { description: demuxed.video!.description } : {}),
        codedWidth: demuxed.facts.video!.width,
        codedHeight: demuxed.facts.video!.height,
      },
      samples: videoSamples,
    },
    audio: {
      spec: { codec: 'aac', sampleRate, channels: 2 },
      config: {
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: 2,
        description: AAC_LC_44100_STEREO_ASC,
      },
      samples: audioSamples,
    },
  });
  return Buffer.from(bytes);
}

/** Fallback audio-only MP4 container if needed by decoder check. */
function makeAudioMp4(seconds: number): Buffer {
  const sampleRate = 44_100;
  const frameSamples = 1024;
  const frameCount = Math.ceil((seconds * sampleRate) / frameSamples);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    fastStart: 'in-memory',
    audio: { codec: 'aac', numberOfChannels: 2, sampleRate },
  });
  for (let i = 0; i < frameCount; i += 1) {
    muxer.addAudioChunkRaw(
      SILENT_AAC_FRAME,
      'key',
      Math.round((i * frameSamples * 1_000_000) / sampleRate),
      Math.round((frameSamples * 1_000_000) / sampleRate),
      i === 0
        ? {
            decoderConfig: {
              codec: 'mp4a.40.2',
              numberOfChannels: 2,
              sampleRate,
              description: AAC_LC_44100_STEREO_ASC,
            },
          }
        : undefined,
    );
  }
  muxer.finalize();
  return Buffer.from(target.buffer);
}

async function canDecodeInPage(page: Page, bytes: Buffer): Promise<boolean> {
  return page.evaluate(async (base64) => {
    try {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(data.buffer);
      return buffer.length > 0;
    } catch {
      return false;
    }
  }, bytes.toString('base64'));
}

test('defaults to WAV 16-bit and also extracts MP3 when MP3 format is chosen', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/extract-audio-from-video');

  await expect(page.getByRole('combobox', { name: 'Save as' })).toHaveValue('wav');
  await expect(page.getByRole('combobox', { name: 'MP3 bitrate' })).toHaveCount(0);

  const mp4 = await makeMp4WithAudio(2);
  const usable = (await canDecodeInPage(page, mp4)) ? mp4 : makeAudioMp4(2);
  const decodes = await canDecodeInPage(page, usable);

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: usable });
  await page.getByRole('button', { name: 'Extract audio' }).click();

  if (!decodes) {
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'This browser could not read the audio in this file.',
      { timeout: 60_000 },
    );
    watch.assertClean();
    return;
  }

  // Default path: WAV 16-bit.
  const wav = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save clip.wav', exact: true }).click({ timeout: 60_000 }),
  );
  expect(wav.name).toBe('clip.wav');
  expect(wav.bytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
  expect(Math.abs(wavSeconds(wav.bytes) - 2)).toBeLessThan(0.2);

  // Switch to MP3 at 256 kbps + trim 0:00 to 0:01 + mono.
  await openTool(page, 'media/extract-audio-from-video');
  await page.getByRole('combobox', { name: 'Save as' }).selectOption('mp3');
  await expect(page.getByRole('combobox', { name: 'MP3 bitrate' })).toHaveValue('192');
  await page.getByRole('combobox', { name: 'MP3 bitrate' }).selectOption('256');
  await page.getByRole('textbox', { name: 'End at' }).fill('0:01');
  await page.getByText('Mono', { exact: true }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: usable });
  await page.getByRole('button', { name: 'Extract audio' }).click();

  const mp3 = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save clip.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(mp3.name).toBe('clip.mp3');
  const stream = readMp3Stream(mp3.bytes);
  expect(stream).not.toBeNull();
  expect(stream!.channels).toBe(1);
  expect(stream!.bitrates).toEqual([256]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    crcMatches: true,
    musicCrcMatches: true,
  });

  watch.assertClean();
});
