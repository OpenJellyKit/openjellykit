import { bytesSource } from '@/engines/media-container';
import {
  demux,
  makeRequest,
  NO_CAPABILITIES,
  outputChoices,
  planJob,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import {
  codecFor,
  copiesToMp4,
  describeChoices,
  describeFacts,
  describePlan,
  outputName,
  progressLabel,
  requestFor,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: {
    avc: { codec: 'avc1.640028', hardware: false },
    vp9: { codec: 'vp09.00.40.08', hardware: false },
    vp8: { codec: 'vp8', hardware: false },
  },
  encodeAudio: {
    aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 },
    opus: { codec: 'opus', sampleRate: 48000, channels: 2 },
  },
};
const SAFARI: Capabilities = {
  ...CHROMIUM,
  decodeAudio: false,
  encodeVideo: { avc: { codec: 'avc1.640028', hardware: true } },
  encodeAudio: {},
};

function mov(family: 'avc' | 'hevc' = 'avc', over: Partial<SourceFacts> = {}): SourceFacts {
  return {
    container: 'mov',
    demuxed: true,
    notDemuxed: null,
    duration: 75,
    size: 40_000_000,
    video: {
      codec: family === 'avc' ? 'avc1.640028' : 'hvc1.2.4.L123.B0',
      family,
      width: 1920,
      height: 1080,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 4_000_000,
      frameCount: 2250,
      keyframes: [0, 1],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...over,
  };
}

function webm(): SourceFacts {
  const base = mov();
  return {
    ...base,
    container: 'webm',
    demuxed: false,
    notDemuxed: 'not-mp4',
    video: {
      ...base.video!,
      codec: 'vp8',
      family: 'vp8',
      matrix: null,
      keyframes: [],
      frameRate: null,
    },
    audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: null },
  };
}

const options = (over: Partial<Options> = {}): Options => ({
  format: 'mp4',
  webmCodec: 'vp9',
  method: 'auto',
  ...over,
});

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));

describe('requests', () => {
  it('maps the format and codec onto the engine', () => {
    expect(codecFor(options())).toBe('avc');
    expect(codecFor(options({ format: 'webm' }))).toBe('vp9');
    expect(codecFor(options({ format: 'webm', webmCodec: 'vp8' }))).toBe('vp8');
    expect(requestFor(options())).toMatchObject({ videoCodec: 'avc', reencode: false });
    expect(requestFor(options({ method: 'reencode' }))).toMatchObject({ reencode: true });
    // "Always re-encode" only applies to MP4; WebM is always re-encoded anyway.
    expect(requestFor(options({ format: 'webm', method: 'reencode' }))).toMatchObject({
      videoCodec: 'vp9',
      reencode: false,
    });
  });
});

describe('the lossless path', () => {
  it('copies an H.264 MOV into MP4 without any codecs', () => {
    expect(copiesToMp4(mov())).toBe(true);
    const plan = planJob(mov(), requestFor(options()), NO_CAPABILITIES);
    expect(plan).toMatchObject({ lossless: true, container: 'mp4', extension: 'mp4' });
    const readout = describePlan(plan, mov());
    expect(notes(readout.sections)).toEqual([s.lossless, s.soundCopied]);
    const stats = readout.sections[0];
    if (stats?.kind === 'stats') {
      expect(stats.stats[0]?.value).toBe(s.outputValue('mp4', 'avc', s.soundAac));
      expect(stats.stats[1]?.value).toBe(s.copied);
    }
    expect(progressLabel(plan)).toBe(s.copying);
  });

  it('re-encodes HEVC to H.264, and re-encodes H.264 only when asked', () => {
    expect(copiesToMp4(mov('hevc'))).toBe(false);
    const hevc = planJob(mov('hevc'), requestFor(options()), CHROMIUM);
    expect(hevc.video).toMatchObject({ mode: 'encode', codec: 'avc' });
    expect(notes(describePlan(hevc, mov('hevc')).sections)[0]).toBe(s.reencodedNote);
    const forced = planJob(mov(), requestFor(options({ method: 'reencode' })), CHROMIUM);
    expect(forced.video.mode).toBe('encode');
    expect(progressLabel(forced)).toBe(s.reencoding);
  });

  it('really copies: the samples of the new MP4 are the source’s', async () => {
    const avcc = new Uint8Array([
      1, 0x64, 0, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x1f, 1, 0, 2, 0x68, 0xee,
    ]);
    const bytes = await writeVideoFile({
      video: {
        spec: { codec: 'avc', width: 64, height: 48 },
        config: { codec: 'avc1.64001f', description: avcc, codedWidth: 64, codedHeight: 48 },
        samples: Array.from({ length: 12 }, (_, i) => ({
          data: new Uint8Array([0, 0, 0, 2, i === 0 ? 0x65 : 0x41, i]),
          key: i === 0,
          pts: i / 12,
          duration: 1 / 12,
        })),
      },
    });
    const source = bytesSource(bytes);
    const input = await demux(source);
    const plan = planJob(input.facts, requestFor(options()), NO_CAPABILITIES);
    const parts = await runPlan(source, input.facts, input, plan);
    const output = await demux(
      bytesSource(new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())),
    );
    expect(output.video?.table.count).toBe(12);
    expect(output.facts.video?.family).toBe('avc');
  });
});

