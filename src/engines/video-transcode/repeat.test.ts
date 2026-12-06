import { bytesSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import {
  demux,
  makeRequest,
  makeTable,
  MAX_REPEAT,
  MAX_REPEAT_OUTPUT_BYTES,
  NO_CAPABILITIES,
  planJob,
  presentationTime,
  recordingSink,
  repeatAudioTiming,
  repeatVideoRange,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type Capabilities,
  type RawSample,
  type Sink,
  type SourceFacts,
} from './index';
import { s } from './strings';

/*
 * Repeating a clip: the planner (pure), the timing of samples written again (pure), and whole
 * lossless jobs run in Node, checked frame by frame against the source.
 */

const AVCC = new Uint8Array([
  1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce,
]);
const ASC = new Uint8Array([0x11, 0x90]);
const PRIMING = 2112;
const PACKET = 1024 / 48000;

/** A fake H.264 sample naming the frame it shows. */
function frame(shown: number, key: boolean): Uint8Array {
  return new Uint8Array([0, 0, 0, 4, key ? 0x65 : 0x41, shown & 0xff, (shown >> 8) & 0xff, 0x80]);
}
const shownOf = (data: Uint8Array) => (data[5] ?? 0) | ((data[6] ?? 0) << 8);

/** 30 fps, a keyframe every `gop` frames, optional B-frames (I P B B, shown two frames late). */
async function clip(options: {
  frames: number;
  gop?: number;
  bFrames?: boolean;
  audio?: boolean;
}): Promise<Uint8Array> {
  const gop = options.gop ?? 30;
  const video: RawSample[] = [];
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
        data: frame(shown, shown % gop === 0),
        key: shown % gop === 0,
        dts: d / 30,
        pts: (shown + 2) / 30,
        duration: 1 / 30,
      }),
    );
  } else {
    for (let i = 0; i < options.frames; i += 1) {
      video.push({
        data: frame(i, i % gop === 0),
        key: i % gop === 0,
        pts: i / 30,
        duration: 1 / 30,
      });
    }
  }
  const seconds = options.frames / 30;
  const audio: RawSample[] = [];
  if (options.audio) {
    const packets = Math.ceil((seconds * 48000 + PRIMING) / 1024);
    for (let i = 0; i < packets; i += 1) {
      audio.push({
        data: new Uint8Array([0x21, i & 0xff, (i >> 8) & 0xff]),
        key: true,
        pts: (i * 1024) / 48000,
        duration: PACKET,
      });
    }
  }
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 320, height: 240, matrix: rotationMatrix(0) },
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
      video: { empty: 0, mediaTime: options.bFrames ? 2 / 30 : 0, duration: seconds },
      ...(options.audio
        ? { audio: { empty: 0, mediaTime: PRIMING / 48000, duration: seconds } }
        : {}),
    },
  });
}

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

