import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  bitrateFloor,
  centredCrop,
  chooseBitrate,
  elementFrameTimes,
  evenRound,
  fitCrop,
  fitSize,
  makeRequest,
  MAX_OUTPUT_RATE,
  MIN_VIDEO_BITRATE,
  NO_CAPABILITIES,
  OVERHEAD_PER_SECOND,
  outputChoices,
  outputFrameRate,
  planJob,
  planToSize,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from './index';
import { s } from './strings';

/*
 * Scaling, cropping, frame-rate reduction, bit-rate targets, retiming and codec choice: the
 * planning half, tested across browsers' capability sets. The pixel half (that a crop or a scale
 * draws the right part of the picture) is tested in the browser by the tools that use it.
 */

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
/** Safari before AudioEncoder: H.264 only, no audio encoders. */
const SAFARI: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: false,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.64001f', hardware: true } },
  encodeAudio: {},
};
/** Firefox on Linux without an H.264 encoder: VP8/VP9 and Opus. */
const FIREFOX_LINUX: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: {
    vp9: { codec: 'vp09.00.30.08', hardware: false },
    vp8: { codec: 'vp8', hardware: false },
  },
  encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
};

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
      width: 1920,
      height: 1080,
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

function hevcFacts(): SourceFacts {
  const base = mp4Facts();
  return { ...base, video: { ...base.video!, codec: 'hvc1.1.6.L93.B0', family: 'hevc' } };
}

function webmFacts(): SourceFacts {
  const base = mp4Facts();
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
    audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: 96_000 },
  };
}

/* ------------------------------------------------------------------ scaling */

