import { bytesSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  AUDIO_PREROLL,
  addRotation,
  applyTransform,
  audioRange,
  avcCodecString,
  avcLevel,
  chooseBitrate,
  copyTiming,
  demux,
  describeMatrix,
  editBox,
  editStart,
  evenSize,
  frameSlots,
  frameTransform,
  keyframeAtOrBefore,
  keyframeFor,
  listBoxes,
  makeRequest,
  makeTable,
  matrixFromFixed,
  opusHeadFromDops,
  outputTime,
  patchMoov,
  PieceWriter,
  planJob,
  prepareJob,
  presentationTime,
  rectToCoded,
  resolveRange,
  rotateMatrix,
  rotationMatrix,
  runPlan,
  videoRange,
  vp9CodecString,
  writableColorSpace,
  writeVideoFile,
  type Capabilities,
  type RawSample,
  type SourceFacts,
} from './index';
import { s } from './strings';

/* ------------------------------------------------------------------ fixtures */

const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xda, 0x02, 0x80, 0xbf, 0xe5, 0x84];
const PPS = [0x68, 0xce, 0x3c, 0x80];
const AVCC = new Uint8Array([
  1,
  0x42,
  0xc0,
  0x1e,
  0xff,
  0xe1,
  0,
  SPS.length,
  ...SPS,
  1,
  0,
  PPS.length,
  ...PPS,
]);
const ASC = new Uint8Array([0x11, 0x90]); // AAC LC, 48 kHz, stereo

/** A fake H.264 sample: a 4-byte length and a NAL header, then a payload that names the frame. */
function frame(index: number, key: boolean): Uint8Array {
  return new Uint8Array([0, 0, 0, 4, key ? 0x65 : 0x41, index & 0xff, (index >> 8) & 0xff, 0x80]);
}

/**
 * A 30 fps video with a keyframe every `gop` frames, optionally coded with B-frames (decode order
 * I P B B, shown two frames late, with an edit that shows frame 0 at zero), and AAC packets with
 * 2112 samples of encoder priming hidden by an edit.
 */
async function buildMp4(options: {
  frames: number;
  gop?: number;
  bFrames?: boolean;
  audio?: boolean;
  rotation?: 0 | 90 | 180 | 270;
}): Promise<Uint8Array> {
  const gop = options.gop ?? 30;
  const fps = 30;
  const video: RawSample[] = [];
  if (options.bFrames) {
    // Display order within each group of 3 after the keyframe: P(i+2) B(i) B(i+1).
    const order: number[] = [];
    for (let start = 0; start < options.frames; start += gop) {
      const end = Math.min(options.frames, start + gop);
      order.push(start);
      for (let i = start + 1; i < end; i += 3) {
        const p = Math.min(end - 1, i + 2);
        order.push(p);
        for (let b = i; b < p; b += 1) order.push(b);
      }
    }
    order.forEach((shown, decodeIndex) => {
      video.push({
        data: frame(shown, shown % gop === 0),
        key: shown % gop === 0,
        dts: decodeIndex / fps,
        pts: (shown + 2) / fps,
        duration: 1 / fps,
      });
    });
  } else {
    for (let i = 0; i < options.frames; i += 1) {
      video.push({
        data: frame(i, i % gop === 0),
        key: i % gop === 0,
        pts: i / fps,
        duration: 1 / fps,
      });
    }
  }
  const seconds = options.frames / fps;
  const audio: RawSample[] = [];
  const priming = 2112;
  if (options.audio) {
    const packets = Math.ceil((seconds * 48000 + priming) / 1024);
    for (let i = 0; i < packets; i += 1) {
      audio.push({
        data: new Uint8Array([0x21, i & 0xff, (i >> 8) & 0xff]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: 1024 / 48000,
      });
    }
  }
  return writeVideoFile({
    video: {
      spec: {
        codec: 'avc',
        width: 320,
        height: 240,
        matrix: rotationMatrix(options.rotation ?? 0),
      },
      config: { codec: 'avc1.42c01e', description: AVCC, codedWidth: 320, codedHeight: 240 },
      samples: video,
    },
    ...(options.audio
      ? {
          audio: {
            spec: { codec: 'aac' as const, sampleRate: 48000, channels: 2 },
            config: {
              codec: 'mp4a.40.2',
              description: ASC,
              sampleRate: 48000,
              numberOfChannels: 2,
            },
            samples: audio,
          },
        }
      : {}),
    edits: {
      video: { empty: 0, mediaTime: options.bFrames ? 2 / fps : 0, duration: seconds },
      ...(options.audio
        ? { audio: { empty: 0, mediaTime: priming / 48000, duration: seconds } }
        : {}),
    },
  });
}

const NO_CODECS: Capabilities = {
  webCodecs: false,
  decodeVideo: false,
  decodeAudio: false,
  playsInElement: true,
  encodeVideo: {},
  encodeAudio: {},
};
const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: {
    avc: { codec: 'avc1.64001f', hardware: true },
    vp9: { codec: 'vp09.00.30.08', hardware: false },
    vp8: { codec: 'vp8', hardware: false },
  },
  encodeAudio: {
    aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 },
    opus: { codec: 'opus', sampleRate: 48000, channels: 2 },
  },
};
/** Safari before AudioEncoder: H.264 in and out, no audio codecs. */
const SAFARI: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: false,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.64001f', hardware: true } },
  encodeAudio: {},
};
/** Firefox on a computer: VP8/VP9 and H.264 out, Opus but no AAC encoder. */
const FIREFOX: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: {
    avc: { codec: 'avc1.42001f', hardware: false },
    vp9: { codec: 'vp09.00.30.08', hardware: false },
    vp8: { codec: 'vp8', hardware: false },
  },
  encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
};
/** Firefox for Android: no WebCodecs at all. */
const FIREFOX_ANDROID = NO_CODECS;

