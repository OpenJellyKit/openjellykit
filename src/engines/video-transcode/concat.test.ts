import { bytesSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  audioCopyObstacles,
  audioShortfall,
  clipTransform,
  concatAudioTiming,
  concatCanvas,
  concatVideoTiming,
  ConcatRefusal,
  copyObstacles,
  DEFAULT_CONCAT_REQUEST,
  demux,
  editShown,
  MAX_CONCAT_OUTPUT_BYTES,
  NO_CONCAT_CAPABILITIES,
  planConcat,
  planNeedsNoCodecs,
  presentationTime,
  rotationMatrix,
  runConcat,
  spliceFacts,
  startsOnResetFrame,
  writeVideoFile,
  type ConcatCapabilities,
  type ConcatClip,
  type ConcatProblem,
  type ConcatRequest,
  type RawSample,
  type SampleTable,
} from './index';
import { s } from './strings';

/*
 * Joining clips: what the tables say about a clip (pure), the plan (pure, across capability
 * sets), the timing of copied samples (pure), and whole lossless joins run in Node and checked
 * frame by frame against their sources.
 */

const AVCC = [1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce];
/** The same stream settings but for one byte of the picture parameter set. */
const OTHER_AVCC = [...AVCC.slice(0, -1), 0xcf];
const ASC = new Uint8Array([0x11, 0x90]);
const PRIMING = 2112;
const PACKET = 1024 / 48000;

/** A fake H.264 sample naming its clip and the frame it shows. */
function frame(tag: number, shown: number, key: boolean): Uint8Array {
  return new Uint8Array([0, 0, 0, 4, key ? 0x65 : 0x41, tag, shown & 0xff, (shown >> 8) & 0xff]);
}
const tagOf = (data: Uint8Array) => data[5] ?? -1;
const shownOf = (data: Uint8Array) => (data[6] ?? 0) | ((data[7] ?? 0) << 8);

type ClipOptions = {
  tag?: number;
  frames: number;
  rate?: number;
  gop?: number;
  bFrames?: boolean;
  /** Sound for the whole picture, or this many seconds of it. */
  audio?: boolean | number;
  /** Seconds the sound starts after the picture. */
  audioDelay?: number;
  channels?: number;
  width?: number;
  height?: number;
  rotation?: 0 | 90 | 180 | 270;
  avcc?: number[];
  /** The first sample is a keyframe in the index only: not an IDR picture. */
  softStart?: boolean;
  /** An edit list that starts playback this many frames in (a clip trimmed on a phone). */
  hideFrames?: number;
};

/** A clip at 30 fps unless told otherwise, a keyframe every `gop` frames, optional B-frames. */
async function clipBytes(options: ClipOptions): Promise<Uint8Array> {
  const rate = options.rate ?? 30;
  const gop = options.gop ?? 30;
  const tag = options.tag ?? 0;
  const video: RawSample[] = [];
  const data = (shown: number) =>
    frame(tag, shown, shown % gop === 0 && !(options.softStart && shown === 0));
  if (options.bFrames) {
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
    order.forEach((shown, d) =>
      video.push({
        data: data(shown),
        key: shown % gop === 0,
        dts: d / rate,
        pts: (shown + 2) / rate,
        duration: 1 / rate,
      }),
    );
  } else {
    for (let i = 0; i < options.frames; i += 1) {
      video.push({ data: data(i), key: i % gop === 0, pts: i / rate, duration: 1 / rate });
    }
  }
  const seconds = options.frames / rate;
  const hidden = (options.hideFrames ?? 0) / rate;
  const audio: RawSample[] = [];
  const sound = options.audio === true ? seconds : options.audio || 0;
  const delay = options.audioDelay ?? 0;
  if (sound > 0) {
    const packets = Math.ceil((sound * 48000 + PRIMING) / 1024);
    for (let i = 0; i < packets; i += 1) {
      audio.push({
        data: new Uint8Array([0x21, tag, i & 0xff, (i >> 8) & 0xff]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: PACKET,
      });
    }
  }
  const width = options.width ?? 320;
  const height = options.height ?? 240;
  const channels = options.channels ?? 2;
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width, height, matrix: rotationMatrix(options.rotation ?? 0) },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array(options.avcc ?? AVCC),
        codedWidth: width,
        codedHeight: height,
      },
      samples: video,
    },
    ...(sound > 0
      ? {
          audio: {
            spec: { codec: 'aac' as const, sampleRate: 48000, channels },
            config: {
              codec: 'mp4a.40.2',
              description: ASC,
              sampleRate: 48000,
              numberOfChannels: channels,
            },
            samples: audio,
          },
        }
      : {}),
    edits: {
      video: {
        empty: 0,
        mediaTime: (options.bFrames ? 2 / rate : 0) + hidden,
        duration: seconds - hidden,
      },
      ...(sound > 0
        ? { audio: { empty: delay, mediaTime: PRIMING / 48000, duration: sound } }
        : {}),
    },
  });
}