describe('fitSize', () => {
  const hd = { width: 1920, height: 1080 };

  it('scales to a height keeping the shape, with even sides', () => {
    expect(fitSize(hd, { width: null, height: 720 })).toEqual({
      width: 1280,
      height: 720,
      limited: false,
    });
    expect(fitSize(hd, { width: null, height: 480 })).toEqual({
      width: 854,
      height: 480,
      limited: false,
    });
    expect(fitSize(hd, { width: null, height: 360 })).toEqual({
      width: 640,
      height: 360,
      limited: false,
    });
    // A portrait phone video: 1080 × 1920 to 720 high.
    expect(fitSize({ width: 1080, height: 1920 }, { width: null, height: 720 })).toEqual({
      width: 406,
      height: 720,
      limited: false,
    });
  });

  it('fits inside a box: the tighter side decides', () => {
    expect(fitSize(hd, { width: 1000, height: 1000 })).toEqual({
      width: 1000,
      height: 562,
      limited: false,
    });
    expect(fitSize(hd, { width: 640, height: null })).toEqual({
      width: 640,
      height: 360,
      limited: false,
    });
  });

  it('never enlarges unless asked to', () => {
    expect(fitSize({ width: 640, height: 360 }, { width: null, height: 1080 })).toEqual({
      width: 640,
      height: 360,
      limited: true,
    });
    expect(
      fitSize({ width: 640, height: 360 }, { width: null, height: 720 }, { upscale: true }),
    ).toEqual({ width: 1280, height: 720, limited: false });
    // Exact sizes: each side is held to the source's.
    expect(
      fitSize({ width: 640, height: 360 }, { width: 800, height: 200 }, { keepAspect: false }),
    ).toEqual({ width: 640, height: 200, limited: true });
  });

  it('takes exact sizes when the shape is unlocked, evening odd sides down', () => {
    expect(fitSize(hd, { width: 1001, height: 501 }, { keepAspect: false })).toEqual({
      width: 1000,
      height: 500,
      limited: false,
    });
    expect(fitSize(hd, { width: 800, height: null }, { keepAspect: false })).toEqual({
      width: 800,
      height: 1080,
      limited: false,
    });
  });

  it('keeps the size for nothing, zero, negatives and NaN', () => {
    for (const bad of [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(fitSize(hd, { width: bad, height: bad })).toEqual({
        width: 1920,
        height: 1080,
        limited: false,
      });
    }
  });

  it('never goes below 2 pixels, and odd sources come out even', () => {
    expect(fitSize({ width: 1000, height: 3 }, { width: 10, height: null })).toEqual({
      width: 10,
      height: 2,
      limited: false,
    });
    expect(fitSize({ width: 853, height: 479 }, { width: null, height: null })).toEqual({
      width: 854,
      height: 480,
      limited: false,
    });
    expect(evenRound(0)).toBe(2);
    expect(evenRound(5)).toBe(6);
  });
});

/* ------------------------------------------------------------------ cropping */

describe('crop rectangles', () => {
  it('centres the largest rectangle of a ratio', () => {
    expect(centredCrop(1920, 1080, 1, 1)).toEqual({ x: 420, y: 0, width: 1080, height: 1080 });
    expect(centredCrop(1920, 1080, 9, 16)).toEqual({ x: 657, y: 0, width: 606, height: 1080 });
    expect(centredCrop(1920, 1080, 16, 9)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(centredCrop(1080, 1920, 16, 9)).toEqual({ x: 0, y: 657, width: 1080, height: 606 });
    expect(centredCrop(1920, 1080, 4, 5)).toEqual({ x: 528, y: 0, width: 864, height: 1080 });
    expect(centredCrop(1920, 1080, 4, 3)).toEqual({ x: 240, y: 0, width: 1440, height: 1080 });
  });

  it('gives the whole picture for a ratio that is not a number', () => {
    expect(centredCrop(640, 360, 0, 1)).toEqual({ x: 0, y: 0, width: 640, height: 360 });
    expect(centredCrop(640, 360, Number.NaN, 1)).toEqual({ x: 0, y: 0, width: 640, height: 360 });
  });

  it('makes any rectangle safe: inside, whole, even, at least 2', () => {
    expect(fitCrop({ x: 10.4, y: 20.6, width: 101, height: 51 }, 640, 360)).toEqual({
      x: 10,
      y: 21,
      width: 100,
      height: 50,
    });
    expect(fitCrop({ x: 600, y: 300, width: 200, height: 200 }, 640, 360)).toEqual({
      x: 440,
      y: 160,
      width: 200,
      height: 200,
    });
    expect(fitCrop({ x: -50, y: -1, width: 0, height: -9 }, 640, 360)).toEqual({
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    });
    expect(fitCrop({ x: Number.NaN, y: 0, width: 99_999, height: 99_999 }, 641, 361)).toEqual({
      x: 0,
      y: 0,
      width: 640,
      height: 360,
    });
  });

  it('plans a crop then a scale: the crop is in shown pixels, the size is final', () => {
    const plan = planJob(
      mp4Facts(),
      makeRequest({
        crop: { x: 420, y: 0, width: 1080, height: 1080 },
        size: { width: 720, height: 720 },
      }),
      CHROMIUM,
    );
    expect(plan.video).toMatchObject({ mode: 'encode', width: 720, height: 720 });
    if (plan.video.mode === 'encode') {
      expect(plan.video.transform).toMatchObject({ sx: 420, sy: 0, sw: 1080, sh: 1080 });
    }
    expect(plan.notes).toContain('resize');
  });

  it('crops a phone video stored sideways in the picture as it is shown', () => {
    const facts = mp4Facts();
    facts.video = { ...facts.video!, rotation: 90, matrix: rotationMatrix(90) };
    // Shown 1080 × 1920; keep the top 1080 × 1080 square.
    const plan = planJob(
      facts,
      makeRequest({ crop: { x: 0, y: 0, width: 1080, height: 1080 } }),
      CHROMIUM,
    );
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1080, height: 1080, rotation: 0 });
    if (plan.video.mode === 'encode') {
      // The top of the shown picture is the left of the stored one.
      expect(plan.video.transform).toMatchObject({ sx: 0, sy: 0, sw: 1080, sh: 1080 });
    }
  });
});