function mp4Facts(overrides: Partial<SourceFacts> = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 10,
    size: 10_000_000,
    video: {
      codec: 'avc1.64001f',
      family: 'avc',
      width: 1280,
      height: 720,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 7_000_000,
      frameCount: 300,
      keyframes: [0, 2, 4, 6, 8],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...overrides,
  };
}

function webmFacts(): SourceFacts {
  const base = mp4Facts();
  return {
    ...base,
    container: 'webm',
    demuxed: false,
    notDemuxed: 'not-mp4',
    video: base.video
      ? { ...base.video, codec: 'vp8', family: 'vp8', matrix: null, keyframes: [] }
      : null,
    audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: 96_000 },
  };
}

/* ------------------------------------------------------------------ timeline */

describe('sample tables', () => {
  // Decode order I P B B; shown two frames late; edit shows frame 0 at zero.
  const table = makeTable({
    timescale: 30,
    dts: [0, 1, 2, 3, 4, 5, 6, 7],
    cts: [2, 5, 3, 4, 6, 9, 7, 8],
    duration: [1, 1, 1, 1, 1, 1, 1, 1],
    sync: [1, 0, 0, 0, 1, 0, 0, 0],
    mediaStart: 2,
  });

  it('applies the edit list to presentation times', () => {
    expect(presentationTime(table, 0)).toBe(0);
    expect(presentationTime(table, 1)).toBeCloseTo(0.1, 9);
    expect(presentationTime(table, 4)).toBeCloseTo(4 / 30, 9);
  });

  it('finds the keyframe at or before a time', () => {
    expect(keyframeAtOrBefore(table, 0)).toBe(0);
    expect(keyframeAtOrBefore(table, 0.13)).toBe(0);
    expect(keyframeAtOrBefore(table, 4 / 30)).toBe(4);
    expect(keyframeAtOrBefore(table, 4 / 30 - 1e-6)).toBe(4); // within the tolerance
    expect(keyframeAtOrBefore(table, -5)).toBe(0); // before the first: the first
  });

  it('includes every sample decoded before the last frame shown in range', () => {
    // Up to 0.12 s: frames 0..3 shown, decode indexes 0..3 (P at index 1 shows at 0.1).
    expect(videoRange(table, 0, 0.12)).toEqual({ first: 0, last: 3 });
    // [0.14, 0.2): starts from keyframe 4 (shown at 4/30); frame 5 is decode index 6, and
    // frame 7 (decode index 5, decoded before it) is needed too.
    expect(videoRange(table, 0.14, 0.2)).toEqual({ first: 4, last: 6 });
  });

  it('reads edits: empty stretches, then the first real edit', () => {
    expect(editStart([], 600)).toEqual({ mediaStart: 0, delay: 0 });
    expect(
      editStart(
        [
          { segmentDuration: 300, mediaTime: -1 },
          { segmentDuration: 6000, mediaTime: 1024 },
        ],
        600,
      ),
    ).toEqual({
      mediaStart: 1024,
      delay: 0.5,
    });
  });

  it('times copied samples from zero with an edit at the cut', () => {
    const range = videoRange(table, 4 / 30, 0.3);
    const timing = copyTiming(table, range, 4 / 30, 0.1);
    expect(Array.from(timing.dts)).toEqual(
      [0, 1 / 30, 2 / 30, 3 / 30].map((x) => expect.closeTo(x, 9) as unknown as number),
    );
    // Composition offsets carry over: the keyframe is shown 2/30 after it is decoded.
    expect(timing.pts[0]).toBeCloseTo(2 / 30, 9);
    expect(timing.edit.mediaTime).toBeCloseTo(2 / 30, 9);
    expect(timing.edit).toMatchObject({ empty: 0, duration: 0.1 });
  });

  it('shows a track that ends early only as long as it lasts', () => {
    const short = makeTable({
      timescale: 10,
      dts: [0, 1],
      cts: [0, 1],
      duration: [1, 1],
      sync: [1, 1],
    });
    expect(copyTiming(short, { first: 0, last: 1 }, 0, 5).edit.duration).toBeCloseTo(0.2, 9);
    expect(copyTiming(short, { first: 0, last: 1 }, 0.05, 0.1).edit.duration).toBeCloseTo(0.1, 9);
  });

  it('shifts negative composition offsets instead of writing them', () => {
    const negative = makeTable({
      timescale: 10,
      dts: [0, 1, 2],
      cts: [0, -1, 2],
      duration: [1, 1, 1],
      sync: [1, 0, 0],
    });
    const timing = copyTiming(negative, { first: 0, last: 2 }, 0, 0.3);
    for (let k = 0; k < 3; k += 1) expect(timing.pts[k]).toBeGreaterThanOrEqual(timing.dts[k] ?? 0);
    expect(timing.edit.mediaTime).toBeCloseTo(0.2, 9); // shifted by the 2/10 offset
  });

  it('cuts audio exactly through the edit, priming included', () => {
    const aac = makeTable({
      timescale: 48000,
      dts: [0, 1024, 2048, 3072, 4096],
      cts: [0, 1024, 2048, 3072, 4096],
      duration: [1024, 1024, 1024, 1024, 1024],
      sync: [1, 1, 1, 1, 1],
      mediaStart: 2112,
    });
    const cut = 0.01; // 480 samples after the priming
    const range = audioRange(aac, cut, 0.05);
    expect(range?.first).toBe(2); // packet 2 starts at (2048-2112)/48000, just before the cut
    const timing = copyTiming(aac, range!, cut, 0.04);
    expect(timing.edit.mediaTime * 48000).toBeCloseTo(480 + 64, 6);
    expect(audioRange(aac, 10, 11)?.first).toBe(4);
    // With a preroll, the packets just before are decoded too.
    expect(audioRange(aac, cut, 0.05, 0.03)?.first).toBe(1);
    expect(audioRange(aac, cut, 0.05, 1)?.first).toBe(0);
  });

  it('places frames in fixed-rate slots', () => {
    expect(frameSlots(0, 1 / 30, 30)).toEqual([0, 1]);
    expect(frameSlots(0, 1 / 60, 30)).toEqual([0, 1]);
    expect(frameSlots(1 / 60, 2 / 60, 30)).toEqual([1, 1]); // between slots: dropped
    expect(frameSlots(0, 1 / 15, 30)).toEqual([0, 2]); // held for two slots
    expect(outputTime(5, 2, 2)).toBe(1.5);
    expect(outputTime(1, 2)).toBe(0);
  });
});