async function clipOf(bytes: Uint8Array): Promise<ConcatClip> {
  const source = bytesSource(bytes);
  const demuxed = await demux(source);
  const table = demuxed.video?.table;
  const first = table ? await source.read(table.offset[0] ?? 0, table.size[0] ?? 0) : null;
  return { facts: demuxed.facts, splice: spliceFacts(demuxed, first) };
}

async function clip(options: ClipOptions): Promise<ConcatClip> {
  return clipOf(await clipBytes(options));
}

/** A clip this engine cannot demux, as a browser would describe a WebM. */
function webmClip(width = 640, height = 360, seconds = 3): ConcatClip {
  return {
    splice: null,
    facts: {
      container: 'webm',
      demuxed: false,
      notDemuxed: 'not-mp4',
      duration: seconds,
      size: 400_000,
      video: {
        codec: 'vp09.00.10.08',
        family: 'vp9',
        width,
        height,
        rotation: 0,
        mirrored: false,
        matrix: null,
        frameRate: 30,
        bitRate: 1_000_000,
        frameCount: null,
        keyframes: [],
        colorSpace: null,
      },
      audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: 96_000 },
    },
  };
}

function caps(count: number, changes: Partial<ConcatCapabilities> = {}): ConcatCapabilities {
  return {
    webCodecs: true,
    encodeVideo: {
      avc: { codec: 'avc1.64001f', hardware: true },
      vp9: { codec: 'vp09.00.31.08', hardware: false },
    },
    encodeAudio: {
      aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 },
      opus: { codec: 'opus', sampleRate: 48000, channels: 2 },
    },
    clips: Array.from({ length: count }, () => ({
      decodeVideo: true,
      decodeAudio: true,
      playsInElement: true,
    })),
    ...changes,
  };
}

const request = (changes: Partial<ConcatRequest> = {}): ConcatRequest => ({
  ...DEFAULT_CONCAT_REQUEST,
  ...changes,
});

/** What a refused plan says: the problem as data, and the engine's own sentence for it. */
function refusalOf(run: () => unknown): { problem: ConcatProblem; message: string } {
  try {
    run();
  } catch (error) {
    if (error instanceof ConcatRefusal) {
      expect(error).toBeInstanceOf(ToolError);
      return { problem: error.problem, message: error.message };
    }
    throw error;
  }
  throw new Error('expected a ConcatRefusal');
}

async function join(inputs: Uint8Array[], changes: Partial<ConcatRequest> = {}) {
  const clips = await Promise.all(inputs.map((bytes) => clipOf(bytes)));
  const plan = planConcat(clips, request(changes), NO_CONCAT_CAPABILITIES);
  const parts = await runConcat(
    inputs.map((bytes) => bytesSource(bytes)),
    plan,
  );
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return { clips, plan, bytes, output: await demux(bytesSource(bytes)) };
}

function sampleAt(file: Uint8Array, table: SampleTable, i: number): Uint8Array {
  const offset = table.offset[i] ?? 0;
  return file.subarray(offset, offset + (table.size[i] ?? 0));
}

