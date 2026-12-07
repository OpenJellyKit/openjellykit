import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  BOOMERANG_MAX_SECONDS,
  boomerangSpan,
  makeRequest,
  makeTable,
  NO_CAPABILITIES,
  passShape,
  planJob,
  probeSize,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from './index';
import { backwardFrames, backwardPass, pictureGroups } from './reverse';
import { s } from './strings';

/*
 * Boomerang: forwards, then backwards. The planner and the layout of the backward pass are pure
 * and tested here across browsers; the decoding of each group of pictures runs in the browser
 * (media/video-looper's browser test checks the frames of a real boomerang).
 */

const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.64001f', hardware: true } },
  encodeAudio: {
    aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 },
    opus: { codec: 'opus', sampleRate: 48000, channels: 2 },
  },
};
const SAFARI: Capabilities = { ...CHROMIUM, decodeAudio: false, encodeAudio: {} };

function facts(overrides: Partial<SourceFacts> = {}, video: object = {}): SourceFacts {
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
      keyframes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      colorSpace: null,
      ...video,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...overrides,
  };
}

function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
}

/** 30 fps frames, a keyframe every `gop`, shown in order. */
function table(frames: number, gop = 30) {
  return makeTable({
    timescale: 30,
    dts: Array.from({ length: frames }, (_, i) => i),
    cts: Array.from({ length: frames }, (_, i) => i),
    duration: Array.from({ length: frames }, () => 1),
    sync: Array.from({ length: frames }, (_, i) => i % gop === 0),
  });
}

describe('planning a boomerang', () => {
  it('re-encodes, plays the sound backwards too, and loops without a stall', () => {
    const plan = planJob(facts(), makeRequest({ start: 1, end: 3, boomerang: true }), CHROMIUM);
    expect(plan.video.mode).toBe('encode');
    expect(plan.audio.mode).toBe('encode');
    expect(plan.notes).toEqual(expect.arrayContaining(['boomerang', 'audio-reversed']));
    expect(plan.repeat).toEqual({ count: 1, boomerang: true, pass: 2 });
    // Forwards 2 s, backwards 2 s less the turn frame and the first frame.
    expect(plan.outputDuration).toBeCloseTo(4 - 2 / 30, 6);
    if (plan.video.mode === 'encode') expect(plan.video.transform).not.toBeNull();
  });

  it('repeats a boomerang as a whole unit', () => {
    const plan = planJob(
      facts(),
      makeRequest({ start: 0, end: 1, boomerang: true, repeat: 3 }),
      CHROMIUM,
    );
    expect(plan.outputDuration).toBeCloseTo(3 * (2 - 2 / 30), 6);
    expect(plan.notes).toEqual(expect.arrayContaining(['boomerang', 'repeat']));
  });

  it('without an audio encoder the boomerang is silent, and says so', () => {
    const plan = planJob(facts(), makeRequest({ boomerang: true, end: 2 }), SAFARI);
    expect(plan.audio).toEqual({ mode: 'drop', why: 'cannot-encode' });
    expect(plan.notes).toContain('audio-not-encodable');
    expect(plan.notes).not.toContain('audio-reversed');
  });

  it('needs WebCodecs: where there are none it says what still works', () => {
    expect(
      thrown(() => planJob(facts(), makeRequest({ boomerang: true }), NO_CAPABILITIES)).message,
    ).toBe(s.cannotReencode);
  });

  it('needs an index it can decode: a file read by playing it is refused in words', () => {
    const webm = facts(
      { container: 'webm', demuxed: false, notDemuxed: 'not-mp4' },
      { codec: 'vp8', family: 'vp8', keyframes: [] },
    );
    const error = thrown(() =>
      planJob(webm, makeRequest({ boomerang: true, end: 2 }), {
        ...CHROMIUM,
        encodeVideo: { ...CHROMIUM.encodeVideo, vp9: { codec: 'vp09.00.10.08', hardware: false } },
      }),
    );
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.boomerangNeedsIndex);
    // The same file still repeats.
    expect(() => planJob(webm, makeRequest({ repeat: 2 }), CHROMIUM)).not.toThrow();
  });

  it('makes a 4K picture smaller to fit memory, and asks the encoder about that size', () => {
    const big = facts({}, { width: 3840, height: 2160 });
    const plan = planJob(big, makeRequest({ boomerang: true, end: 2 }), CHROMIUM);
    expect(plan.video.mode === 'encode' && [plan.video.width, plan.video.height]).toEqual([
      1280, 720,
    ]);
    expect(plan.notes).toContain('boomerang-scaled');
    expect(probeSize(big.video!, makeRequest({ boomerang: true }))).toMatchObject({
      width: 1280,
      height: 720,
    });
    // A portrait phone video keeps its shape.
    const phone = facts({}, { width: 1920, height: 1080, rotation: 90 });
    const turned = planJob(phone, makeRequest({ boomerang: true, end: 2 }), CHROMIUM);
    expect(turned.video.mode === 'encode' && [turned.video.width, turned.video.height]).toEqual([
      720, 1280,
    ]);
    // Small pictures are left alone.
    const small = planJob(facts(), makeRequest({ boomerang: true, end: 2 }), CHROMIUM);
    expect(small.notes).not.toContain('boomerang-scaled');
  });

  it('refuses before reading: too long a part, keyframes too far apart, a speed change', () => {
    const long = facts({ duration: 120 }, { keyframes: Array.from({ length: 120 }, (_, i) => i) });
    expect(thrown(() => planJob(long, makeRequest({ boomerang: true }), CHROMIUM)).message).toBe(
      s.boomerangTooLong(BOOMERANG_MAX_SECONDS),
    );
    expect(() =>
      planJob(long, makeRequest({ boomerang: true, start: 10, end: 70 }), CHROMIUM),
    ).not.toThrow();
    // One keyframe in ten seconds of 720p: 300 frames of 3.7 MB is over the budget.
    const sparse = facts({}, { keyframes: [0] });
    const error = thrown(() => planJob(sparse, makeRequest({ boomerang: true }), CHROMIUM));
    expect(error.message).toBe(s.boomerangKeyframes('10'));
    // A short part of it holds only that part's frames.
    expect(() => planJob(sparse, makeRequest({ boomerang: true, end: 1 }), CHROMIUM)).not.toThrow();
    expect(
      thrown(() => planJob(facts(), makeRequest({ boomerang: true, speed: 2 }), CHROMIUM)).message,
    ).toBe(s.boomerangAlone);
  });
});