/* ------------------------------------------------------------------ geometry */

describe('geometry', () => {
  it('reads and composes rotation matrices', () => {
    expect(describeMatrix(rotationMatrix(90))).toEqual({ rotation: 90, mirrored: false });
    expect(describeMatrix(rotateMatrix(rotationMatrix(90), 270))).toEqual({
      rotation: 0,
      mirrored: false,
    });
    expect(describeMatrix(rotateMatrix(rotationMatrix(180), 180))).toEqual({
      rotation: 0,
      mirrored: false,
    });
    expect(describeMatrix(rotateMatrix(null, 90))).toEqual({ rotation: 90, mirrored: false });
    const mirrored = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(describeMatrix(rotateMatrix(mirrored, 90)).mirrored).toBe(true);
    expect(addRotation(270, 180)).toBe(90);
    // iPhone portrait: 0 1 0 / -1 0 0 / height 0 1, in 16.16 and 2.30.
    expect(
      describeMatrix(matrixFromFixed([0, 65536, 0, -65536, 0, 0, 720 * 65536, 0, 2 ** 30])),
    ).toEqual({
      rotation: 90,
      mirrored: false,
    });
  });

  it('turns frames clockwise: the top-left corner lands where it should', () => {
    const at = (rotate: 0 | 90 | 180 | 270, flip: 'none' | 'horizontal' | 'vertical' = 'none') => {
      const t = frameTransform({
        width: 640,
        height: 360,
        sourceRotation: 0,
        rotate,
        flip,
        crop: null,
        size: null,
      });
      return {
        size: [t.width, t.height],
        corner: applyTransform(t.matrix, 0, 0),
        far: applyTransform(t.matrix, t.dw, t.dh),
      };
    };
    expect(at(0)).toEqual({ size: [640, 360], corner: [0, 0], far: [640, 360] });
    expect(at(90)).toEqual({ size: [360, 640], corner: [360, 0], far: [0, 640] });
    expect(at(180)).toEqual({ size: [640, 360], corner: [640, 360], far: [0, 0] });
    expect(at(270)).toEqual({ size: [360, 640], corner: [0, 640], far: [360, 0] });
    expect(at(0, 'horizontal').corner).toEqual([640, 0]);
    expect(at(0, 'vertical').corner).toEqual([0, 360]);
    expect(at(90, 'horizontal').corner).toEqual([0, 0]);
  });

  it('bakes the file’s own rotation together with the one asked for', () => {
    const t = frameTransform({
      width: 1920,
      height: 1080,
      sourceRotation: 90,
      rotate: 90,
      flip: 'none',
      crop: null,
      size: null,
    });
    expect([t.width, t.height]).toEqual([1920, 1080]); // 180 in all
    expect(applyTransform(t.matrix, 0, 0)).toEqual([1920, 1080]);
  });

  it('maps a crop on the shown picture back to the coded one', () => {
    const rect = { x: 10, y: 20, width: 100, height: 50 };
    expect(rectToCoded(rect, 640, 360, 0)).toEqual(rect);
    expect(rectToCoded(rect, 640, 360, 90)).toEqual({ x: 20, y: 250, width: 50, height: 100 });
    expect(rectToCoded(rect, 640, 360, 180)).toEqual({ x: 530, y: 290, width: 100, height: 50 });
    expect(rectToCoded(rect, 640, 360, 270)).toEqual({ x: 570, y: 10, width: 50, height: 100 });
    const crop = frameTransform({
      width: 640,
      height: 360,
      sourceRotation: 0,
      rotate: 0,
      flip: 'none',
      crop: rect,
      size: null,
    });
    expect([crop.sx, crop.sy, crop.sw, crop.sh, crop.width, crop.height]).toEqual([
      10, 20, 100, 50, 100, 50,
    ]);
  });

  it('keeps sides even and at least 2', () => {
    expect([evenSize(721), evenSize(720), evenSize(1), evenSize(0)]).toEqual([720, 720, 2, 2]);
    const t = frameTransform({
      width: 641,
      height: 361,
      sourceRotation: 0,
      rotate: 0,
      flip: 'none',
      crop: null,
      size: null,
    });
    expect([t.width, t.height]).toEqual([640, 360]);
  });
});