/* ------------------------------------------------------------------ frame rate */

describe('frame rate', () => {
  it('only ever lowers the rate', () => {
    expect(outputFrameRate(30, { frameRate: 24, speed: 1 })).toEqual({
      rate: 24,
      kept: false,
      capped: false,
    });
    expect(outputFrameRate(30, { frameRate: 30, speed: 1 })).toEqual({
      rate: null,
      kept: true,
      capped: false,
    });
    expect(outputFrameRate(24, { frameRate: 60, speed: 1 })).toEqual({
      rate: null,
      kept: true,
      capped: false,
    });
    // 29.97 asked of a 29.97 source keeps it.
    expect(outputFrameRate(30000 / 1001, { frameRate: 29.97, speed: 1 }).kept).toBe(true);
  });

  it('caps a speed-up at the most a player shows, unless the source is faster still', () => {
    expect(outputFrameRate(30, { frameRate: null, speed: 4 })).toEqual({
      rate: MAX_OUTPUT_RATE,
      kept: false,
      capped: true,
    });
    expect(outputFrameRate(30, { frameRate: null, speed: 2 })).toEqual({
      rate: null,
      kept: false,
      capped: false,
    });
    expect(outputFrameRate(120, { frameRate: null, speed: 1 })).toEqual({
      rate: null,
      kept: false,
      capped: false,
    });
    expect(outputFrameRate(120, { frameRate: null, speed: 2 }).rate).toBe(120);
  });

  it('a slow-down keeps every frame, each shown longer, never repeated', () => {
    expect(outputFrameRate(30, { frameRate: null, speed: 0.25 }).rate).toBeNull();
    // 15 fps asked of a 30 fps clip at half speed (15 fps after) keeps every frame.
    expect(outputFrameRate(30, { frameRate: 15, speed: 0.5 }).kept).toBe(true);
  });

  it('takes the asked rate when the source rate is unknown, within the cap', () => {
    expect(outputFrameRate(null, { frameRate: 24, speed: 1 }).rate).toBe(24);
    expect(outputFrameRate(null, { frameRate: 240, speed: 1 }).rate).toBe(MAX_OUTPUT_RATE);
    expect(outputFrameRate(null, { frameRate: null, speed: 4 }).rate).toBeNull();
  });

  it('plans the lower rate, and notes when an asked rate keeps every frame', () => {
    const lower = planJob(mp4Facts(), makeRequest({ frameRate: 15 }), CHROMIUM);
    expect(lower.video).toMatchObject({ mode: 'encode', frameRate: 15, nominalRate: 15 });
    const same = planJob(mp4Facts(), makeRequest({ frameRate: 60 }), CHROMIUM);
    expect(same.video).toMatchObject({ mode: 'encode', frameRate: null, nominalRate: 30 });
    expect(same.notes).toContain('frame-rate-kept');
  });

  it('from a playing video, takes frames at the source rate carried through the speed', () => {
    const slow = planJob(webmFacts(), makeRequest({ speed: 0.5 }), CHROMIUM);
    expect(slow.video).toMatchObject({ mode: 'encode', frameRate: 15 });
    const fast = planJob(webmFacts(), makeRequest({ speed: 4 }), CHROMIUM);
    expect(fast.video).toMatchObject({ mode: 'encode', frameRate: 60 });
    const plain = planJob(webmFacts(), makeRequest({ flip: 'horizontal' }), CHROMIUM);
    expect(plain.video).toMatchObject({ mode: 'encode', frameRate: 30 });
    const asked = planJob(webmFacts(), makeRequest({ frameRate: 12 }), CHROMIUM);
    expect(asked.video).toMatchObject({ mode: 'encode', frameRate: 12 });
  });

  it('from a playing video, seeks once per output frame, in source time', () => {
    // Slowed to half speed, 15 output frames a second are 30 source frames a second: one each.
    const slow = elementFrameTimes(planJob(webmFacts(), makeRequest({ speed: 0.5 }), CHROMIUM));
    expect(slow.rate).toBe(30);
    expect(slow.times).toHaveLength(300);
    expect(slow.times[1]).toBeCloseTo(1 / 30, 9);
    const quarter = elementFrameTimes(planJob(webmFacts(), makeRequest({ speed: 0.25 }), CHROMIUM));
    expect(quarter.rate).toBe(30);
    // Four times as fast, held at 60 output frames a second: every second source frame.
    const fast = elementFrameTimes(planJob(webmFacts(), makeRequest({ speed: 4 }), CHROMIUM));
    expect(fast.rate).toBe(15);
    expect(fast.times).toHaveLength(150);
    const plain = elementFrameTimes(
      planJob(webmFacts(), makeRequest({ flip: 'horizontal' }), CHROMIUM),
    );
    expect(plain.rate).toBe(30);
    const cut = elementFrameTimes(
      planJob(webmFacts(), makeRequest({ start: 2, end: 4, frameRate: 12 }), CHROMIUM),
    );
    expect(cut.rate).toBe(12);
    expect(cut.times[0]).toBe(2);
    expect(cut.times).toHaveLength(24);
  });
});