describe('what a clip’s tables say about joining it', () => {
  it('measures a plain clip from its first frame to the end of its last', async () => {
    const { splice } = await clip({ frames: 60, audio: true });
    expect(splice?.video.length).toBeCloseTo(2, 6);
    expect(splice?.video.start).toBeCloseTo(0, 6);
    expect(splice?.video.reorder).toBeCloseTo(0, 6);
    expect(splice?.video.clean).toBe(true);
    expect(splice?.video.frames).toBe(60);
    // The sound starts with the picture (its priming is hidden) and covers it.
    expect(splice?.audio?.start).toBeCloseTo(0, 6);
    expect(splice?.audio?.end).toBeGreaterThanOrEqual(2);
    expect(splice?.audio?.packet).toBeCloseTo(PACKET, 9);
  });

  it('finds how far B-frames are decoded ahead of being shown', async () => {
    const { splice } = await clip({ frames: 60, bFrames: true });
    // I P B B: the first B-frame is decoded third and shown second, one frame ahead.
    expect(splice?.video.reorder).toBeCloseTo(1 / 30, 6);
    expect(splice?.video.length).toBeCloseTo(2, 6);
    expect(splice?.video.clean).toBe(true);
  });

  it('gives clips with the same stream settings the same fingerprint, and others another', async () => {
    const a = await clip({ frames: 30 });
    const b = await clip({ frames: 45, tag: 1 });
    const c = await clip({ frames: 30, avcc: OTHER_AVCC });
    expect(a.splice?.video.config).toBe(b.splice?.video.config);
    expect(a.splice?.video.config).not.toBe(c.splice?.video.config);
  });

  it('does not call clean a clip whose edit list hides its first frames', async () => {
    const { splice } = await clip({ frames: 60, hideFrames: 10 });
    expect(splice?.video.clean).toBe(false);
    // Playback starts at zero on the file's clock; the hidden frames sit before it.
    expect(splice?.video.start).toBeCloseTo(0, 6);
    expect(splice?.video.length).toBeCloseTo(50 / 30, 2);
  });

  it('does not call clean a clip that starts on a keyframe in name only', async () => {
    const { splice } = await clip({ frames: 30, softStart: true });
    expect(splice?.video.clean).toBe(false);
  });

  it('reads the kind of the first picture from its NAL units', () => {
    const avcc = new Uint8Array(AVCC);
    const sei = [0, 0, 0, 2, 0x06, 0x05];
    expect(startsOnResetFrame('avc', avcc, new Uint8Array([...sei, 0, 0, 0, 2, 0x65, 1]))).toBe(
      true,
    );
    expect(startsOnResetFrame('avc', avcc, new Uint8Array([...sei, 0, 0, 0, 2, 0x41, 1]))).toBe(
      false,
    );
    const hvcc = new Uint8Array(23).fill(0);
    hvcc[21] = 3;
    // HEVC: IDR_W_RADL is type 19, a trailing picture type 1; the type sits in bits 1 to 6.
    expect(startsOnResetFrame('hevc', hvcc, new Uint8Array([0, 0, 0, 3, 19 << 1, 1, 0]))).toBe(
      true,
    );
    expect(startsOnResetFrame('hevc', hvcc, new Uint8Array([0, 0, 0, 3, 1 << 1, 1, 0]))).toBe(
      false,
    );
    // What cannot be read is left to the index: nothing here says it is wrong.
    expect(startsOnResetFrame('avc', avcc, null)).toBe(true);
    expect(startsOnResetFrame('av1', null, new Uint8Array([1, 2, 3]))).toBe(true);
    expect(startsOnResetFrame('avc', avcc, new Uint8Array([0, 0, 0, 0, 0x41]))).toBe(true);
  });

  it('reads how long an edit list shows a track for', () => {
    expect(editShown([{ segmentDuration: 2500, mediaTime: 0 }], 1000)).toBeCloseTo(2.5, 9);
    expect(
      editShown(
        [
          { segmentDuration: 500, mediaTime: -1 },
          { segmentDuration: 2000, mediaTime: 1024 },
        ],
        1000,
      ),
    ).toBeCloseTo(2, 9);
    expect(editShown([], 1000)).toBeNull();
    expect(editShown([{ segmentDuration: 0, mediaTime: 0 }], 1000)).toBeNull();
    expect(
      editShown(
        [
          { segmentDuration: 1000, mediaTime: 0 },
          { segmentDuration: 1000, mediaTime: 5000 },
        ],
        1000,
      ),
    ).toBeNull();
  });
});

describe('what stands in the way of copying', () => {
  it('finds nothing for clips that match', async () => {
    const clips = [
      await clip({ frames: 60, audio: true }),
      await clip({ frames: 30, audio: true }),
    ];
    expect(copyObstacles(clips, request())).toEqual([]);
    expect(audioCopyObstacles(clips)).toEqual([]);
  });

  it('names each difference once', async () => {
    const base = await clip({ frames: 30 });
    expect(
      copyObstacles([base, await clip({ frames: 30, width: 640, height: 360 })], request()),
    ).toEqual([{ code: 'sizes-differ' }]);
    expect(copyObstacles([base, await clip({ frames: 30, rotation: 90 })], request())).toEqual([
      { code: 'rotations-differ' },
    ]);
    expect(copyObstacles([base, await clip({ frames: 30, avcc: OTHER_AVCC })], request())).toEqual([
      { code: 'settings-differ' },
    ]);
    expect(copyObstacles([base, webmClip()], request())).toEqual([{ code: 'not-mp4', clip: 1 }]);
    expect(copyObstacles([base, await clip({ frames: 30, softStart: true })], request())).toEqual([
      { code: 'unclean-start', clip: 1 },
    ]);
  });

  it('counts a size or a format asked for that the clips do not have', async () => {
    const clips = [await clip({ frames: 30 }), await clip({ frames: 30 })];
    expect(copyObstacles(clips, request({ size: 'largest' }))).toEqual([]);
    expect(copyObstacles(clips, request({ size: '720p' }))).toEqual([{ code: 'size-asked' }]);
    expect(copyObstacles(clips, request({ container: 'webm' }))).toEqual([{ code: 'webm-asked' }]);
    const hd = [
      await clip({ frames: 30, width: 1280, height: 720 }),
      await clip({ frames: 30, width: 1280, height: 720 }),
    ];
    expect(copyObstacles(hd, request({ size: '720p' }))).toEqual([]);
  });

  it('says why sound cannot be copied as it is', async () => {
    const withSound = await clip({ frames: 60, audio: true });
    expect(audioCopyObstacles([withSound, await clip({ frames: 30 })])).toEqual(['audio-missing']);
    expect(
      audioCopyObstacles([withSound, await clip({ frames: 30, audio: true, channels: 1 })]),
    ).toEqual(['audio-differs']);
    // Sound that stops half a second before its picture, with another clip to follow.
    const short = await clip({ frames: 60, audio: 1.5 });
    expect(audioShortfall([short, withSound])).toBeGreaterThan(0.4);
    expect(audioCopyObstacles([short, withSound])).toEqual(['audio-short']);
    // The last clip may end without its sound: nothing follows it.
    expect(audioCopyObstacles([withSound, short])).toEqual([]);
    const late = await clip({ frames: 60, audio: true, audioDelay: 0.3 });
    expect(audioCopyObstacles([withSound, late])).toEqual(['audio-short']);
  });
});