/* ------------------------------------------------------------------ codecs */

describe('codec strings and rates', () => {
  it('picks the lowest H.264 level that holds the picture (table A-1)', () => {
    expect(avcLevel(176, 144, 15)).toBe(10);
    expect(avcLevel(640, 480, 30)).toBe(30);
    expect(avcLevel(1280, 720, 30)).toBe(31);
    expect(avcLevel(1920, 1080, 30)).toBe(40);
    expect(avcLevel(1920, 1080, 60)).toBe(42);
    expect(avcLevel(3840, 2160, 30)).toBe(51);
    expect(avcLevel(8192, 4320, 30)).toBe(60);
    expect(avcCodecString('64', 1920, 1080, 30)).toBe('avc1.640028');
    expect(avcCodecString('42', 1280, 720, 30)).toBe('avc1.42001f');
    expect(vp9CodecString(1920, 1080)).toBe('vp09.00.40.08');
    expect(vp9CodecString(320, 240)).toBe('vp09.00.20.08');
    expect(vp9CodecString(256, 144)).toBe('vp09.00.10.08');
    // Small or low-fps clips at a real bit rate still pick a level whose MaxBR fits.
    expect(avcLevel(128, 96, 30, 500_000)).toBe(13);
    expect(avcLevel(320, 240, 10, 500_000)).toBe(13);
    expect(avcCodecString('64', 128, 96, 30, 500_000)).toBe('avc1.64000d');
    expect(vp9CodecString(128, 96, 500_000)).toBe('vp09.00.11.08');
  });

  it('chooses a bit rate from the source, within bounds', () => {
    const same = {
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceRate: 30,
      width: 1920,
      height: 1080,
      frameRate: 30,
    };
    expect(chooseBitrate({ ...same, sourceBitRate: 8_000_000 })).toBe(8_000_000);
    expect(chooseBitrate({ ...same, sourceBitRate: 200_000_000 })).toBe(
      Math.round(1920 * 1080 * 30 * 0.25),
    );
    expect(chooseBitrate({ ...same, sourceBitRate: null })).toBe(
      Math.round(1920 * 1080 * 30 * 0.1),
    );
    expect(chooseBitrate({ ...same, width: 960, height: 540, sourceBitRate: 8_000_000 })).toBe(
      2_000_000,
    );
  });

  it('keeps only colour descriptions mp4-muxer can write', () => {
    expect(
      writableColorSpace({
        primaries: 'bt709',
        transfer: 'bt709',
        matrix: 'bt709',
        fullRange: false,
      }),
    ).toEqual({
      primaries: 'bt709',
      transfer: 'bt709',
      matrix: 'bt709',
      fullRange: false,
    });
    expect(
      // HDR names, newer than the DOM types this project compiles against.
      writableColorSpace({
        primaries: 'bt2020',
        transfer: 'pq',
        matrix: 'bt2020-ncl',
      } as unknown as VideoColorSpaceInit),
    ).toBeUndefined();
    expect(writableColorSpace(null)).toBeUndefined();
  });

  it('turns an MP4 Opus box into an OpusHead', () => {
    const dops = new Uint8Array([0, 2, 0x01, 0x38, 0, 0, 0xbb, 0x80, 0, 0, 0]);
    const head = opusHeadFromDops(dops)!;
    expect(new TextDecoder().decode(head.subarray(0, 8))).toBe('OpusHead');
    const view = new DataView(head.buffer);
    expect([
      head[8],
      head[9],
      view.getUint16(10, true),
      view.getUint32(12, true),
      head[18],
    ]).toEqual([1, 2, 312, 48000, 0]);
    expect(opusHeadFromDops(new Uint8Array(3))).toBeNull();
  });
});

