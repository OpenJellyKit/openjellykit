/**
 * The re-encoding pipeline with stand-ins for the browser's codecs: decode times for B-frames,
 * every frame reaching the file from a slow encoder, the watchdog on a pipeline that stalls, and
 * the test encode that proves an encoder before a job relies on it.
 */
import { bytesSource } from '@/engines/media-container';
import { isToolError } from '@/lib/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSink,
  DecodeOrder,
  demux,
  makeRequest,
  planJob,
  presentationTime,
  proveVideoEncoder,
  PROOF_SECONDS,
  resetVideoProofs,
  runPlan,
  stalledError,
  Watchdog,
  writeVideoFile,
  type Capabilities,
  type Clock,
  type RawSample,
} from './index';
import { probeCapabilities } from './capabilities';
import { s } from './strings';
import { encodeAudio, encodeVideo, FramePainter, MAX_QUEUE, waitForQueue } from './transcode';

/* ------------------------------------------------------------------ decode order */

describe('DecodeOrder', () => {
  const run = (pts: number[], keys: number[]) => {
    const out: { pts: number; dts: number; key: boolean; payload: number }[] = [];
    const order = new DecodeOrder<number>((chunk) => out.push(chunk));
    pts.forEach((time, index) => order.push(time, keys.includes(index), index));
    order.flush();
    return { out, shift: order.shift };
  };
  const valid = (out: { pts: number; dts: number }[]) => {
    expect(out[0]?.dts).toBe(0);
    out.forEach((chunk, index) => {
      expect(chunk.dts).toBeLessThanOrEqual(chunk.pts + 1e-9);
      if (index > 0) expect(chunk.dts).toBeGreaterThan(out[index - 1]?.dts ?? -Infinity);
    });
  };

  it('leaves frames in presentation order alone', () => {
    const { out, shift } = run([0, 1, 2, 3, 4], [0, 3]);
    expect(shift).toBe(0);
    expect(out.map((c) => [c.pts, c.dts])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ]);
    valid(out);
  });

  it('gives B-frames rising decode times, the delay moved into the edit', () => {
    // Decode order I0 P3 B1 B2 P6 B4 B5, as an encoder with B-frames hands them over.
    const f = 1 / 30;
    const { out, shift } = run([0, 3 * f, f, 2 * f, 6 * f, 4 * f, 5 * f], [0]);
    expect(shift).toBeCloseTo(f, 6);
    valid(out);
    expect(out.map((c) => c.payload)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Shown at their own times once the edit takes the shift off.
    expect(out.map((c) => Math.round((c.pts - shift) / f))).toEqual([0, 3, 1, 2, 6, 4, 5]);
  });

  it('fits a later group that reorders more deeply than the first', () => {
    // No B-frames in the first group, then P8 B5 B6 B7 after the keyframe at 4.
    const { out } = run([0, 1, 2, 3, 4, 8, 5, 6, 7], [0, 4]);
    valid(out);
    expect(out).toHaveLength(9);
  });

  it('writes an MP4 whose frames read back at the times they were encoded', async () => {
    const f = 1 / 30;
    const shown = [0, 3, 1, 2, 6, 4, 5, 9, 7, 8];
    const sink = await createSink('mp4', { codec: 'avc', width: 320, height: 240 }, null);
    const order = new DecodeOrder<number>((chunk) =>
      sink.addVideo(
        frameBytes(chunk.payload, chunk.key),
        chunk.key,
        chunk.pts,
        f,
        chunk.dts,
        chunk.payload === 0 ? AVC_CONFIG : undefined,
      ),
    );
    shown.forEach((index) => order.push(index * f, index === 0, index));
    order.flush();
    const parts = sink.finish({
      video: { empty: 0, mediaTime: order.shift, duration: shown.length * f },
    });
    const output = await demux(bytesSource(join(parts)));
    const table = output.video?.table;
    expect(table?.count).toBe(10);
    const times = Array.from({ length: 10 }, (_, i) => (table ? presentationTime(table, i) : -1));
    expect(times.map((t) => Math.round(t / f))).toEqual(shown);
    expect(output.facts.duration).toBeCloseTo(10 * f, 3);
  });
});

/* ------------------------------------------------------------------ watchdog */

function fakeClock() {
  let time = 0;
  const ticks = new Set<() => void>();
  const clock: Clock = {
    now: () => time,
    every(_ms, tick) {
      ticks.add(tick);
      return () => ticks.delete(tick);
    },
  };
  return {
    clock,
    /** Time passes with the timers running: a tick every quarter of a second, as in a browser. */
    advance(ms: number) {
      for (let left = ms; left > 0; left -= 250) {
        time += Math.min(250, left);
        for (const tick of [...ticks]) tick();
      }
    },
    /** Time passes with the page suspended (a phone switched to another app): no tick at all. */
    suspend(ms: number) {
      time += ms;
    },
    get watching() {
      return ticks.size;
    },
  };
}