/* ------------------------------------------------------------------ retiming */

describe('speed', () => {
  it('divides the length and keeps the pitch by default', () => {
    const plan = planJob(mp4Facts(), makeRequest({ speed: 2 }), CHROMIUM);
    expect(plan.outputDuration).toBe(5);
    expect(plan.audio).toMatchObject({ mode: 'encode', tempo: 2, pitch: 'keep' });
    expect(plan.video).toMatchObject({ mode: 'encode', nominalRate: 60, frameRate: null });
  });

  it('changes the pitch like a tape when asked', () => {
    const plan = planJob(
      mp4Facts(),
      makeRequest({ speed: 0.5, speedAudio: 'change-pitch' }),
      CHROMIUM,
    );
    expect(plan.outputDuration).toBe(20);
    expect(plan.audio).toMatchObject({ mode: 'encode', tempo: 0.5, pitch: 'change' });
  });

  it('drops the sound when asked, and caps a 4× speed-up at 60 frames a second', () => {
    const plan = planJob(mp4Facts(), makeRequest({ speed: 4, audio: 'drop' }), CHROMIUM);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'asked' });
    expect(plan.outputDuration).toBe(2.5);
    expect(plan.video).toMatchObject({ mode: 'encode', frameRate: 60 });
    expect(plan.notes).toContain('frame-rate-capped');
  });

  it('cannot keep sound it cannot encode: Safari before AudioEncoder', () => {
    const plan = planJob(mp4Facts(), makeRequest({ speed: 1.5 }), SAFARI);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'cannot-encode' });
    expect(plan.notes).toContain('audio-not-encodable');
  });

  it('refuses speeds outside 0.25× to 4×', () => {
    for (const speed of [0.2, 4.5, 0, -1, Number.NaN]) {
      expect(() => planJob(mp4Facts(), makeRequest({ speed }), CHROMIUM)).toThrow(s.badSpeed);
    }
    expect(() => planJob(mp4Facts(), makeRequest({ speed: 0.25 }), CHROMIUM)).not.toThrow();
    expect(() => planJob(mp4Facts(), makeRequest({ speed: 4 }), CHROMIUM)).not.toThrow();
  });

  it('leaves plans without a speed change exactly as they were', () => {
    const plan = planJob(mp4Facts(), makeRequest({ flip: 'horizontal' }), CHROMIUM);
    expect(plan.audio).toEqual({ mode: 'copy' });
    expect(plan.video).toMatchObject({ frameRate: null, nominalRate: 30 });
    const trimmed = planJob(mp4Facts(), makeRequest({ start: 1, cut: 'exact' }), CHROMIUM);
    expect(trimmed.audio.mode).toBe('copy');
  });
});