/* ------------------------------------------------------------------ writing */

describe('writing MP4', () => {
  it('collects positioned writes, overwrites in place, reads across pieces', () => {
    const w = new PieceWriter();
    w.write(new Uint8Array([1, 2, 3]), 0);
    w.write(new Uint8Array([4, 5]), 3);
    w.write(new Uint8Array([9, 9]), 2); // spans two pieces
    w.write(new Uint8Array([7]), 7); // leaves a gap of zeros
    expect(Array.from(w.read(0, 8))).toEqual([1, 2, 9, 9, 5, 0, 0, 7]);
    expect(w.slices(1, 4).reduce((n, p) => n + p.length, 0)).toBe(3);
    expect(w.length).toBe(8);
  });

  it('writes an edit list with an empty stretch and a media time', () => {
    const bytes = editBox({ empty: 0.5, mediaTime: 0.25, duration: 2 }, 1000, 48000);
    const [edts] = listBoxes(bytes, 0, bytes.length);
    expect(edts?.type).toBe('edts');
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(20)).toBe(2); // entries
    expect([view.getUint32(24), view.getInt32(28)]).toEqual([500, -1]);
    expect([view.getUint32(36), view.getInt32(40), view.getUint32(44)]).toEqual([
      2000, 12000, 0x10000,
    ]);
  });

  it('refuses to patch something that is not a moov', () => {
    expect(patchMoov(new Uint8Array([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65]), {}, 0)).toBeNull();
  });

  it('writes fast-start files that read back with their timing and edits', async () => {
    const bytes = await buildMp4({ frames: 90, bFrames: true, audio: true });
    const tops = listBoxes(bytes, 0, bytes.length).map((b) => b.type);
    expect(tops).toEqual(['ftyp', 'moov', 'mdat']);
    const { facts, video, audio } = await demux(bytesSource(bytes));
    expect(facts.demuxed).toBe(true);
    expect(facts.video?.family).toBe('avc');
    expect(facts.video?.keyframes).toEqual(
      [0, 1, 2].map((x) => expect.closeTo(x, 4) as unknown as number),
    );
    expect(facts.duration).toBeCloseTo(3, 2);
    expect(video?.table.count).toBe(90);
    expect(Array.from(video?.description ?? [])).toEqual(Array.from(AVCC));
    expect(Array.from(audio?.description ?? [])).toEqual(Array.from(ASC));
    expect(presentationTime(video!.table, 0)).toBeCloseTo(0, 4);
    expect(presentationTime(audio!.table, 0)).toBeCloseTo(-2112 / 48000, 4);
  });
});

/* ------------------------------------------------------------------ planning */