describe('WebM', () => {
  it('re-encodes to VP9 or VP8 with Opus', () => {
    const vp9 = planJob(mov(), requestFor(options({ format: 'webm' })), CHROMIUM);
    expect(vp9).toMatchObject({ container: 'webm', extension: 'webm' });
    expect(vp9.video).toMatchObject({ mode: 'encode', codec: 'vp9' });
    const stats = describePlan(vp9, mov()).sections[0];
    if (stats?.kind === 'stats') {
      expect(stats.stats[0]?.value).toBe(s.outputValue('webm', 'vp9', s.soundOpus));
    }
    const vp8 = planJob(mov(), requestFor(options({ format: 'webm', webmCodec: 'vp8' })), CHROMIUM);
    expect(vp8.video).toMatchObject({ mode: 'encode', codec: 'vp8' });
  });

  it('says plainly when this browser has no such encoder', () => {
    expect(() => planJob(mov(), requestFor(options({ format: 'webm' })), SAFARI)).toThrow(
      'This browser has no VP9 encoder for this video.',
    );
  });
});

describe('what this browser can make', () => {
  it('lists every format with a reason when it is out', () => {
    const rows = describeChoices(outputChoices(mov(), makeRequest(), SAFARI), false);
    expect(rows.kind).toBe('rows');
    if (rows.kind === 'rows') {
      expect(rows.rows.map((r) => [r.label, r.value])).toEqual([
        [s.choiceName('mp4', 'avc'), s.available],
        [s.choiceName('webm', 'vp9'), s.whyNoEncoder('vp9')],
        [s.choiceName('webm', 'vp8'), s.whyNoEncoder('vp8')],
      ]);
    }
  });

  it('offers the copy even where nothing can be encoded', () => {
    const rows = describeChoices(outputChoices(mov(), makeRequest(), NO_CAPABILITIES), true);
    if (rows.kind === 'rows') {
      expect(rows.rows.map((r) => r.value)).toEqual([
        s.copyAvailable,
        s.whyNoWebcodecs,
        s.whyNoWebcodecs,
      ]);
    }
  });

  it('warns when a format would lose the sound', () => {
    const rows = describeChoices(outputChoices(webm(), makeRequest(), SAFARI), false);
    if (rows.kind === 'rows') expect(rows.rows[0]?.value).toBe(s.availableSilent);
    const plan = planJob(webm(), requestFor(options()), SAFARI);
    const said = notes(describePlan(plan, webm()).sections);
    expect(said).toContain(s.soundDropped);
    expect(said).toContain(s.notMp4);
  });

  it('names an unreadable picture', () => {
    const caps = { ...CHROMIUM, decodeVideo: false, playsInElement: false };
    const rows = describeChoices(outputChoices(mov('hevc'), makeRequest(), caps), false);
    if (rows.kind === 'rows') expect(rows.rows[0]?.value).toBe(s.whyCannotDecode);
  });
});

describe('names and facts', () => {
  it('changes the extension, marking a same-format copy', () => {
    expect(outputName('IMG_0042.MOV', 'mp4')).toBe('IMG_0042.mp4');
    expect(outputName('clip.mp4', 'mp4')).toBe('clip-converted.mp4');
    expect(outputName('录像 🎞.mkv', 'webm')).toBe('录像 🎞.webm');
    expect(outputName('noext', 'mp4')).toBe('noext.mp4');
  });

  it('describes the source', () => {
    expect(describeFacts(mov('hevc'))).toBe(s.facts('MOV', 'HEVC', '1:15'));
    expect(describeFacts({ ...mov(), video: null })).toBe(s.facts('MOV', s.unknownCodec, '1:15'));
    expect(describeFacts({ ...mov(), duration: null })).toBeUndefined();
  });
});