describe('Watchdog', () => {
  it('trips after the stated time without progress, releasing first, then settling waiters', async () => {
    const time = fakeClock();
    const events: string[] = [];
    const dog = new Watchdog(() => events.push('released'), 20, time.clock);
    const never = new Promise<string>(() => undefined);
    const waiting = dog.guard(never).catch((error: unknown) => {
      events.push('settled');
      return error;
    });
    time.advance(19_000);
    dog.beat();
    time.advance(19_000);
    expect(dog.stalled).toBeNull();
    time.advance(1_000);
    expect(dog.stalled?.message).toBe(s.codecsStalled);
    expect(dog.stalled?.detail).toBe(s.codecsStalledDetail(20));
    const error = await waiting;
    expect(isToolError(error) && error.message).toBe(s.codecsStalled);
    expect(events).toEqual(['released', 'settled']);
    expect(time.watching).toBe(0);
    await expect(dog.guard(Promise.resolve(1))).rejects.toBe(dog.stalled);
  });

  it('lets work that keeps moving finish, and stops watching when disposed', async () => {
    const time = fakeClock();
    const dog = new Watchdog(() => undefined, 5, time.clock);
    for (let step = 0; step < 100; step += 1) {
      time.advance(4_000);
      dog.beat();
    }
    await expect(dog.guard(Promise.resolve('done'))).resolves.toBe('done');
    dog.dispose();
    expect(time.watching).toBe(0);
    time.advance(60_000);
    expect(dog.stalled).toBeNull();
  });

  it('does not count time the page was suspended, when no codec could have answered', () => {
    const time = fakeClock();
    const released: string[] = [];
    const dog = new Watchdog(() => released.push('released'), 20, time.clock);
    time.advance(10_000);
    // A phone switched to another app for a minute: no timer ran, so nothing can be blamed.
    time.suspend(60_000);
    time.advance(250);
    expect(dog.stalled).toBeNull();
    time.advance(19_000);
    expect(dog.stalled).toBeNull();
    // Twenty seconds of running time without a frame is still a stall.
    time.advance(1_000);
    expect(dog.stalled?.message).toBe(s.codecsStalled);
    expect(released).toEqual(['released']);
  });

  it('says in words what stopped and what still works', () => {
    const error = stalledError(20);
    expect(error.message).toBe(
      'This browser’s video codecs stopped responding, so the video was not re-encoded.',
    );
    expect(error.detail).toMatch(/^Nothing was decoded or encoded for 20 seconds/);
    expect(error.detail).toMatch(/Removing the sound, rotating .* and a fast cut at a keyframe/);
  });
});

/* ------------------------------------------------------------------ fake codecs */