describe('planJob', () => {
  it('copies for a fast cut, moving the start back to the keyframe', () => {
    const plan = planJob(mp4Facts(), makeRequest({ start: 3, end: 7, cut: 'fast' }), NO_CODECS);
    expect(plan).toMatchObject({
      container: 'mp4',
      lossless: true,
      start: 2,
      end: 7,
      requestedStart: 3,
    });
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio.mode).toBe('copy');
    expect(plan.notes).toEqual(['copy', 'start-moved', 'audio-copied']);
    expect(plan.outputDuration).toBe(5);
  });

  it('copies an exact cut that falls on a keyframe', () => {
    const plan = planJob(mp4Facts(), makeRequest({ start: 4, end: 6, cut: 'exact' }), CHROMIUM);
    expect(plan.video.mode).toBe('copy');
    expect(plan.notes).toContain('start-on-keyframe');
  });

  it('re-encodes an exact cut between keyframes, copying the AAC sound', () => {
    const plan = planJob(mp4Facts(), makeRequest({ start: 3, end: 7, cut: 'exact' }), CHROMIUM);
    expect(plan).toMatchObject({ container: 'mp4', source: 'samples', start: 3, lossless: false });
    expect(plan.video).toMatchObject({
      mode: 'encode',
      codec: 'avc',
      width: 1280,
      height: 720,
      keyframeInterval: 2,
      hardware: true,
    });
    expect(plan.audio.mode).toBe('copy');
    expect(plan.notes).toContain('exact-cut');
  });

  it('mutes losslessly, and says so when there was no sound', () => {
    const plan = planJob(mp4Facts(), makeRequest({ audio: 'drop' }), FIREFOX_ANDROID);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'asked' });
    expect(plan.lossless).toBe(true);
    expect(
      planJob(mp4Facts({ audio: null }), makeRequest({ audio: 'drop' }), NO_CODECS).audio,
    ).toEqual({ mode: 'drop', why: 'none' });
  });

  it('copies when the first keyframe is shown just after zero (no edit list, or a delay)', () => {
    const facts = mp4Facts();
    facts.video = { ...facts.video!, keyframes: [0.0667, 2, 4, 6, 8] };
    const mute = planJob(facts, makeRequest({ audio: 'drop' }), NO_CODECS);
    expect(mute).toMatchObject({ lossless: true, start: 0 });
    expect(mute.video.mode).toBe('copy');
    const rotate = planJob(facts, makeRequest({ rotate: 90 }), NO_CODECS);
    expect(rotate.video.mode).toBe('copy');
    // Nothing is shown before the first keyframe, so an exact cut before it is a copy too.
    const early = planJob(facts, makeRequest({ start: 0.03, cut: 'exact' }), NO_CODECS);
    expect(early).toMatchObject({ lossless: true, start: 0.03, requestedStart: 0.03 });
    expect(early.notes).not.toContain('start-moved');
    // Past the first keyframe the usual rules hold.
    expect(planJob(facts, makeRequest({ start: 1, cut: 'fast' }), NO_CODECS).start).toBe(0.0667);
  });

  it('rotates through the matrix without re-encoding', () => {
    const facts = mp4Facts();
    facts.video = { ...facts.video!, rotation: 90, matrix: rotationMatrix(90) };
    const plan = planJob(facts, makeRequest({ rotate: 90 }), NO_CODECS);
    expect(plan.video.mode).toBe('copy');
    if (plan.video.mode === 'copy') expect(describeMatrix(plan.video.matrix).rotation).toBe(180);
    expect(plan.notes).toContain('rotation-setting');
  });

  it('bakes rotation and flips into pixels, which needs an encoder', () => {
    const plan = planJob(mp4Facts(), makeRequest({ rotate: 90, flip: 'horizontal' }), CHROMIUM);
    expect(plan.video).toMatchObject({ mode: 'encode', width: 720, height: 1280, rotation: 0 });
    expect(plan.notes).toEqual(expect.arrayContaining(['flip']));
    expect(() => planJob(mp4Facts(), makeRequest({ flip: 'vertical' }), FIREFOX_ANDROID)).toThrow(
      s.cannotReencode,
    );
  });

  it('keeps the rotation setting when re-encoding to MP4 without drawing', () => {
    const facts = mp4Facts();
    facts.video = { ...facts.video!, rotation: 90, matrix: rotationMatrix(90) };
    const plan = planJob(facts, makeRequest({ start: 1, cut: 'exact' }), SAFARI);
    expect(plan.video).toMatchObject({
      mode: 'encode',
      transform: null,
      rotation: 90,
      width: 1280,
      height: 720,
    });
  });

  it('Safari: H.264 out, sound copied; WebM sound it cannot encode is dropped with a note', () => {
    const exact = planJob(mp4Facts(), makeRequest({ start: 1, cut: 'exact' }), SAFARI);
    expect(exact.container).toBe('mp4');
    expect(exact.audio.mode).toBe('copy');
    const webm = planJob(webmFacts(), makeRequest({ start: 1 }), SAFARI);
    expect(webm).toMatchObject({ container: 'mp4', source: 'element' });
    expect(webm.audio).toEqual({ mode: 'drop', why: 'cannot-encode' });
    expect(webm.notes).toEqual(
      expect.arrayContaining(['not-mp4', 'slow-source', 'audio-not-encodable']),
    );
  });

  it('Firefox: WebM with Opus when sound must be encoded and there is no AAC encoder', () => {
    const plan = planJob(webmFacts(), makeRequest({ audio: 'keep', start: 1 }), FIREFOX);
    expect(plan).toMatchObject({ container: 'webm', mime: 'video/webm' });
    expect(plan.video).toMatchObject({ mode: 'encode', codec: 'vp9', rotation: 0 });
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'opus', from: 'pcm' });
    expect(plan.notes).toContain('webm-output');
    // An MP4 with AAC keeps H.264 + copied AAC.
    expect(planJob(mp4Facts(), makeRequest({ start: 1, cut: 'exact' }), FIREFOX).container).toBe(
      'mp4',
    );
  });

  it('Chromium: re-encodes non-MP4 from a playing element at a fixed rate, with AAC', () => {
    const plan = planJob(webmFacts(), makeRequest({ flip: 'horizontal' }), CHROMIUM);
    expect(plan).toMatchObject({ container: 'mp4', source: 'element' });
    expect(plan.video).toMatchObject({ mode: 'encode', frameRate: 30 });
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'aac', from: 'pcm' });
  });

  it('Firefox for Android: the lossless operations work, re-encoding says why not', () => {
    expect(
      planJob(mp4Facts(), makeRequest({ start: 3, cut: 'fast' }), FIREFOX_ANDROID).lossless,
    ).toBe(true);
    expect(() =>
      planJob(mp4Facts(), makeRequest({ start: 3, cut: 'exact' }), FIREFOX_ANDROID),
    ).toThrow(s.cannotReencode);
    expect(() => planJob(webmFacts(), makeRequest({ audio: 'drop' }), FIREFOX_ANDROID)).toThrow(
      s.cannotReencode,
    );
  });

  it('says which size an encoder refused', () => {
    const caps = { ...CHROMIUM, encodeVideo: {} };
    expect(() => planJob(mp4Facts(), makeRequest({ flip: 'vertical' }), caps)).toThrow(
      s.cannotEncodeSize(1280, 720),
    );
  });

  it('cannot decode a file no path reads', () => {
    const caps = { ...CHROMIUM, decodeVideo: false, playsInElement: false };
    expect(() => planJob(mp4Facts(), makeRequest({ flip: 'vertical' }), caps)).toThrow(
      s.cannotDecode,
    );
  });

  it('retimes: speed divides the length, sound stretched', () => {
    const plan = planJob(mp4Facts(), makeRequest({ speed: 2 }), CHROMIUM);
    expect(plan.outputDuration).toBe(5);
    expect(plan.audio).toMatchObject({ mode: 'encode', tempo: 2 });
  });

  it('plans lossless jobs without asking the browser anything', async () => {
    const plan = await prepareJob(new Blob([]), mp4Facts(), makeRequest({ audio: 'drop' }));
    expect(plan).toMatchObject({ lossless: true, container: 'mp4' });
    await expect(prepareJob(new Blob([]), mp4Facts(), makeRequest({ start: 20 }))).rejects.toThrow(
      s.startPastEnd,
    );
  });

  it('estimates size from bit rates', () => {
    const plan = planJob(mp4Facts(), makeRequest({ start: 0, end: 4, cut: 'fast' }), NO_CODECS);
    expect(plan.estimatedBytes).toBe(Math.round(((7_000_000 + 128_000) * 4) / 8 + 600 * 4));
  });

  it('checks ranges, with messages a person can act on', () => {
    expect(resolveRange(10, { start: 2, end: null })).toEqual({ start: 2, end: 10 });
    expect(resolveRange(10, { start: -3, end: 50 })).toEqual({ start: 0, end: 10 });
    expect(() => resolveRange(10, { start: 10, end: null })).toThrow(s.startPastEnd);
    expect(() => resolveRange(10, { start: 5, end: 5 })).toThrow(s.emptyRange);
    expect(() => resolveRange(10, { start: 6, end: 2 })).toThrow(s.emptyRange);
    expect(() => planJob(mp4Facts({ video: null }), makeRequest(), CHROMIUM)).toThrow(s.noVideo);
    expect(() => planJob(mp4Facts({ duration: null }), makeRequest(), CHROMIUM)).toThrow(s.damaged);
    expect(keyframeFor([], 5)).toBe(0);
    expect(keyframeFor([0, 2, 4], 3.9)).toBe(2);
    expect(keyframeFor([1, 2], 0.5)).toBe(1);
  });
});