describe('the output picture', () => {
  it('takes the first clip, the largest clip or a standard size turned like the first', async () => {
    const small = await clip({ frames: 30 });
    const large = await clip({ frames: 30, width: 1920, height: 1080 });
    const upright = await clip({ frames: 30, width: 640, height: 360, rotation: 90 });
    expect(concatCanvas([small, large], 'first')).toEqual({ width: 320, height: 240 });
    expect(concatCanvas([small, large], 'largest')).toEqual({ width: 1920, height: 1080 });
    expect(concatCanvas([small, large], '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(concatCanvas([small, large], '720p')).toEqual({ width: 1280, height: 720 });
    // A clip stored on its side is upright as shown, so the standard sizes stand upright too.
    expect(concatCanvas([upright, small], 'first')).toEqual({ width: 360, height: 640 });
    expect(concatCanvas([upright, small], '1080p')).toEqual({ width: 1080, height: 1920 });
  });

  it('leaves a frame that already is the canvas alone', () => {
    expect(
      clipTransform({ width: 640, height: 360, rotation: 0 }, { width: 640, height: 360 }, 'fit'),
    ).toEqual({ transform: null, fitted: 'same' });
  });

  it('scales a clip of the same shape with no bars and no crop', () => {
    const { transform, fitted } = clipTransform(
      { width: 1280, height: 720, rotation: 0 },
      { width: 640, height: 360 },
      'fit',
    );
    expect(fitted).toBe('scaled');
    expect(transform).toMatchObject({ sx: 0, sy: 0, sw: 1280, sh: 720, dw: 640, dh: 360 });
    expect(transform?.matrix).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('centres a clip of another shape between black bars', () => {
    const { transform, fitted } = clipTransform(
      { width: 480, height: 480, rotation: 0 },
      { width: 1280, height: 720 },
      'fit',
    );
    expect(fitted).toBe('letterboxed');
    expect(transform).toMatchObject({ dw: 720, dh: 720, width: 1280, height: 720 });
    expect(transform?.matrix).toEqual([1, 0, 0, 1, 280, 0]);
  });

  it('fills the canvas and cuts the edges evenly', () => {
    const { transform, fitted } = clipTransform(
      { width: 480, height: 480, rotation: 0 },
      { width: 1280, height: 720 },
      'fill',
    );
    expect(fitted).toBe('cropped');
    expect(transform).toMatchObject({
      sx: 0,
      sy: 105,
      sw: 480,
      sh: 270,
      dw: 1280,
      dh: 720,
      width: 1280,
      height: 720,
    });
  });

  it('turns a clip stored on its side before fitting it', () => {
    // 640 × 360 stored, shown upright as 360 × 640, on a landscape canvas: bars left and right.
    const { transform, fitted } = clipTransform(
      { width: 640, height: 360, rotation: 90 },
      { width: 1280, height: 720 },
      'fit',
    );
    expect(fitted).toBe('letterboxed');
    expect(transform).toMatchObject({ sw: 640, sh: 360, width: 1280, height: 720 });
    // Shown 406 × 720 (even), turned a quarter: drawn 720 × 406, moved right by the bar.
    expect(transform?.dw).toBe(720);
    expect(transform?.dh).toBe(406);
    expect(transform?.matrix).toEqual([0, 1, -1, 0, 406 + 437, 0]);
  });
});

describe('planning a join', () => {
  it('refuses to join nothing, and takes one clip for what it is', async () => {
    expect(refusalOf(() => planConcat([], request(), NO_CONCAT_CAPABILITIES)).problem).toEqual({
      code: 'no-clips',
    });
    const one = planConcat([await clip({ frames: 30 })], request(), NO_CONCAT_CAPABILITIES);
    expect(one.lossless).toBe(true);
    expect(one.outputDuration).toBeCloseTo(1, 6);
  });

  it('names the clip it cannot use', async () => {
    const good = await clip({ frames: 30 });
    const blank = { ...good, facts: { ...good.facts, video: null } };
    expect(refusalOf(() => planConcat([good, blank], request(), caps(2)))).toEqual({
      problem: { code: 'no-picture', clip: 1 },
      message: s.noVideo,
    });
    const endless: ConcatClip = { splice: null, facts: { ...good.facts, duration: null } };
    expect(refusalOf(() => planConcat([endless, good], request(), caps(2)))).toEqual({
      problem: { code: 'unreadable', clip: 0 },
      message: s.damaged,
    });
  });

  it('copies matching clips without asking the browser anything', async () => {
    const clips = [
      await clip({ frames: 60, audio: true }),
      await clip({ frames: 30, audio: true, tag: 1 }),
      await clip({ frames: 45, audio: true, tag: 2 }),
    ];
    const plan = planConcat(clips, request(), NO_CONCAT_CAPABILITIES);
    expect(plan.lossless).toBe(true);
    expect(planNeedsNoCodecs(plan)).toBe(true);
    expect(plan.container).toBe('mp4');
    expect(plan.video).toMatchObject({ mode: 'copy', codec: 'avc', width: 320, height: 240 });
    expect(plan.audio).toMatchObject({ mode: 'copy', codec: 'aac', sampleRate: 48000 });
    expect(plan.outputDuration).toBeCloseTo(4.5, 6);
    expect(plan.clips.map((c) => c.at)).toEqual([0, 2, 3]);
    expect(plan.obstacles).toEqual([]);
    expect(plan.notes).toContain('audio-copied');
    expect(plan.width).toBe(320);
    expect(plan.height).toBe(240);
  });

  it('copies the picture and leaves the sound out when asked', async () => {
    const clips = [await clip({ frames: 60, audio: true }), await clip({ frames: 30 })];
    const plan = planConcat(clips, request({ audio: 'drop' }), NO_CONCAT_CAPABILITIES);
    expect(plan.lossless).toBe(true);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'asked' });
    expect(plan.audioObstacles).toEqual([]);
    const silent = planConcat(
      [await clip({ frames: 30 }), await clip({ frames: 30 })],
      request(),
      NO_CONCAT_CAPABILITIES,
    );
    expect(silent.audio).toEqual({ mode: 'drop', why: 'none' });
    expect(planNeedsNoCodecs(silent)).toBe(true);
  });

  it('copies the picture and re-encodes only the sound when one clip has none', async () => {
    const clips = [await clip({ frames: 60, audio: true }), await clip({ frames: 30 })];
    const plan = planConcat(clips, request(), caps(2));
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'aac', sampleRate: 48000 });
    expect(plan.lossless).toBe(false);
    expect(plan.audioObstacles).toEqual(['audio-missing']);
    expect(plan.clips.map((c) => c.audio)).toEqual(['samples', 'silence']);
    expect(plan.notes).toEqual(expect.arrayContaining(['audio-reencoded', 'audio-silence']));
    // With nothing to encode sound with, it is left out, and the plan says so.
    const without = planConcat(clips, request(), NO_CONCAT_CAPABILITIES);
    expect(without.audio).toEqual({ mode: 'drop', why: 'cannot-encode' });
    expect(without.notes).toContain('audio-not-encodable');
    expect(planNeedsNoCodecs(without)).toBe(false);
  });

  it('copies sound that is a little short only where it cannot be re-encoded', async () => {
    const clips = [await clip({ frames: 60, audio: 1.5 }), await clip({ frames: 30, audio: true })];
    const encoded = planConcat(clips, request(), caps(2));
    expect(encoded.audio.mode).toBe('encode');
    expect(encoded.video.mode).toBe('copy');
    const copied = planConcat(clips, request(), NO_CONCAT_CAPABILITIES);
    expect(copied.audio.mode).toBe('copy');
    expect(copied.notes).toContain('audio-gaps');
    expect(planNeedsNoCodecs(copied)).toBe(false);
  });

  it('re-encodes clips of different sizes onto one canvas', async () => {
    const clips = [
      await clip({ frames: 60, audio: true, width: 1280, height: 720 }),
      await clip({ frames: 30, audio: true, width: 480, height: 480 }),
    ];
    const plan = planConcat(clips, request(), caps(2));
    expect(plan.lossless).toBe(false);
    expect(plan.obstacles).toEqual([{ code: 'sizes-differ' }]);
    expect(plan.video).toMatchObject({
      mode: 'encode',
      codec: 'avc',
      codecString: 'avc1.64001f',
      width: 1280,
      height: 720,
      hardware: true,
    });
    expect(plan.container).toBe('mp4');
    // The sound matches from clip to clip, so it is still copied.
    expect(plan.audio.mode).toBe('copy');
    expect(plan.clips[0]?.transform).toBeNull();
    expect(plan.clips[1]?.transform?.matrix).toEqual([1, 0, 0, 1, 280, 0]);
    expect(plan.notes).toContain('letterboxed');
    expect(plan.estimatedBytes).toBeGreaterThan(0);
    const filled = planConcat(clips, request({ framing: 'fill' }), caps(2));
    expect(filled.notes).toContain('cropped');
    expect(filled.notes).not.toContain('letterboxed');
    const small = planConcat(clips, request({ size: '720p' }), caps(2));
    expect(small.video).toMatchObject({ width: 1280, height: 720 });
    const largest = planConcat([...clips].reverse(), request({ size: 'largest' }), caps(2));
    expect(largest.video).toMatchObject({ width: 1280, height: 720 });
  });

  it('writes WebM when asked, with Opus sound', async () => {
    const clips = [
      await clip({ frames: 60, audio: true }),
      await clip({ frames: 30, audio: true }),
    ];
    const plan = planConcat(clips, request({ container: 'webm' }), caps(2));
    expect(plan.container).toBe('webm');
    expect(plan.mime).toBe('video/webm');
    expect(plan.video).toMatchObject({ mode: 'encode', codec: 'vp9' });
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'opus' });
    expect(plan.obstacles).toEqual([{ code: 'webm-asked' }]);
    // No VP9 or VP8 encoder: the MP4 it can make, and a note that says so.
    const onlyAvc = caps(2, { encodeVideo: { avc: { codec: 'avc1.64001f', hardware: false } } });
    const fallback = planConcat(clips, request({ container: 'webm' }), onlyAvc);
    expect(fallback.container).toBe('mp4');
    expect(fallback.notes).toContain('mp4-output');
  });

  it('falls back to WebM where there is no H.264 encoder', async () => {
    const clips = [await clip({ frames: 60, audio: true }), webmClip()];
    const firefox = caps(2, {
      encodeVideo: { vp9: { codec: 'vp09.00.31.08', hardware: false } },
      encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
    });
    const plan = planConcat(clips, request(), firefox);
    expect(plan.container).toBe('webm');
    expect(plan.notes).toContain('webm-output');
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'opus' });
  });

  it('reads a clip it cannot demux from a playing video, and says it is slow', async () => {
    const clips = [await clip({ frames: 60, audio: true }), webmClip(640, 360, 3)];
    const plan = planConcat(clips, request(), caps(2));
    expect(plan.clips.map((c) => c.source)).toEqual(['samples', 'element']);
    expect(plan.clips.map((c) => c.audio)).toEqual(['samples', 'pcm']);
    expect(plan.clips[1]).toMatchObject({ at: 2, length: 3, rate: 30 });
    expect(plan.notes).toContain('slow-source');
    expect(plan.outputDuration).toBeCloseTo(5, 6);
    expect(plan.audio.mode).toBe('encode');
  });

  it('says in words when clips differ and this browser cannot re-encode', async () => {
    const clips = [await clip({ frames: 60 }), await clip({ frames: 30, width: 640, height: 360 })];
    expect(refusalOf(() => planConcat(clips, request(), NO_CONCAT_CAPABILITIES))).toEqual({
      problem: { code: 'cannot-reencode', encoderFailed: false },
      message: s.cannotReencode,
    });
    const broken = caps(2, { encodeVideo: {}, encoderFailedTest: true });
    expect(refusalOf(() => planConcat(clips, request(), broken)).problem).toEqual({
      code: 'cannot-reencode',
      encoderFailed: true,
    });
    const tooBig = caps(2, { encodeVideo: {} });
    expect(refusalOf(() => planConcat(clips, request(), tooBig))).toEqual({
      problem: { code: 'cannot-encode-size', width: 320, height: 240 },
      message: s.cannotEncodeSize(320, 240),
    });
    const blind = caps(2);
    blind.clips[1] = { decodeVideo: false, decodeAudio: false, playsInElement: false };
    expect(refusalOf(() => planConcat(clips, request(), blind))).toEqual({
      problem: { code: 'cannot-decode', clip: 1 },
      message: s.cannotDecode,
    });
  });

  it('refuses a result too large to assemble, before reading', async () => {
    const a = await clip({ frames: 60 });
    const b = await clip({ frames: 30 });
    const huge = { ...a, facts: { ...a.facts, size: MAX_CONCAT_OUTPUT_BYTES } };
    expect(refusalOf(() => planConcat([huge, b], request(), NO_CONCAT_CAPABILITIES))).toEqual({
      problem: { code: 'too-large', megabytes: 1024 },
      message: s.outputTooLarge,
    });
  });
});