function facts(overrides: Partial<SourceFacts> = {}): SourceFacts {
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

async function run(bytes: Uint8Array, changes: Parameters<typeof makeRequest>[0]) {
  const source = bytesSource(bytes);
  const input = await demux(source);
  const plan = planJob(input.facts, makeRequest(changes), NO_CAPABILITIES);
  const parts = await runPlan(source, input.facts, input, plan);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return { input, plan, output: await demux(bytesSource(out)), bytes: out };
}

/** The bytes of sample `i` of a table read from `file`. */
function sampleAt(file: Uint8Array, table: ReturnType<typeof makeTable>, i: number): Uint8Array {
  const offset = table.offset[i] ?? 0;
  return file.subarray(offset, offset + (table.size[i] ?? 0));
}

describe('planning a repeat', () => {
  it('copies an MP4 three times without asking the browser anything', () => {
    const once = planJob(facts(), makeRequest({ start: 2, end: 6, cut: 'fast' }), NO_CAPABILITIES);
    const plan = planJob(
      facts(),
      makeRequest({ start: 2, end: 6, cut: 'fast', repeat: 3 }),
      NO_CAPABILITIES,
    );
    expect(plan.lossless).toBe(true);
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio.mode).toBe('copy');
    expect(plan.outputDuration).toBeCloseTo(12, 6);
    expect(plan.repeat).toEqual({ count: 3, boomerang: false, pass: 4 });
    expect(plan.estimatedBytes).toBe(once.estimatedBytes * 3);
    expect(plan.notes).toContain('repeat');
  });

  it('plans exactly as before when nothing optional is asked', () => {
    for (const changes of [{}, { start: 1, end: 5 }, { rotate: 90 as const }]) {
      const a = planJob(facts(), makeRequest(changes), CHROMIUM);
      const b = planJob(facts(), makeRequest({ ...changes, repeat: 1 }), CHROMIUM);
      expect(b).toEqual(a);
      expect(a.repeat).toBeUndefined();
    }
    expect(Object.keys(makeRequest({}))).not.toContain('repeat');
  });

  it('re-encodes an exact cut once and repeats it', () => {
    const plan = planJob(facts(), makeRequest({ start: 1, end: 3, repeat: 4 }), CHROMIUM);
    expect(plan.video.mode).toBe('encode');
    expect(plan.audio.mode).toBe('copy');
    expect(plan.repeat?.pass).toBeCloseTo(2, 6);
    expect(plan.outputDuration).toBeCloseTo(8, 6);
  });

  it('refuses counts out of range and results too long or too large, before reading', () => {
    for (const repeat of [0, -1, 1.5, MAX_REPEAT + 1, Number.NaN]) {
      expect(() => planJob(facts(), makeRequest({ repeat }), NO_CAPABILITIES)).toThrow(
        s.badRepeat(MAX_REPEAT),
      );
    }
    // 10 s × 100 is under an hour; 7 Mbit/s × 1000 s is far over the byte ceiling.
    const error = (() => {
      try {
        planJob(facts(), makeRequest({ repeat: 100 }), NO_CAPABILITIES);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(ToolError);
    expect((error as Error).message).toBe(s.repeatTooLarge(MAX_REPEAT_OUTPUT_BYTES / 1048576));
    const long = facts({ duration: 600, video: { ...facts().video!, bitRate: 100_000 } });
    expect(() => planJob(long, makeRequest({ repeat: 7, audio: 'drop' }), NO_CAPABILITIES)).toThrow(
      s.repeatTooLong(60),
    );
    expect(planJob(long, makeRequest({ repeat: 6, audio: 'drop' }), NO_CAPABILITIES).lossless).toBe(
      true,
    );
  });
});

describe('repeat timing', () => {
  it('closes a range over B-frames: a P-frame shown after the end carries the end with it', () => {
    // Decode order I0 P3 B1 B2 P6 B4 B5, each shown at its number / 30.
    const order = [0, 3, 1, 2, 6, 4, 5];
    const table = makeTable({
      timescale: 30,
      dts: order.map((_, i) => i),
      cts: order,
      duration: order.map(() => 1),
      sync: order.map((n) => n === 0),
    });
    const closed = repeatVideoRange(table, 0, 5 / 30);
    expect(closed?.range).toEqual({ first: 0, last: 6 });
    expect(closed?.period).toBeCloseTo(7 / 30, 9);
    expect(repeatVideoRange(table, 0, 3 / 30)?.period).toBeCloseTo(4 / 30, 9);
  });

  it('refuses an open group whose leading frames are shown before their keyframe', () => {
    // I2 B0 B1 P3: the B-frames belong before the keyframe they are decoded after.
    const table = makeTable({
      timescale: 30,
      dts: [0, 1, 2, 3],
      cts: [2, 0, 1, 3],
      duration: [1, 1, 1, 1],
      sync: [true, false, false, false],
    });
    expect(repeatVideoRange(table, 2 / 30, 4 / 30)).toBeNull();
  });

  it('tiles sound within half a packet at every seam, without drift over a hundred passes', () => {
    const packets = 2000;
    const table = makeTable({
      timescale: 48000,
      dts: Array.from({ length: packets }, (_, i) => i * 1024),
      cts: Array.from({ length: packets }, (_, i) => i * 1024),
      duration: Array.from({ length: packets }, () => 1024),
      sync: Array.from({ length: packets }, () => true),
    });
    const start = 1.0;
    const period = 0.7; // not a whole number of packets (32.8125)
    const timing = repeatAudioTiming(table, start, period, 100, 0.1)!;
    const mediaTime = timing.edit.mediaTime;
    let pass = 0;
    let previousSource = -Infinity;
    for (let j = 0; j < timing.index.length; j += 1) {
      const out = (timing.pts[j] ?? 0) - mediaTime;
      const source = presentationTime(table, timing.index[j] ?? 0);
      if (out < 0) continue;
      if (source < previousSource) pass += 1;
      previousSource = source;
      // Where this packet's middle is heard, the picture of its pass shows source time…
      const picture = start + out + PACKET / 2 - pass * period;
      expect(Math.abs(source + PACKET / 2 - picture)).toBeLessThanOrEqual(PACKET / 2 + 1e-9);
    }
    expect(pass).toBe(99);
    // Back to back: every packet starts where the one before ends.
    for (let j = 1; j < timing.index.length; j += 1) {
      expect((timing.dts[j] ?? 0) - (timing.dts[j - 1] ?? 0)).toBeCloseTo(PACKET, 9);
    }
    expect(timing.edit.duration).toBeCloseTo(70, 6);
  });

  it('a recording sink writes the unit again, each copy a unit later', () => {
    const seen: [number, number, boolean][] = [];
    const sink: Sink = {
      addVideo: (_d, key, pts, _duration, dts = pts) => seen.push([pts, dts, key]),
      addAudio: () => undefined,
      finish: () => [],
    };
    const recorder = recordingSink(sink);
    recorder.addVideo(new Uint8Array(1), true, 0, 0.5);
    recorder.addVideo(new Uint8Array(1), false, 0.5, 0.5);
    recorder.replay(3, 1);
    expect(seen).toEqual([
      [0, 0, true],
      [0.5, 0.5, false],
      [1, 1, true],
      [1.5, 1.5, false],
      [2, 2, true],
      [2.5, 2.5, false],
    ]);
  });
});

describe('lossless repeat (Node, no WebCodecs)', () => {
  /**
   * Runs a lossless repeat and checks it frame by frame: the frame shown at output time t is the
   * source frame shown `t mod period` after the start, each pass begins on a keyframe, and every
   * packet of sound is heard within half a packet of the picture it belongs to.
   */
  async function check(
    options: Parameters<typeof clip>[0],
    changes: Parameters<typeof makeRequest>[0],
    expected: { first: number; perPass: number },
  ) {
    const { input, plan, output, bytes } = await run(await clip(options), changes);
    const count = changes?.repeat ?? 1;
    const out = output.video!.table;
    const { first, perPass } = expected;
    expect(out.count).toBe(perPass * count);
    const period = perPass / 30;
    expect(output.facts.duration).toBeCloseTo(period * count, 2);
    const frames = Array.from({ length: out.count }, (_, i) => ({
      time: presentationTime(out, i),
      shown: shownOf(sampleAt(bytes, out, i)),
      key: out.sync[i] === 1,
    })).sort((a, b) => a.time - b.time);
    frames.forEach((f, k) => {
      expect(f.time).toBeCloseTo(k / 30, 4);
      expect(f.shown).toBe(first + (k % perPass));
      if (k % perPass === 0) expect(f.key).toBe(true);
    });
    if (options.audio) {
      const asrc = input.audio!.table;
      const aout = output.audio!.table;
      let checked = 0;
      for (let j = 0; j < aout.count; j += 1) {
        const at = presentationTime(aout, j) + PACKET / 2;
        if (at < 0 || at >= period * count) continue;
        const data = sampleAt(bytes, aout, j);
        const packet = (data[1] ?? 0) | ((data[2] ?? 0) << 8);
        const heard = presentationTime(asrc, packet) + PACKET / 2;
        const showing = frames.filter((f) => f.time <= at + 1e-9).pop()!;
        const seen = showing.shown / 30 + (at - showing.time);
        // At a seam a packet may already belong to the next pass (or still to the last one): the
        // difference is then a whole pass, less at most half a packet.
        let off = heard - seen;
        off -= Math.round(off / period) * period;
        expect(Math.abs(off)).toBeLessThanOrEqual(PACKET / 2 + 2e-4);
        checked += 1;
      }
      expect(checked).toBeGreaterThan(count * Math.floor(period / PACKET) - 2);
      expect(output.audio!.table.count).toBeGreaterThan(0);
    }
    return { plan, output };
  }

  it('plays a whole clip three times, frame for frame, sound in sync at every seam', async () => {
    const { plan } = await check(
      { frames: 60, audio: true },
      { repeat: 3, cut: 'fast' },
      { first: 0, perPass: 60 },
    );
    expect(plan.lossless).toBe(true);
  });

  it('repeats a fast cut from its keyframe, with B-frames, five times', async () => {
    const { plan } = await check(
      { frames: 150, gop: 30, bFrames: true, audio: true },
      { start: 1.4, end: 2.5, repeat: 5, cut: 'fast' },
      // From the keyframe at 1 s. Frame 74 needs P-frame 75, shown at 2.5 s, so the pass runs
      // through frame 75: 46 frames.
      { first: 30, perPass: 46 },
    );
    expect(plan.start).toBeCloseTo(1, 6);
  });

  it('carries an end between frames on to the end of that frame', async () => {
    await check({ frames: 90 }, { end: 1.01, repeat: 2, cut: 'fast' }, { first: 0, perPass: 31 });
  });

  it('copies a long repeat in order: a hundred passes of a short clip', async () => {
    await check(
      { frames: 15, audio: true },
      { repeat: 100, cut: 'fast' },
      { first: 0, perPass: 15 },
    );
  });
});