/* ------------------------------------------------------------------ jobs */

async function run(bytes: Uint8Array, changes: Parameters<typeof makeRequest>[0]) {
  const source = bytesSource(bytes);
  const demuxed = await demux(source);
  const plan = planJob(demuxed.facts, makeRequest(changes), NO_CODECS);
  const parts = await runPlan(source, demuxed.facts, demuxed, plan);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return { input: demuxed, plan, output: await demux(bytesSource(out)), bytes: out };
}

describe('lossless jobs (Node, no WebCodecs)', () => {
  it('mute: same picture samples, byte for byte, and no sound track', async () => {
    const { input, output } = await run(await buildMp4({ frames: 60, audio: true }), {
      audio: 'drop',
    });
    expect(output.facts.audio).toBeNull();
    expect(output.video?.table.count).toBe(60);
    expect(output.facts.duration).toBeCloseTo(2, 2);
    const src = input.video!.table;
    const dst = output.video!.table;
    for (let i = 0; i < 60; i += 1) {
      expect(dst.size[i]).toBe(src.size[i]);
      expect(dst.sync[i]).toBe(src.sync[i]);
      expect(presentationTime(dst, i)).toBeCloseTo(presentationTime(src, i), 4);
    }
  });

  it('mute: a picture that starts after a short delay is still copied, delay kept', async () => {
    const bytes = await writeVideoFile({
      video: {
        spec: { codec: 'avc', width: 320, height: 240, matrix: rotationMatrix(0) },
        config: { codec: 'avc1.42c01e', description: AVCC, codedWidth: 320, codedHeight: 240 },
        samples: Array.from({ length: 60 }, (_, i) => ({
          data: frame(i, i % 30 === 0),
          key: i % 30 === 0,
          pts: i / 30,
          duration: 1 / 30,
        })),
      },
      edits: { video: { empty: 0.1, mediaTime: 0, duration: 2 } },
    });
    const { plan, output } = await run(bytes, { audio: 'drop' });
    expect(plan.lossless).toBe(true);
    expect(output.video?.table.count).toBe(60);
    expect(presentationTime(output.video!.table, 0)).toBeCloseTo(0.1, 3);
  });

  it('rotate: the matrix turns, the samples do not change', async () => {
    const { output } = await run(await buildMp4({ frames: 30, audio: true, rotation: 90 }), {
      rotate: 180,
    });
    expect(output.facts.video?.rotation).toBe(270);
    expect(output.facts.audio?.family).toBe('aac');
    expect(output.video?.table.count).toBe(30);
  });

  it('fast trim with B-frames and priming: starts at the keyframe, in sync, edit-exact end', async () => {
    const { input, plan, output } = await run(
      await buildMp4({ frames: 150, bFrames: true, audio: true }),
      {
        start: 1.5,
        end: 3.25,
        cut: 'fast',
      },
    );
    expect(plan.start).toBeCloseTo(1, 4);
    const out = output.video!.table;
    expect(output.facts.duration).toBeCloseTo(2.25, 2);
    expect(output.facts.video?.keyframes[0]).toBeCloseTo(0, 4);
    // Every output frame is the source frame shown `plan.start` later: same bytes, same order.
    const src = input.video!.table;
    const first = videoRange(src, plan.start, plan.end).first;
    for (let k = 0; k < out.count; k += 1) {
      expect(presentationTime(out, k) + plan.start).toBeCloseTo(
        presentationTime(src, first + k),
        3,
      );
      expect(out.size[k]).toBe(src.size[first + k]);
    }
    // Sound: every packet keeps its place relative to the picture.
    const asrc = input.audio!.table;
    const aout = output.audio!.table;
    const afirst = audioRange(asrc, plan.start, plan.end, AUDIO_PREROLL)!.first;
    for (let k = 0; k < aout.count; k += 1) {
      expect(presentationTime(aout, k) + plan.start).toBeCloseTo(
        presentationTime(asrc, afirst + k),
        4,
      );
    }
  });

  it('fast trim at the very start keeps the priming hidden', async () => {
    const { output } = await run(await buildMp4({ frames: 60, audio: true }), {
      start: 0,
      end: 1,
      cut: 'fast',
    });
    expect(presentationTime(output.audio!.table, 0)).toBeCloseTo(-2112 / 48000, 4);
    expect(output.facts.duration).toBeCloseTo(1, 2);
  });

  it('a long file: thousands of samples copy in order', async () => {
    const { output } = await run(await buildMp4({ frames: 3000, gop: 60 }), {
      start: 50,
      cut: 'fast',
    });
    expect(output.video?.table.count).toBe(1500);
    expect(output.facts.video?.keyframes.length).toBe(25);
  });

  it('says a file cut short (an interrupted recording or download) is incomplete', async () => {
    const whole = await buildMp4({ frames: 60, audio: true });
    const short = whole.slice(0, whole.length - 400);
    const error = await run(short, { audio: 'drop' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as Error).message).toBe(s.damaged);
  });

  it('refuses files that are not video', async () => {
    await expect(demux(bytesSource(new Uint8Array(0)))).rejects.toThrow(s.emptyFile);
    await expect(
      demux(bytesSource(new TextEncoder().encode('just some text, not a video at all'))),
    ).rejects.toThrow();
  });
});