/* ------------------------------------------------------------------ bit rate */

describe('target size', () => {
  it('gives the picture what the sound and container leave', () => {
    const target = 5_000_000; // 5 MB over 10 s = 4 Mb/s
    const { plan, videoBitrate, poor } = planToSize(mp4Facts(), makeRequest(), CHROMIUM, target);
    const expected = Math.floor((4_000_000 - 128_000 - OVERHEAD_PER_SECOND * 8) * 0.95);
    expect(videoBitrate).toBe(expected);
    expect(plan.video).toMatchObject({ mode: 'encode', bitrate: expected });
    expect(plan.audio).toEqual({ mode: 'copy' });
    expect(poor).toBe(false);
    expect(plan.estimatedBytes).toBeLessThanOrEqual(target);
    expect(plan.estimatedBytes).toBeGreaterThan(target * 0.9);
  });

  it('accounts for a trim and for the sound being re-encoded', () => {
    const facts = mp4Facts({
      audio: { codec: 'mp3', family: 'mp3', sampleRate: 44100, channels: 2, bitRate: 320_000 },
    });
    const { plan, videoBitrate } = planToSize(
      facts,
      makeRequest({ start: 0, end: 5 }),
      CHROMIUM,
      2_000_000,
    );
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'aac', bitrate: 128_000 });
    expect(videoBitrate).toBe(Math.floor((3_200_000 - 128_000 - 4800) * 0.95));
  });

  it('warns when the picture gets less than stays watchable', () => {
    const result = planToSize(mp4Facts(), makeRequest(), CHROMIUM, 500_000);
    expect(result.poor).toBe(true);
    expect(result.videoBitrate).toBeLessThan(bitrateFloor(1920, 1080, 30));
    // A smaller picture at the same size is fine.
    const smaller = planToSize(
      mp4Facts(),
      makeRequest({ size: { width: 640, height: 360 }, frameRate: 24 }),
      CHROMIUM,
      500_000,
    );
    expect(smaller.poor).toBe(false);
  });

  it('refuses a size nothing fits, naming the smallest that could work', () => {
    let caught: unknown = null;
    try {
      planToSize(mp4Facts(), makeRequest(), CHROMIUM, 100_000);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ToolError);
    const smallest = ((MIN_VIDEO_BITRATE / 0.95 + 128_000) * 10) / 8 + 6000;
    expect((caught as Error).message).toBe(
      s.targetTooSmall((Math.ceil((smallest / 1_048_576) * 10) / 10).toFixed(1)),
    );
    for (const bad of [0, -1, Number.NaN]) {
      expect(() => planToSize(mp4Facts(), makeRequest(), CHROMIUM, bad)).toThrow(ToolError);
    }
  });

  it('names what still works when the browser cannot re-encode', () => {
    expect(() => planToSize(mp4Facts(), makeRequest(), NO_CAPABILITIES, 5_000_000)).toThrow(
      s.cannotReencode,
    );
  });

  it('keeps the bit-rate floor the planner has always used', () => {
    expect(bitrateFloor(1920, 1080, 30)).toBe(1_244_160);
    expect(bitrateFloor(320, 240, 15)).toBe(200_000);
    expect(
      chooseBitrate({
        sourceBitRate: 100,
        sourceWidth: 1920,
        sourceHeight: 1080,
        sourceRate: 30,
        width: 1920,
        height: 1080,
        frameRate: 30,
      }),
    ).toBe(bitrateFloor(1920, 1080, 30));
  });
});

/* ------------------------------------------------------------------ codec choice */