describe('timing of copied samples', () => {
  it('starts each clip where the one before ended, decode times rising', async () => {
    const a = await demux(bytesSource(await clipBytes({ frames: 60, bFrames: true })));
    const b = await demux(bytesSource(await clipBytes({ frames: 30 })));
    const delay = 2 / 30;
    const first = concatVideoTiming(a.video!.table, 0, delay);
    const second = concatVideoTiming(b.video!.table, 2, delay);
    expect(first.dts[0]).toBe(0);
    expect(Math.min(...first.pts)).toBeCloseTo(delay, 6);
    // The clip without B-frames is shown as late as the one with them, so the seam is exact.
    expect(Math.min(...second.pts)).toBeCloseTo(2 + delay, 6);
    expect(second.dts[0]).toBeCloseTo(2, 6);
    expect(second.dts[0]!).toBeGreaterThan(first.dts[59]!);
    for (let i = 0; i < 60; i += 1) expect(first.pts[i]!).toBeGreaterThanOrEqual(first.dts[i]!);
    for (let i = 0; i < 30; i += 1) expect(second.pts[i]!).toBeGreaterThanOrEqual(second.dts[i]!);
  });

  it('tiles sound packet by packet so no seam is more than half a packet off', async () => {
    const lengths = [61 / 30, 1, 47 / 30];
    const tables = await Promise.all(
      [61, 30, 47].map(
        async (frames) =>
          (await demux(bytesSource(await clipBytes({ frames, audio: true })))).audio!.table,
      ),
    );
    let at = 0;
    const clips = tables.map((table, index) => {
      const entry = { table, zero: 0, at, length: lengths[index] ?? 0 };
      at += entry.length;
      return entry;
    });
    const { tiles, edit, gaps } = concatAudioTiming(clips);
    expect(gaps).toBe(0);
    // The first clip keeps its priming before the edit; decode times start at zero.
    expect(tiles[0]?.dts[0]).toBe(0);
    expect(edit.empty).toBe(0);
    expect(edit.mediaTime).toBeCloseTo(PRIMING / 48000, 6);
    expect(edit.duration).toBeCloseTo(at, 2);
    // Packets are written back to back across the seams.
    const all = tiles.flatMap((tile) => [...tile.dts]);
    for (let j = 1; j < all.length; j += 1) {
      expect(all[j]! - all[j - 1]!).toBeCloseTo(PACKET, 9);
    }
    // Each later clip starts with the packet that plays at its first frame, within half a packet.
    clips.forEach((entry, k) => {
      if (k === 0) return;
      const tile = tiles[k]!;
      const written = tile.dts[0]! - edit.mediaTime;
      const source = presentationTime(entry.table, tile.index[0]!);
      expect(Math.abs(written - (entry.at + source))).toBeLessThanOrEqual(PACKET / 2 + 1e-6);
    });
  });

  it('holds the last packet where a clip’s sound runs out, and counts the gap', async () => {
    const short = (await demux(bytesSource(await clipBytes({ frames: 60, audio: 1.5 })))).audio!
      .table;
    const full = (await demux(bytesSource(await clipBytes({ frames: 30, audio: true })))).audio!
      .table;
    const { tiles, gaps } = concatAudioTiming([
      { table: short, zero: 0, at: 0, length: 2 },
      { table: full, zero: 0, at: 2, length: 1 },
    ]);
    expect(gaps).toBeGreaterThan(0.4);
    expect(gaps).toBeLessThan(0.55);
    const first = tiles[0]!;
    const second = tiles[1]!;
    const lastOfFirst = first.dts.length - 1;
    // The second clip's sound waits for its picture; the packet before it is held until then.
    expect(second.dts[0]! - first.dts[lastOfFirst]!).toBeCloseTo(first.duration[lastOfFirst]!, 9);
    expect(first.duration[lastOfFirst]!).toBeGreaterThan(0.4);
  });
});

