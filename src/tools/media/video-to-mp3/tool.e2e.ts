import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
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

test('opens pre-configured for MP3 at 192 kbps and extracts a valid MP3 from an MP4', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/video-to-mp3');

  await expect(page.getByRole('combobox', { name: 'Save as' })).toHaveValue('mp3');
  await expect(page.getByRole('combobox', { name: 'MP3 bitrate' })).toHaveValue('192');

  const mp4 = await makeMp4WithAudio(1.5);
  const decodes = await page.evaluate(async (base64) => {
    try {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(data.buffer);
      return buffer.length > 0;
    } catch {
      return false;
    }
  }, mp4.toString('base64'));

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'lecture.mp4', mimeType: 'video/mp4', buffer: mp4 });
  await page.getByRole('button', { name: 'Extract audio' }).click();

  if (!decodes) {
    await expect(page.getByRole('region', { name: 'Files (1)' }).getByRole('alert')).toContainText(
      'This browser could not read the audio in this file.',
      { timeout: 60_000 },
    );
    watch.assertClean();
    return;
  }

  const { name, bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save lecture.mp3', exact: true }).click({ timeout: 60_000 }),
  );
  expect(name).toBe('lecture.mp3');

  const stream = readMp3Stream(bytes);
  expect(stream).not.toBeNull();
  expect(stream!.sampleRate).toBe(44_100);
  expect(stream!.channels).toBe(2);
  expect(stream!.bitrates).toEqual([192]);
  expect(stream!.tag).toMatchObject({
    kind: 'Info',
    crcMatches: true,
    musicCrcMatches: true,
  });

  watch.assertClean();
});