describe('the backward pass', () => {
  it('turns on the last frame and comes back to the second', () => {
    const t = table(60);
    expect(boomerangSpan(t, 0.5, 1.5)).toEqual({
      firstEnd: expect.closeTo(16 / 30, 9) as number,
      lastStart: expect.closeTo(44 / 30, 9) as number,
      frames: 30,
    });
    const plan = planJob(
      facts({ duration: 2 }),
      makeRequest({ start: 0.5, end: 1.5, boomerang: true }),
      CHROMIUM,
    );
    const shape = passShape(plan, t)!;
    expect(shape.pass).toBeCloseTo(1, 9);
    expect(shape.backward).toEqual({
      from: expect.closeTo(16 / 30, 9) as number,
      to: expect.closeTo(44 / 30, 9) as number,
    });
    expect(shape.unit).toBeCloseTo(2 - 2 / 30, 9);
  });

  it('plays frames 2 to n-1 last first, back to back from the end of the forward pass', () => {
    const t = table(60, 20);
    expect(pictureGroups(t)).toEqual([
      { first: 0, last: 19 },
      { first: 20, last: 39 },
      { first: 40, last: 59 },
    ]);
    // Frames 0..59 forwards (2 s); backwards frames 58 down to 1.
    const groups = backwardFrames(t, { from: 1 / 30, to: 59 / 30 }, 2);
    expect(groups.map((g) => g.first)).toEqual([40, 20, 0]);
    const shown = groups.flatMap((g) =>
      [...g.frames.entries()].map(([us, f]) => ({ frame: Math.round((us / 1e6) * 30), ...f })),
    );
    shown.sort((a, b) => a.time - b.time);
    expect(shown.map((f) => f.frame)).toEqual(Array.from({ length: 58 }, (_, i) => 58 - i));
    shown.forEach((f, k) => {
      expect(f.time).toBeCloseTo(2 + k / 30, 9);
      expect(f.duration).toBeCloseTo(1 / 30, 9);
    });
  });

  it('a clip of two frames has no backward pass', () => {
    const t = table(2);
    const plan = planJob(
      facts({ duration: 2 / 30 }, { keyframes: [0] }),
      makeRequest({ boomerang: true }),
      CHROMIUM,
    );
    const shape = passShape(plan, t)!;
    expect(shape.backward).toBeNull();
    expect(shape.unit).toBeCloseTo(2 / 30, 9);
  });

  it('closes every remaining GOP frame if encoding fails mid-group', async () => {
    const t = table(5, 5);
    const plan = planJob(
      facts({ duration: 5 / 30 }, { keyframes: [0] }),
      makeRequest({ boomerang: true }),
      CHROMIUM,
    );
    const shape = passShape(plan, t)!;
    const decodedClosed: number[] = [];
    const paintedClosed: number[] = [];

    const origDecoder = globalThis.VideoDecoder;
    const origChunk = globalThis.EncodedVideoChunk;

    class MockChunk {
      timestamp: number;
      constructor(init: { timestamp: number }) {
        this.timestamp = init.timestamp;
      }
    }
    class MockDecoder {
      state: CodecState = 'unconfigured';
      decodeQueueSize = 0;
      private out: (frame: VideoFrame) => void;
      constructor(init: { output: (frame: VideoFrame) => void }) {
        this.out = init.output;
      }
      configure() {
        this.state = 'configured';
      }
      decode(chunk: MockChunk) {
        const ts = chunk.timestamp;
        this.out({
          timestamp: ts,
          close: () => decodedClosed.push(ts),
        } as unknown as VideoFrame);
      }
      async flush() {}
      close() {
        this.state = 'closed';
      }
      addEventListener() {}
      removeEventListener() {}
    }

    globalThis.VideoDecoder = MockDecoder as unknown as typeof VideoDecoder;
    globalThis.EncodedVideoChunk = MockChunk as unknown as typeof EncodedVideoChunk;
    try {
      const source = { size: 16, read: async () => new Uint8Array(4) };
      const track = {
        kind: 'video' as const,
        codec: 'avc1.64001f',
        description: null,
        table: t,
      };
      const pass = backwardPass(source, track, facts({ duration: 5 / 30 }), shape, () => undefined);
      let putCount = 0;
      await expect(
        pass({
          paint: (image) => {
            const ts = image.timestamp;
            return {
              timestamp: ts,
              close: () => paintedClosed.push(ts),
            } as unknown as VideoFrame;
          },
          put: async (frame) => {
            putCount += 1;
            if (putCount === 1) {
              frame.close();
              return;
            }
            throw new Error('encoder boom');
          },
          failed: () => null,
        }),
      ).rejects.toThrow(ToolError);
      // All 5 decoded frames were closed, and all 3 painted backward frames (indices 3, 2, 1) were closed.
      expect(decodedClosed).toHaveLength(5);
      expect(paintedClosed).toHaveLength(3);
    } finally {
      globalThis.VideoDecoder = origDecoder;
      globalThis.EncodedVideoChunk = origChunk;
    }
  });
});