describe('codec choice', () => {
  it('a named codec sets the container and the encoder', () => {
    const vp8 = planJob(mp4Facts(), makeRequest({ videoCodec: 'vp8' }), CHROMIUM);
    expect(vp8).toMatchObject({ container: 'webm', mime: 'video/webm', extension: 'webm' });
    expect(vp8.video).toMatchObject({ mode: 'encode', codec: 'vp8', codecString: 'vp8' });
    expect(vp8.audio).toMatchObject({ mode: 'encode', codec: 'opus' });
    const vp9 = planJob(mp4Facts(), makeRequest({ videoCodec: 'vp9' }), CHROMIUM);
    expect(vp9.video).toMatchObject({ mode: 'encode', codec: 'vp9' });
  });

  it('copies H.264 into MP4 untouched when H.264 is asked for', () => {
    const plan = planJob(mp4Facts(), makeRequest({ videoCodec: 'avc' }), NO_CAPABILITIES);
    expect(plan).toMatchObject({ lossless: true, container: 'mp4' });
    expect(plan.video.mode).toBe('copy');
  });

  it('re-encodes HEVC when H.264 is asked for, and when re-encoding is forced', () => {
    const hevc = planJob(hevcFacts(), makeRequest({ videoCodec: 'avc' }), CHROMIUM);
    expect(hevc.video).toMatchObject({ mode: 'encode', codec: 'avc' });
    expect(hevc.audio).toEqual({ mode: 'copy' });
    const forced = planJob(mp4Facts(), makeRequest({ reencode: true }), CHROMIUM);
    expect(forced.video).toMatchObject({ mode: 'encode', codec: 'avc' });
    // HEVC with no codec named is still copied, as before.
    expect(planJob(hevcFacts(), makeRequest(), NO_CAPABILITIES).video.mode).toBe('copy');
  });

  it('says plainly when the named encoder is missing', () => {
    expect(() => planJob(mp4Facts(), makeRequest({ videoCodec: 'vp9' }), SAFARI)).toThrow(
      s.noEncoder('vp9'),
    );
    expect(() => planJob(hevcFacts(), makeRequest({ videoCodec: 'avc' }), FIREFOX_LINUX)).toThrow(
      s.noEncoder('avc'),
    );
  });

  it('lists what each browser can make, and why not', () => {
    const chromium = outputChoices(mp4Facts(), makeRequest(), CHROMIUM);
    expect(chromium.map((c) => [c.codec, c.available, c.audio])).toEqual([
      ['avc', true, 'copy'],
      ['vp9', true, 'encode'],
      ['vp8', true, 'encode'],
    ]);
    const safari = outputChoices(mp4Facts(), makeRequest(), SAFARI);
    expect(safari.map((c) => [c.codec, c.available, c.why])).toEqual([
      ['avc', true, null],
      ['vp9', false, 'no-encoder'],
      ['vp8', false, 'no-encoder'],
    ]);
    const firefox = outputChoices(webmFacts(), makeRequest(), FIREFOX_LINUX);
    expect(firefox.map((c) => [c.codec, c.available, c.soundLost])).toEqual([
      ['avc', false, false],
      ['vp9', true, false],
      ['vp8', true, false],
    ]);
    const none = outputChoices(mp4Facts(), makeRequest(), NO_CAPABILITIES);
    expect(none.every((c) => !c.available && c.why === 'no-webcodecs')).toBe(true);
    const unreadable = outputChoices(mp4Facts(), makeRequest(), {
      ...CHROMIUM,
      decodeVideo: false,
      playsInElement: false,
    });
    expect(unreadable.every((c) => c.why === 'cannot-decode')).toBe(true);
  });

  it('says when the sound would be lost in a format', () => {
    const choices = outputChoices(webmFacts(), makeRequest(), SAFARI);
    expect(choices[0]).toMatchObject({ codec: 'avc', available: true, soundLost: true });
  });

  it('passes other failures on', () => {
    expect(() => outputChoices(mp4Facts({ duration: null }), makeRequest(), CHROMIUM)).toThrow(
      s.damaged,
    );
  });
});