describe('joining without re-encoding', () => {
  it('writes every frame of every clip once, in order, on one clock', async () => {
    const inputs = [
      await clipBytes({ frames: 60, tag: 1 }),
      await clipBytes({ frames: 30, tag: 2 }),
      await clipBytes({ frames: 45, tag: 3 }),
    ];
    const { output, bytes, plan } = await join(inputs);
    expect(plan.lossless).toBe(true);
    const table = output.video!.table;
    expect(table.count).toBe(135);
    expect(output.facts.duration).toBeCloseTo(4.5, 3);
    expect(output.facts.video).toMatchObject({ width: 320, height: 240, family: 'avc' });
    const seen: [number, number][] = [];
    for (let i = 0; i < table.count; i += 1) {
      const data = sampleAt(bytes, table, i);
      seen.push([tagOf(data), shownOf(data)]);
      expect(presentationTime(table, i)).toBeCloseTo(i / 30, 4);
    }
    const expected = [
      ...Array.from({ length: 60 }, (_, i) => [1, i]),
      ...Array.from({ length: 30 }, (_, i) => [2, i]),
      ...Array.from({ length: 45 }, (_, i) => [3, i]),
    ];
    expect(seen).toEqual(expected);
    // Every clip still starts on its keyframe, so a player can seek to each join.
    expect(output.facts.video?.keyframes.map((t) => Math.round(t * 1000) / 1000)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    // The bytes of the samples are the sources' own.
    const source = await demux(bytesSource(inputs[1]!));
    expect(sampleAt(bytes, table, 60)).toEqual(sampleAt(inputs[1]!, source.video!.table, 0));
  });

  it('joins in the order given', async () => {
    const one = await clipBytes({ frames: 30, tag: 1 });
    const two = await clipBytes({ frames: 60, tag: 2 });
    const { output, bytes } = await join([two, one]);
    const table = output.video!.table;
    expect(tagOf(sampleAt(bytes, table, 0))).toBe(2);
    expect(tagOf(sampleAt(bytes, table, 60))).toBe(1);
    expect(output.facts.duration).toBeCloseTo(3, 3);
  });

  it('keeps B-frames in decode order and shows every frame at its time', async () => {
    const inputs = [
      await clipBytes({ frames: 60, tag: 1, bFrames: true }),
      await clipBytes({ frames: 30, tag: 2 }),
      await clipBytes({ frames: 60, tag: 3, bFrames: true }),
    ];
    const { output, bytes } = await join(inputs);
    const table = output.video!.table;
    expect(table.count).toBe(150);
    expect(output.facts.duration).toBeCloseTo(5, 3);
    const shown: { at: number; tag: number; frame: number }[] = [];
    for (let i = 0; i < table.count; i += 1) {
      if (i > 0) expect(table.dts[i]!).toBeGreaterThan(table.dts[i - 1]!);
      expect(table.cts[i]!).toBeGreaterThanOrEqual(table.dts[i]!);
      const data = sampleAt(bytes, table, i);
      shown.push({ at: presentationTime(table, i), tag: tagOf(data), frame: shownOf(data) });
    }
    shown.sort((a, b) => a.at - b.at);
    // In the order shown: clip 1's sixty frames, clip 2's thirty, clip 3's sixty, a frame apart.
    shown.forEach((entry, i) => {
      expect(entry.at).toBeCloseTo(i / 30, 4);
      const [tag, frame] = i < 60 ? [1, i] : i < 90 ? [2, i - 60] : [3, i - 90];
      expect([entry.tag, entry.frame]).toEqual([tag, frame]);
    });
  });

  it('copies the sound with the picture, each clip’s under its own frames', async () => {
    const inputs = [
      await clipBytes({ frames: 61, tag: 1, audio: true }),
      await clipBytes({ frames: 30, tag: 2, audio: true }),
      await clipBytes({ frames: 47, tag: 3, audio: true }),
    ];
    const { output, bytes, plan } = await join(inputs);
    expect(plan.audio.mode).toBe('copy');
    expect(output.facts.audio).toMatchObject({ family: 'aac', sampleRate: 48000, channels: 2 });
    expect(output.facts.duration).toBeCloseTo(138 / 30, 2);
    const table = output.audio!.table;
    const starts = [0, 61 / 30, 91 / 30];
    let clipIndex = 0;
    for (let i = 0; i < table.count; i += 1) {
      const data = sampleAt(bytes, table, i);
      const tag = data[1] ?? 0;
      const packet = (data[2] ?? 0) | ((data[3] ?? 0) << 8);
      if (i > 0) {
        expect(presentationTime(table, i) - presentationTime(table, i - 1)).toBeCloseTo(PACKET, 5);
      }
      if (tag !== clipIndex + 1) {
        clipIndex += 1;
        expect(tag).toBe(clipIndex + 1);
        // The packet that opens a clip is the one that played at its first frame there.
        const inSource = (packet * 1024 - PRIMING) / 48000;
        const inOutput = presentationTime(table, i) - (starts[clipIndex] ?? 0);
        expect(Math.abs(inOutput - inSource)).toBeLessThanOrEqual(PACKET / 2 + 1e-4);
      }
    }
    expect(clipIndex).toBe(2);
  });

  it('copies the picture alone when the sound is not wanted', async () => {
    const inputs = [
      await clipBytes({ frames: 60, tag: 1, audio: true }),
      await clipBytes({ frames: 30, tag: 2 }),
    ];
    const { output, plan } = await join(inputs, { audio: 'drop' });
    expect(plan.lossless).toBe(true);
    expect(output.audio).toBeNull();
    expect(output.video!.table.count).toBe(90);
    expect(output.facts.duration).toBeCloseTo(3, 3);
  });

  it('joins clips of different frame rates on their own timing', async () => {
    const inputs = [
      await clipBytes({ frames: 30, tag: 1, rate: 30 }),
      await clipBytes({ frames: 25, tag: 2, rate: 25, gop: 25 }),
    ];
    const { output, plan } = await join(inputs);
    expect(plan.lossless).toBe(true);
    const table = output.video!.table;
    expect(table.count).toBe(55);
    expect(output.facts.duration).toBeCloseTo(2, 3);
    expect(presentationTime(table, 30)).toBeCloseTo(1, 4);
    expect(presentationTime(table, 31)).toBeCloseTo(1.04, 4);
  });

  it('stops when the signal is aborted', async () => {
    const inputs = [await clipBytes({ frames: 30 }), await clipBytes({ frames: 30 })];
    const clips = await Promise.all(inputs.map((bytes) => clipOf(bytes)));
    const plan = planConcat(clips, request(), NO_CONCAT_CAPABILITIES);
    const stop = new AbortController();
    stop.abort();
    await expect(
      runConcat(
        inputs.map((bytes) => bytesSource(bytes)),
        plan,
        { signal: stop.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reports progress clip by clip, ending at one', async () => {
    const inputs = [await clipBytes({ frames: 600 }), await clipBytes({ frames: 600, tag: 1 })];
    const clips = await Promise.all(inputs.map((bytes) => clipOf(bytes)));
    const plan = planConcat(clips, request(), NO_CONCAT_CAPABILITIES);
    const seen: [number, number][] = [];
    await runConcat(
      inputs.map((bytes) => bytesSource(bytes)),
      plan,
      { onProgress: (fraction, index) => seen.push([fraction, index]) },
    );
    expect(seen[0]).toEqual([0, 0]);
    expect(seen.at(-1)).toEqual([1, 1]);
    expect(seen.some(([, index]) => index === 1)).toBe(true);
    for (let i = 1; i < seen.length; i += 1) {
      expect(seen[i]![0]).toBeGreaterThanOrEqual(seen[i - 1]![0]);
    }
  });
});