const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xda, 0x02, 0x80, 0xbf, 0xe5, 0x84];
const PPS = [0x68, 0xce, 0x3c, 0x80];
const AVC_BOX = new Uint8Array([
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
const AVC_CONFIG = {
  codec: 'avc1.42c01e',
  description: AVC_BOX,
  codedWidth: 320,
  codedHeight: 240,
};

function frameBytes(index: number, key: boolean): Uint8Array {
  return new Uint8Array([0, 0, 0, 4, key ? 0x65 : 0x41, index & 0xff, (index >> 8) & 0xff, 0x80]);
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Two seconds at 30 fps, a keyframe each second, 320 × 240. */
async function source(): Promise<Uint8Array> {
  const samples: RawSample[] = Array.from({ length: 60 }, (_, i) => ({
    data: frameBytes(i, i % 30 === 0),
    key: i % 30 === 0,
    pts: i / 30,
    duration: 1 / 30,
  }));
  return writeVideoFile({
    video: { spec: { codec: 'avc', width: 320, height: 240 }, config: AVC_CONFIG, samples },
  });
}

const CAPS: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: false,
  encodeVideo: { avc: { codec: 'avc1.42001f', hardware: false } },
  encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
};

type Behaviour = {
  /** Milliseconds before each output: a slow machine. */
  delay: number;
  /** Hand frames over in decode order with B-frames (I P B B). */
  bFrames: boolean;
  /** Never output anything, and never settle a flush. */
  stall: boolean;
  /** Report an error instead of the nth output. */
  failAt: number;
};

const codecs = {
  encoder: {} as Partial<Behaviour>,
  decoder: {} as Partial<Behaviour>,
  open: new Set<{ state: string }>(),
  frames: 0,
};

class FakeFrame {
  timestamp: number;
  duration: number | null;
  displayWidth: number;
  displayHeight: number;
  constructor(
    from: unknown,
    init: { timestamp: number; duration?: number; codedWidth?: number; codedHeight?: number },
  ) {
    const base = from instanceof FakeFrame ? from : null;
    this.timestamp = init.timestamp;
    this.duration = init.duration ?? null;
    this.displayWidth = base?.displayWidth ?? init.codedWidth ?? 320;
    this.displayHeight = base?.displayHeight ?? init.codedHeight ?? 240;
    codecs.frames += 1;
  }
  close() {
    codecs.frames -= 1;
  }
}

class FakeChunk {
  type: 'key' | 'delta';
  timestamp: number;
  duration: number | null;
  data: Uint8Array;
  constructor(init: {
    type: 'key' | 'delta';
    timestamp: number;
    duration?: number;
    data: Uint8Array;
  }) {
    this.type = init.type;
    this.timestamp = init.timestamp;
    this.duration = init.duration ?? null;
    this.data = init.data;
  }
  get byteLength() {
    return this.data.length;
  }
  copyTo(target: Uint8Array) {
    target.set(this.data);
  }
}

/** Outputs in order, each after `delay` ms, through a chain so a slow one holds back the rest. */
class FakeCodec<Out> extends EventTarget {
  state = 'unconfigured';
  queue = 0;
  private chain: Promise<void> = Promise.resolve();
  private outputs = 0;
  constructor(
    private readonly behaviour: () => Partial<Behaviour>,
    private readonly onOutput: (out: Out) => void,
    private readonly onError: (error: Error) => void,
  ) {
    super();
    codecs.open.add(this);
  }
  configure() {
    this.state = 'configured';
  }
  protected submit(make: () => Out) {
    if (this.state !== 'configured') throw new DOMException('Not configured', 'InvalidStateError');
    const b = this.behaviour();
    this.queue += 1;
    if (b.stall) return;
    this.chain = this.chain.then(async () => {
      if (b.delay) await new Promise((resolve) => setTimeout(resolve, b.delay));
      this.queue -= 1;
      this.dispatchEvent(new Event('dequeue'));
      if (this.state !== 'configured') return;
      this.outputs += 1;
      if (b.failAt === this.outputs) {
        // A codec that reports an error is closed by the browser.
        this.close();
        this.onError(new Error('Encoding failed'));
        return;
      }
      this.onOutput(make());
    });
  }
  async flush() {
    if (this.behaviour().stall) return new Promise<void>(() => undefined);
    await this.chain;
  }
  close() {
    this.state = 'closed';
    codecs.open.delete(this);
  }
}

class FakeDecoder extends FakeCodec<FakeFrame> {
  constructor(init: { output: (f: FakeFrame) => void; error: (e: Error) => void }) {
    super(() => codecs.decoder, init.output, init.error);
  }
  get decodeQueueSize() {
    return this.queue;
  }
  decode(chunk: FakeChunk) {
    this.submit(
      () => new FakeFrame(null, { timestamp: chunk.timestamp, duration: chunk.duration ?? 0 }),
    );
  }
}

class FakeEncoder extends FakeCodec<[FakeChunk, unknown]> {
  private held: { timestamp: number; duration: number | null; key: boolean }[] = [];
  private sent = 0;
  constructor(init: { output: (c: FakeChunk, meta: unknown) => void; error: (e: Error) => void }) {
    super(
      () => codecs.encoder,
      ([chunk, meta]) => init.output(chunk, meta),
      init.error,
    );
  }
  get encodeQueueSize() {
    return this.queue;
  }
  encode(frame: FakeFrame, options: { keyFrame?: boolean } = {}) {
    const entry = { timestamp: frame.timestamp, duration: frame.duration, key: !!options.keyFrame };
    if (!codecs.encoder.bFrames) return this.emit(entry);
    // Hold P B B: a P frame is coded before the two B frames shown before it.
    if (entry.key) {
      this.release();
      this.emit(entry);
    } else {
      this.held.push(entry);
      if (this.held.length === 3) this.release();
    }
  }
  override async flush() {
    this.release();
    return super.flush();
  }
  private release() {
    const held = this.held;
    this.held = [];
    const last = held.pop();
    if (last) this.emit(last);
    for (const entry of held) this.emit(entry);
  }
  private emit(entry: { timestamp: number; duration: number | null; key: boolean }) {
    const index = this.sent;
    this.sent += 1;
    this.submit(() => [
      new FakeChunk({
        type: entry.key ? 'key' : 'delta',
        timestamp: entry.timestamp,
        duration: entry.duration ?? undefined,
        data: frameBytes(index, entry.key),
      }),
      index === 0 ? { decoderConfig: AVC_CONFIG } : {},
    ]);
  }
}

beforeEach(() => {
  codecs.encoder = {};
  codecs.decoder = {};
  codecs.open.clear();
  codecs.frames = 0;
  vi.stubGlobal('VideoFrame', FakeFrame);
  vi.stubGlobal('EncodedVideoChunk', FakeChunk);
  vi.stubGlobal('VideoDecoder', FakeDecoder);
  vi.stubGlobal('VideoEncoder', FakeEncoder);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function exactCut() {
  const bytes = await source();
  const demuxed = await demux(bytesSource(bytes));
  const plan = planJob(demuxed.facts, makeRequest({ start: 0.5, end: 1.5, cut: 'exact' }), CAPS);
  expect(plan.video.mode).toBe('encode');
  return { bytes, demuxed, plan };
}

async function cut() {
  const { bytes, demuxed, plan } = await exactCut();
  const parts = await runPlan(bytesSource(bytes), demuxed.facts, demuxed, plan);
  const output = await demux(bytesSource(join(parts)));
  const table = output.video?.table;
  if (!table) throw new Error('no video');
  const times = Array.from({ length: table.count }, (_, i) => presentationTime(table, i));
  return { output, table, times };
}

describe('re-encoding with the browser’s codecs', () => {
  it('writes every frame of an exact cut, each at its own time', async () => {
    const { table, times, output } = await cut();
    expect(table.count).toBe(30); // frames 15 to 44
    expect(times.map((t) => Math.round(t * 30))).toEqual(Array.from({ length: 30 }, (_, i) => i));
    expect(table.sync[0]).toBe(1);
    expect(output.facts.duration).toBeCloseTo(1, 3);
    expect(codecs.open.size).toBe(0);
    expect(codecs.frames).toBe(0);
  });

  it('loses no frame from a slow encoder and decoder on a busy machine', async () => {
    codecs.encoder = { delay: 4 };
    codecs.decoder = { delay: 3 };
    const { table } = await cut();
    expect(table.count).toBe(30);
  });

  it('keeps every B-frame, shown in order from zero, from a slow encoder', async () => {
    codecs.encoder = { delay: 2, bFrames: true };
    const { table, times, output } = await cut();
    expect(table.count).toBe(30);
    expect([...times].sort((a, b) => a - b).map((t) => Math.round(t * 30))).toEqual(
      Array.from({ length: 30 }, (_, i) => i),
    );
    // Decode order is not presentation order, and the first picture is still shown at zero.
    expect(times.map((t) => Math.round(t * 30)).slice(0, 4)).toEqual([0, 3, 1, 2]);
    expect(output.facts.duration).toBeCloseTo(1, 3);
  });

  it('ends in words when the encoder reports an error, with everything released', async () => {
    codecs.encoder = { failAt: 5 };
    await expect(cut()).rejects.toThrow(s.encodeFailed);
    expect(codecs.open.size).toBe(0);
  });

  it('ends in words when the file cannot take a frame, instead of dropping it', async () => {
    const { bytes, demuxed, plan } = await exactCut();
    const sink = await createSink('mp4', { codec: 'avc', width: 320, height: 240 }, null);
    let calls = 0;
    const refusing = {
      ...sink,
      addVideo: (...args: Parameters<typeof sink.addVideo>) => {
        calls += 1;
        if (calls === 3) throw new Error('Timestamps must be monotonically increasing');
        sink.addVideo(...args);
      },
    };
    const input = { kind: 'samples' as const, source: bytesSource(bytes), facts: demuxed.facts };
    const track = demuxed.video;
    if (!track) throw new Error('no video');
    await expect(encodeVideo({ ...input, track }, plan, refusing, () => undefined)).rejects.toThrow(
      s.encodeFailed,
    );
    expect(codecs.open.size).toBe(0);
  });

  for (const stalled of ['encoder', 'decoder'] as const) {
    it(`stops a ${stalled} that never answers, in words, and releases everything`, async () => {
      codecs[stalled] = { stall: true };
      const { bytes, demuxed, plan } = await exactCut();
      const track = demuxed.video;
      if (!track) throw new Error('no video');
      const started = Date.now();
      const error = await encodeVideo(
        { kind: 'samples', source: bytesSource(bytes), facts: demuxed.facts, track },
        plan,
        await createSink('mp4', { codec: 'avc', width: 320, height: 240 }, null),
        () => undefined,
        { stallSeconds: 0.5 },
      ).catch((e: unknown) => e);
      expect(isToolError(error) && error.message).toBe(s.codecsStalled);
      expect(isToolError(error) && error.detail).toBe(s.codecsStalledDetail(0.5));
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(codecs.open.size).toBe(0);
      expect(codecs.frames).toBe(0);
    });
  }

  it('stops a page source that never hands over its next frame', async () => {
    const { plan } = await exactCut();
    const error = await encodeVideo(
      {
        kind: 'page',
        nextFrame: () => new Promise(() => undefined),
        width: 320,
        height: 240,
      },
      plan,
      await createSink('mp4', { codec: 'avc', width: 320, height: 240 }, null),
      () => undefined,
      { stallSeconds: 0.5 },
    ).catch((e: unknown) => e);
    expect(isToolError(error) && error.message).toBe(s.codecsStalled);
    expect(codecs.open.size).toBe(0);
  });

  it('stops a stalled audio encoder too', async () => {
    let closed = 0;
    class StalledAudioEncoder {
      state = 'unconfigured';
      encodeQueueSize = 0;
      configure() {
        this.state = 'configured';
      }
      encode() {
        this.encodeQueueSize += 1;
      }
      flush() {
        return new Promise<void>(() => undefined);
      }
      close() {
        this.state = 'closed';
        closed += 1;
      }
    }
    class Pcm {
      close() {}
    }
    vi.stubGlobal('AudioEncoder', StalledAudioEncoder);
    vi.stubGlobal('AudioData', Pcm);
    const { plan } = await exactCut();
    const withSound = {
      ...plan,
      audio: {
        mode: 'encode' as const,
        codec: 'aac' as const,
        codecString: 'mp4a.40.2',
        sampleRate: 48000,
        channels: 1,
        bitrate: 64_000,
        tempo: 1,
        from: 'pcm' as const,
      },
    };
    const error = await encodeAudio(
      { kind: 'page', pcm: { sampleRate: 48000, channels: [new Float32Array(48000)] } },
      withSound as never,
      await createSink('mp4', null, { codec: 'aac', sampleRate: 48000, channels: 1 }),
      { stallSeconds: 0.5 },
    ).catch((e: unknown) => e);
    expect(isToolError(error) && error.message).toBe(s.codecsStalled);
    expect(closed).toBe(1);
  });
});

/* ------------------------------------------------------------------ the test encode */

describe('proving an encoder before relying on it', () => {
  const config: VideoEncoderConfig = {
    codec: 'avc1.42001f',
    width: 1280,
    height: 720,
    hardwareAcceleration: 'prefer-hardware',
  };
  let made = 0;
  beforeEach(() => {
    resetVideoProofs();
    made = 0;
    class Counted extends FakeEncoder {
      constructor(init: ConstructorParameters<typeof FakeEncoder>[0]) {
        super(init);
        made += 1;
      }
    }
    vi.stubGlobal('VideoEncoder', Counted);
  });

  it('passes an encoder whose frames all decode back, and asks only once a visit', async () => {
    await expect(proveVideoEncoder(config)).resolves.toBe(true);
    await expect(proveVideoEncoder(config)).resolves.toBe(true);
    expect(made).toBe(1);
    expect(codecs.open.size).toBe(0);
    expect(codecs.frames).toBe(0);
  });

  it('raises low H.264 and VP9 codec levels so the 320 × 240 proof frames fit the level', async () => {
    const seen: string[] = [];
    class Recording extends FakeEncoder {
      override configure(next?: VideoEncoderConfig): void {
        if (next) seen.push(next.codec);
        super.configure();
      }
    }
    vi.stubGlobal('VideoEncoder', Recording);
    await expect(
      proveVideoEncoder({ codec: 'avc1.64000a', width: 128, height: 96, framerate: 30 }),
    ).resolves.toBe(true);
    await expect(
      proveVideoEncoder({ codec: 'vp09.00.10.08', width: 128, height: 96, framerate: 30 }),
    ).resolves.toBe(true);
    await expect(
      proveVideoEncoder({ codec: 'avc1.64001f', width: 1280, height: 720, framerate: 30 }),
    ).resolves.toBe(true);
    expect(seen).toEqual(['avc1.64000d', 'vp09.00.20.08', 'avc1.64001f']);
  });

  it('keeps an answer already known when no time is left to ask again', async () => {
    await expect(proveVideoEncoder(config)).resolves.toBe(true);
    // Earlier proofs of the same check used up its time: what is known still holds.
    await expect(proveVideoEncoder(config, 0)).resolves.toBe(true);
    await expect(proveVideoEncoder(config, -3)).resolves.toBe(true);
    expect(made).toBe(1);
  });

  it('fails an encoder that reports an error on its first frames (WebKit on Linux)', async () => {
    codecs.encoder = { failAt: 1 };
    await expect(proveVideoEncoder(config)).resolves.toBe(false);
    expect(codecs.open.size).toBe(0);
  });

  it('fails a decoder that loses frames', async () => {
    codecs.decoder = { failAt: 4 };
    await expect(proveVideoEncoder(config)).resolves.toBe(false);
  });

  it('fails an encoder that never answers, after the stated time, and remembers it', async () => {
    vi.useFakeTimers();
    codecs.encoder = { stall: true };
    const answer = proveVideoEncoder(config);
    await vi.advanceTimersByTimeAsync(PROOF_SECONDS * 1000);
    await expect(answer).resolves.toBe(false);
    expect(codecs.open.size).toBe(0);
    await expect(proveVideoEncoder(config)).resolves.toBe(false);
    expect(made).toBe(1);
  });

  it('asks again after a check cut short by the time left, not by the encoder', async () => {
    vi.useFakeTimers();
    codecs.encoder = { stall: true };
    const answer = proveVideoEncoder(config, 1);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(answer).resolves.toBe(false);
    codecs.encoder = {};
    vi.useRealTimers();
    await expect(proveVideoEncoder(config)).resolves.toBe(true);
    expect(made).toBe(2);
  });

  it('turns an encoder that fails its test into a plain refusal before any work', async () => {
    codecs.encoder = { failAt: 1 };
    vi.stubGlobal(
      'VideoEncoder',
      Object.assign(FakeEncoder, {
        isConfigSupported: () => Promise.resolve({ supported: true }),
      }),
    );
    vi.stubGlobal(
      'VideoDecoder',
      Object.assign(FakeDecoder, {
        isConfigSupported: () => Promise.resolve({ supported: true }),
      }),
    );
    const { demuxed } = await exactCut();
    const request = makeRequest({ start: 0.5, end: 1.5, cut: 'exact' });
    const caps = await probeCapabilities(demuxed.facts, request);
    expect(caps.encodeVideo).toEqual({});
    expect(caps.encoderFailedTest).toBe(true);
    expect(caps.decodeVideo).toBe(true);
    let refusal: unknown;
    try {
      planJob(demuxed.facts, request, caps);
    } catch (error) {
      refusal = error;
    }
    expect(isToolError(refusal) && refusal.message).toBe(s.cannotReencode);
    expect(isToolError(refusal) && refusal.detail).toBe(s.encoderFailedTestDetail);
    codecs.encoder = {};
    resetVideoProofs();
    const working = await probeCapabilities(demuxed.facts, request);
    expect(working.encodeVideo.avc?.codec).toMatch(/^avc1\./);
    expect(working.encoderFailedTest).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ dequeue backpressure & cleanup */

describe('event-driven dequeue backpressure and cleanup', () => {
  it('returns immediately when queueSize is below maxQueue without attaching listeners', async () => {
    const addSpy = vi.fn();
    const codec = {
      state: 'configured',
      encodeQueueSize: MAX_QUEUE - 1,
      addEventListener: addSpy,
      removeEventListener: vi.fn(),
    };
    await waitForQueue(codec, MAX_QUEUE, () => null);
    expect(addSpy).not.toHaveBeenCalled();
  });

  it('wakes immediately on a once dequeue event instead of polling timers', async () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    const addSpy = vi.spyOn(target, 'addEventListener');
    const removeSpy = vi.spyOn(target, 'removeEventListener');
    const codec = Object.assign(target, { state: 'configured', encodeQueueSize: MAX_QUEUE });

    let done = false;
    // Huge fallback timeout proves wake-up comes purely from 'dequeue', not a polling timer.
    const pending = waitForQueue(codec, MAX_QUEUE, () => null, undefined, 10_000).then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    expect(addSpy).toHaveBeenCalledWith('dequeue', expect.any(Function), { once: true });

    codec.encodeQueueSize = MAX_QUEUE - 1;
    codec.dispatchEvent(new Event('dequeue'));
    await pending;
    expect(done).toBe(true);
    expect(removeSpy).toHaveBeenCalledWith('dequeue', expect.any(Function));
  });

  it('falls back cleanly when a browser misses a dequeue event', async () => {
    vi.useFakeTimers();
    const codec = { state: 'configured', decodeQueueSize: MAX_QUEUE };
    let done = false;
    const pending = waitForQueue(codec, MAX_QUEUE, () => null, undefined, 25).then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    codec.decodeQueueSize = 0;
    await vi.advanceTimersByTimeAsync(25);
    await pending;
    expect(done).toBe(true);
  });

  it('rejects immediately if already failed or aborted, or when aborted while waiting', async () => {
    const boom = new Error('encoder failed');
    const codec = Object.assign(new EventTarget(), {
      state: 'configured',
      encodeQueueSize: MAX_QUEUE,
    });
    await expect(waitForQueue(codec, MAX_QUEUE, () => boom)).rejects.toBe(boom);

    const already = new AbortController();
    already.abort(new DOMException('cancelled', 'AbortError'));
    await expect(waitForQueue(codec, MAX_QUEUE, () => null, already.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });

    vi.useFakeTimers();
    const controller = new AbortController();
    const waiting = waitForQueue(codec, MAX_QUEUE, () => null, controller.signal, 10_000);
    controller.abort(new DOMException('stopped', 'AbortError'));
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('wakes immediately on written notification when an encoder resolves flush before its last output', async () => {
    vi.useFakeTimers();
    let releaseLastOutput: (() => void) | null = null;
    class LateOutputEncoder extends EventTarget {
      state = 'unconfigured';
      encodeQueueSize = 0;
      private pending: Array<{ timestamp: number; duration: number; key: boolean }> = [];
      constructor(
        private readonly init: {
          output: (c: FakeChunk, meta: unknown) => void;
          error: (e: Error) => void;
        },
      ) {
        super();
      }
      configure() {
        this.state = 'configured';
      }
      encode(frame: FakeFrame, opts: { keyFrame?: boolean } = {}) {
        this.pending.push({
          timestamp: frame.timestamp,
          duration: frame.duration ?? 33_333,
          key: !!opts.keyFrame,
        });
      }
      async flush() {
        const last = this.pending.pop();
        this.pending.forEach((entry, index) => {
          this.init.output(
            new FakeChunk({
              type: entry.key ? 'key' : 'delta',
              timestamp: entry.timestamp,
              duration: entry.duration,
              data: frameBytes(index, entry.key),
            }),
            index === 0 ? { decoderConfig: AVC_CONFIG } : {},
          );
        });
        // Flush resolves BEFORE the final frame's output callback runs.
        releaseLastOutput = () => {
          if (!last) return;
          this.init.output(
            new FakeChunk({
              type: last.key ? 'key' : 'delta',
              timestamp: last.timestamp,
              duration: last.duration,
              data: frameBytes(this.pending.length, last.key),
            }),
            this.pending.length === 0 ? { decoderConfig: AVC_CONFIG } : {},
          );
        };
      }
      close() {
        this.state = 'closed';
      }
    }
    vi.stubGlobal('VideoEncoder', LateOutputEncoder);
    const { bytes, demuxed, plan } = await exactCut();
    const track = demuxed.video;
    if (!track) throw new Error('no video');
    const sink = await createSink('mp4', { codec: 'avc', width: 320, height: 240 }, null);
    let finished = false;
    const job = encodeVideo(
      { kind: 'samples', source: bytesSource(bytes), facts: demuxed.facts, track },
      plan,
      sink,
      () => undefined,
    ).then((shift) => {
      finished = true;
      return shift;
    });

    // Wait until flush has settled and encodeVideo is waiting for the last output.
    await vi.waitFor(() => expect(releaseLastOutput).not.toBeNull());
    expect(finished).toBe(false);
    // Delivering the last output wakes waitForWritten immediately with zero timer advancement.
    releaseLastOutput!();
    await job;
    expect(finished).toBe(true);
    const out = await demux(bytesSource(join(sink.finish())));
    expect(out.video?.table.count).toBe(30);
  });

  it('releases FramePainter OffscreenCanvas dimensions in finally on success and failure', async () => {
    const canvases: Array<{ width: number; height: number }> = [];
    class FakeOffscreenCanvas {
      constructor(
        public width: number,
        public height: number,
      ) {
        canvases.push(this);
      }
      getContext() {
        return {
          fillStyle: '',
          setTransform: () => undefined,
          fillRect: () => undefined,
          drawImage: () => undefined,
        };
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);

    // Direct FramePainter.dispose() check.
    const direct = new FramePainter(
      {
        sx: 0,
        sy: 0,
        sw: 320,
        sh: 240,
        dw: 160,
        dh: 120,
        matrix: [1, 0, 0, 1, 0, 0],
        width: 160,
        height: 120,
      },
      320,
      240,
    );
    expect(canvases[0]).toMatchObject({ width: 160, height: 120 });
    direct.dispose();
    expect(canvases[0]).toMatchObject({ width: 0, height: 0 });

    // Resized encodeVideo creates a FramePainter and must release its OffscreenCanvas in finally.
    const { bytes, demuxed } = await exactCut();
    const resized = planJob(
      demuxed.facts,
      makeRequest({ start: 0.5, end: 1.5, cut: 'exact', size: { width: 160, height: 120 } }),
      CAPS,
    );
    expect(resized.video.mode).toBe('encode');
    const track = demuxed.video;
    if (!track) throw new Error('no video');
    await encodeVideo(
      { kind: 'samples', source: bytesSource(bytes), facts: demuxed.facts, track },
      resized,
      await createSink('mp4', { codec: 'avc', width: 160, height: 120 }, null),
      () => undefined,
    );
    expect(canvases.length).toBeGreaterThanOrEqual(2);
    for (const c of canvases) {
      expect(c.width).toBe(0);
      expect(c.height).toBe(0);
    }

    // Even when encoding fails mid-way, the OffscreenCanvas is still released.
    const beforeFail = canvases.length;
    codecs.encoder = { failAt: 2 };
    await expect(
      encodeVideo(
        { kind: 'samples', source: bytesSource(bytes), facts: demuxed.facts, track },
        resized,
        await createSink('mp4', { codec: 'avc', width: 160, height: 120 }, null),
        () => undefined,
      ),
    ).rejects.toThrow(s.encodeFailed);
    expect(canvases.length).toBe(beforeFail + 1);
    for (const c of canvases) {
      expect(c.width).toBe(0);
      expect(c.height).toBe(0);
    }
  });

  it('closes already-created VideoEncoder if AudioEncoder.configure throws in openConcatSession', async () => {
    const { openConcatSession } = await import('./concat-encode');
    const closed: string[] = [];
    vi.stubGlobal(
      'VideoEncoder',
      class TrackingVideoEncoder extends EventTarget {
        state = 'unconfigured';
        encodeQueueSize = 0;
        configure() {
          this.state = 'configured';
        }
        close() {
          this.state = 'closed';
          closed.push('video');
        }
      },
    );
    vi.stubGlobal(
      'AudioEncoder',
      class FailingAudioEncoder extends EventTarget {
        state = 'unconfigured';
        encodeQueueSize = 0;
        configure() {
          throw new DOMException('bad audio config', 'NotSupportedError');
        }
        close() {
          this.state = 'closed';
          closed.push('audio');
        }
      },
    );
    const sink = await createSink(
      'mp4',
      { codec: 'avc', width: 320, height: 240 },
      { codec: 'aac', sampleRate: 48_000, channels: 2 },
    );
    const plan = {
      container: 'mp4',
      outputDuration: 1,
      clips: [],
      video: {
        mode: 'encode',
        codec: 'avc',
        encoderCodec: 'avc1.42c01e',
        width: 320,
        height: 240,
        bitrate: 500_000,
        fps: 30,
        keyEvery: 30,
      },
      audio: {
        mode: 'encode',
        codec: 'aac',
        encoderCodec: 'mp4a.40.2',
        sampleRate: 48_000,
        channels: 2,
        bitrate: 128_000,
      },
    } as unknown as Parameters<typeof openConcatSession>[0];
    expect(() => openConcatSession(plan, sink, () => undefined)).toThrow('bad audio config');
    expect(closed).toContain('video');
    expect(closed).toContain('audio');
  });

  it('closes VideoDecoder if decoder.configure throws in backwardPass', async () => {
    const { backwardPass } = await import('./reverse');
    let closed = 0;
    vi.stubGlobal(
      'VideoDecoder',
      class FailingConfigureDecoder extends EventTarget {
        state = 'unconfigured';
        decodeQueueSize = 0;
        configure() {
          throw new DOMException('unsupported profile', 'NotSupportedError');
        }
        close() {
          this.state = 'closed';
          closed += 1;
        }
      },
    );
    const { bytes, demuxed } = await exactCut();
    const track = demuxed.video!;
    const run = backwardPass(
      bytesSource(bytes),
      track,
      demuxed.facts,
      { count: 1, pass: 1, unit: 2, total: 2, backward: { from: 0, to: 1 }, range: null },
      () => undefined,
    );
    await expect(
      run({
        paint: (frame) => frame,
        put: async (frame) => {
          frame.close();
        },
        failed: () => null,
      }),
    ).rejects.toThrow(s.decodeFailed);
    expect(closed).toBe(1);
  });
});
