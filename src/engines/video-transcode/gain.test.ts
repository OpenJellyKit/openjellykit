import { bytesSource } from '@/engines/media-container';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  decideGain,
  demux,
  GAIN_CEILING_DB,
  LevelChange,
  makeRequest,
  MAX_GAIN_DB,
  MIN_GAIN_DB,
  passShape,
  planJob,
  rotationMatrix,
  runPlan,
  writeVideoFile,
  type Capabilities,
  type JobReport,
  type Sink,
  type SourceFacts,
} from './index';
import { s } from './strings';
import { encodeAudio } from './transcode';

/*
 * Changing the sound's level, and the sound of repeats and boomerangs. The arithmetic is pure;
 * the audio path runs here in Node against stand-ins for WebCodecs' audio classes that decode
 * each test packet to a known waveform and keep what the encoder is fed, so the samples can be
 * checked one by one. The picture is copied, and is checked byte for byte.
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
const FIREFOX: Capabilities = {
  ...CHROMIUM,
  encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
};
const SAFARI: Capabilities = { ...CHROMIUM, decodeAudio: false, encodeAudio: {} };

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

function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
}

describe('deciding the gain', () => {
  it('applies a boost that fits, and holds back one that would clip', () => {
    // Loudest sample at half scale (-6.02 dBFS): 5.02 dB of room below the -1 dBFS ceiling.
    expect(decideGain(3, 0.5, true)).toEqual({ appliedDb: 3, limited: false });
    expect(decideGain(10, 0.5, true)).toEqual({ appliedDb: 5.02, limited: true });
    expect(decideGain(10, 0.5, false)).toEqual({ appliedDb: 10, limited: false });
    // Already at the ceiling: no boost at all, never a cut.
    expect(decideGain(6, 1, true)).toEqual({ appliedDb: 0, limited: true });
    // A cut is never held back; silence takes any change.
    expect(decideGain(-12, 1, true)).toEqual({ appliedDb: -12, limited: false });
    expect(decideGain(20, 0, true)).toEqual({ appliedDb: 20, limited: false });
    expect(GAIN_CEILING_DB).toBe(-1);
  });

  it('applies in place, clipping and counting what passes full scale', () => {
    const level = new LevelChange(20 * Math.log10(4), false);
    const planes = [Float32Array.from([0.1, -0.2, 0.3, -0.25]), Float32Array.from([0.5, 0, 0, 0])];
    level.measure(planes);
    level.apply(planes);
    expect([...planes[0]!].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.4, -0.8, 1, -1]);
    expect([...planes[1]!]).toEqual([1, 0, 0, 0]);
    // 0.3 and 0.5 pass full scale; -0.25 lands on it.
    expect(level.report()).toMatchObject({ clippedSamples: 2, limited: false });
    expect(level.report().peakDb).toBeCloseTo(20 * Math.log10(0.5), 9);
    // The guard holds the same boost to the ceiling: nothing clips.
    const guarded = new LevelChange(12, true);
    const loud = [Float32Array.from([0.5, -0.5])];
    guarded.measure(loud);
    guarded.apply(loud);
    expect(Math.max(...loud[0]!.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1 / 20));
    expect(guarded.report()).toMatchObject({ clippedSamples: 0, limited: true, requestedDb: 12 });
  });
});

describe('planning a change of volume', () => {
  it('copies the picture and re-encodes only the sound', () => {
    const plan = planJob(facts(), makeRequest({ audioGain: 6 }), CHROMIUM);
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio).toMatchObject({
      mode: 'encode',
      codec: 'aac',
      gain: { db: 6, guard: true },
    });
    expect(plan.lossless).toBe(false);
    expect(plan.notes).toEqual(expect.arrayContaining(['copy', 'audio-reencoded', 'audio-gain']));
    const unguarded = planJob(facts(), makeRequest({ audioGain: 6, gainGuard: false }), CHROMIUM);
    expect(unguarded.audio).toMatchObject({ gain: { db: 6, guard: false } });
  });

  it('without an AAC encoder, keeps the MP4 and writes the sound as Opus', () => {
    const plan = planJob(facts(), makeRequest({ audioGain: -6 }), FIREFOX);
    expect(plan.container).toBe('mp4');
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio).toMatchObject({ mode: 'encode', codec: 'opus', from: 'samples' });
    expect(plan.notes).toEqual(expect.arrayContaining(['audio-opus-in-mp4', 'audio-gain']));
    expect(plan.notes).not.toContain('audio-not-encodable');
  });

  it('says so in words where there is no audio encoder, or no sound', () => {
    const none = thrown(() => planJob(facts(), makeRequest({ audioGain: 6 }), SAFARI));
    expect(none.message).toBe(s.cannotEncodeSound);
    const silent = facts({ audio: null });
    expect(thrown(() => planJob(silent, makeRequest({ audioGain: 6 }), CHROMIUM)).message).toBe(
      s.noSoundForGain,
    );
    expect(
      thrown(() => planJob(facts(), makeRequest({ audioGain: 6, audio: 'drop' }), CHROMIUM))
        .message,
    ).toBe(s.noSoundForGain);
    for (const audioGain of [MAX_GAIN_DB + 0.5, MIN_GAIN_DB - 1, Number.NaN, Infinity]) {
      expect(thrown(() => planJob(facts(), makeRequest({ audioGain }), CHROMIUM)).message).toBe(
        s.badGain(MIN_GAIN_DB, MAX_GAIN_DB),
      );
    }
    // A change of zero is no change: copied as before.
    expect(planJob(facts(), makeRequest({ audioGain: 0 }), SAFARI).lossless).toBe(true);
  });

  it('a file read by playing it is re-encoded, its sound changed too', () => {
    const webm = facts({
      container: 'webm',
      demuxed: false,
      notDemuxed: 'not-mp4',
      audio: { codec: 'opus', family: 'opus', sampleRate: 48000, channels: 2, bitRate: 96_000 },
    });
    const plan = planJob(webm, makeRequest({ audioGain: 4 }), CHROMIUM);
    expect(plan.video.mode).toBe('encode');
    expect(plan.audio).toMatchObject({ mode: 'encode', from: 'pcm', gain: { db: 4 } });
  });
});

/* ------------------------------------------------- the audio path, with stand-in codecs */

const PRIMING = 2112;
const RATE = 48000;
/** The test waveform: sample n of the stream (priming included), left and right. */
const wave = (n: number, channel: number) =>
  0.5 * Math.sin((n * 2 * Math.PI) / 480) * (channel === 0 ? 1 : 0.5);

let fed: number[][] = [];
let decoders = 0;

class FakeEncodedAudioChunk {
  type: string;
  timestamp: number;
  duration: number;
  data: Uint8Array;
  constructor(init: { type: string; timestamp: number; duration: number; data: Uint8Array }) {
    this.type = init.type;
    this.timestamp = init.timestamp;
    this.duration = init.duration;
    this.data = init.data;
  }
}

class FakeAudioData {
  sampleRate: number;
  numberOfFrames: number;
  numberOfChannels: number;
  timestamp: number;
  private planes: Float32Array[];
  constructor(init: {
    sampleRate: number;
    numberOfFrames: number;
    numberOfChannels: number;
    timestamp: number;
    data: Float32Array;
  }) {
    this.sampleRate = init.sampleRate;
    this.numberOfFrames = init.numberOfFrames;
    this.numberOfChannels = init.numberOfChannels;
    this.timestamp = init.timestamp;
    this.planes = Array.from({ length: init.numberOfChannels }, (_, c) =>
      init.data.slice(c * init.numberOfFrames, (c + 1) * init.numberOfFrames),
    );
  }
  copyTo(dest: Float32Array, options: { planeIndex: number }) {
    dest.set(this.planes[options.planeIndex] ?? new Float32Array(0));
  }
  close() {}
}

class FakeAudioDecoder {
  state = 'unconfigured';
  decodeQueueSize = 0;
  constructor(private init: { output: (data: FakeAudioData) => void }) {
    decoders += 1;
  }
  configure() {
    this.state = 'configured';
  }
  decode(chunk: FakeEncodedAudioChunk) {
    const packet = (chunk.data[1] ?? 0) | ((chunk.data[2] ?? 0) << 8);
    const data = new Float32Array(2048);
    for (let j = 0; j < 1024; j += 1) {
      data[j] = wave(packet * 1024 + j, 0);
      data[1024 + j] = wave(packet * 1024 + j, 1);
    }
    this.init.output(
      new FakeAudioData({
        sampleRate: RATE,
        numberOfFrames: 1024,
        numberOfChannels: 2,
        timestamp: chunk.timestamp,
        data,
      }),
    );
  }
  async flush() {}
  close() {
    this.state = 'closed';
  }
}

class FakeAudioEncoder {
  state = 'unconfigured';
  encodeQueueSize = 0;
  private first = true;
  constructor(
    private init: {
      output: (chunk: object, meta?: object) => void;
    },
  ) {}
  configure() {
    this.state = 'configured';
  }
  encode(audio: FakeAudioData) {
    for (let c = 0; c < audio.numberOfChannels; c += 1) {
      const plane = new Float32Array(audio.numberOfFrames);
      audio.copyTo(plane, { planeIndex: c });
      (fed[c] ??= []).push(...plane);
    }
    const meta = this.first
      ? {
          decoderConfig: {
            codec: 'mp4a.40.2',
            sampleRate: RATE,
            numberOfChannels: 2,
            description: new Uint8Array([0x11, 0x90]),
          },
        }
      : undefined;
    this.first = false;
    this.init.output(
      {
        byteLength: 4,
        timestamp: audio.timestamp,
        duration: (audio.numberOfFrames / RATE) * 1e6,
        copyTo: (dest: Uint8Array) => dest.set([1, 2, 3, 4]),
      },
      meta,
    );
  }
  async flush() {}
  close() {
    this.state = 'closed';
  }
}

const globals = globalThis as Record<string, unknown>;
beforeEach(() => {
  fed = [];
  decoders = 0;
  Object.assign(globals, {
    AudioDecoder: FakeAudioDecoder,
    AudioEncoder: FakeAudioEncoder,
    AudioData: FakeAudioData,
    EncodedAudioChunk: FakeEncodedAudioChunk,
  });
});
afterEach(() => {
  for (const name of ['AudioDecoder', 'AudioEncoder', 'AudioData', 'EncodedAudioChunk']) {
    Reflect.deleteProperty(globals, name);
  }
});

/** Two seconds at 30 fps of fake H.264 with fake AAC packets, priming hidden by an edit. */
async function clip(frames = 60): Promise<Uint8Array> {
  const seconds = frames / 30;
  const packets = Math.ceil((seconds * RATE + PRIMING) / 1024);
  return writeVideoFile({
    video: {
      spec: { codec: 'avc', width: 320, height: 240 },
      config: {
        codec: 'avc1.42c01e',
        description: new Uint8Array([
          1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 2, 0x68, 0xce,
        ]),
        codedWidth: 320,
        codedHeight: 240,
      },
      samples: Array.from({ length: frames }, (_, i) => ({
        data: new Uint8Array([0, 0, 0, 4, i % 30 === 0 ? 0x65 : 0x41, i & 0xff, i >> 8, 0x80]),
        key: i % 30 === 0,
        pts: i / 30,
        duration: 1 / 30,
      })),
    },
    audio: {
      spec: { codec: 'aac', sampleRate: RATE, channels: 2 },
      config: { codec: 'mp4a.40.2', description: new Uint8Array([0x11, 0x90]) },
      samples: Array.from({ length: packets }, (_, i) => ({
        data: new Uint8Array([0x21, i & 0xff, (i >> 8) & 0xff]),
        key: true,
        pts: (i * 1024) / RATE,
        duration: 1024 / RATE,
      })),
    },
    edits: { audio: { empty: 0, mediaTime: PRIMING / RATE, duration: seconds } },
  });
}

async function runWith(bytes: Uint8Array, changes: Parameters<typeof makeRequest>[0]) {
  const source = bytesSource(bytes);
  const input = await demux(source);
  const plan = planJob(input.facts, makeRequest(changes), CHROMIUM);
  const reports: JobReport[] = [];
  const parts = await runPlan(source, input.facts, input, plan, {
    onReport: (r) => reports.push(r),
  });
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return { input, plan, reports, bytes: out, output: await demux(bytesSource(out)) };
}

/** Sample `m` of the clip as shown (priming skipped), on channel `c`. */
const shown = (m: number, c: number) => wave(m + PRIMING, c);

describe('changing the volume of a video (Node, stand-in audio codecs)', () => {
  it('copies every picture sample byte for byte and boosts the sound up to the ceiling', async () => {
    const source = await clip();
    const { input, plan, reports, output, bytes } = await runWith(source, { audioGain: 10 });
    expect(plan.video.mode).toBe('copy');
    // The picture: same count, same bytes, same timing.
    const a = input.video!.table;
    const b = output.video!.table;
    expect(b.count).toBe(a.count);
    for (let i = 0; i < a.count; i += 1) {
      const from = source.subarray(a.offset[i]!, a.offset[i]! + a.size[i]!);
      const to = bytes.subarray(b.offset[i]!, b.offset[i]! + b.size[i]!);
      expect([...to]).toEqual([...from]);
      expect(b.sync[i]).toBe(a.sync[i]);
    }
    expect(output.facts.duration).toBeCloseTo(2, 2);
    // The sound was measured first (two decoders), then held to -1 dBFS: +5.02 dB, not +10.
    expect(decoders).toBe(2);
    expect(reports).toHaveLength(1);
    expect(reports[0]!.audio).toMatchObject({
      requestedDb: 10,
      appliedDb: 5.02,
      limited: true,
      clippedSamples: 0,
    });
    expect(reports[0]!.audio!.peakDb).toBeCloseTo(20 * Math.log10(0.5), 4);
    const gain = 10 ** (5.02 / 20);
    expect(fed[0]!.length).toBe(2 * RATE);
    for (let m = 0; m < fed[0]!.length; m += 97) {
      expect(fed[0]![m]).toBeCloseTo(shown(m, 0) * gain, 5);
      expect(fed[1]![m]).toBeCloseTo(shown(m, 1) * gain, 5);
    }
    expect(Math.max(...fed[0]!.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-6);
  });

  it('with the guard off, applies the whole boost and counts the samples clipped', async () => {
    const { reports } = await runWith(await clip(), { audioGain: 12, gainGuard: false });
    const gain = 10 ** (12 / 20);
    let expected = 0;
    for (let m = 0; m < 2 * RATE; m += 1) {
      for (const c of [0, 1]) if (Math.abs(Math.fround(shown(m, c)) * gain) > 1) expected += 1;
    }
    expect(expected).toBeGreaterThan(0);
    expect(reports[0]!.audio).toMatchObject({ appliedDb: 12, limited: false });
    expect(reports[0]!.audio!.clippedSamples).toBe(expected);
    expect(Math.max(...fed[0]!.map(Math.abs))).toBe(1);
  });

  it('makes it quieter by exactly the amount asked', async () => {
    const { reports } = await runWith(await clip(), { audioGain: -6 });
    expect(reports[0]!.audio).toMatchObject({ appliedDb: -6, limited: false, clippedSamples: 0 });
    const gain = 10 ** (-6 / 20);
    for (let m = 0; m < fed[0]!.length; m += 101) {
      expect(fed[0]![m]).toBeCloseTo(shown(m, 0) * gain, 6);
    }
  });
});

describe('the sound of repeats and boomerangs (Node, stand-in audio codecs)', () => {
  it('a copied repeat with its sound changed: each pass starts at the sample its picture does', async () => {
    const { plan, output } = await runWith(await clip(), {
      repeat: 3,
      audioGain: -6,
      cut: 'fast',
    });
    expect(plan.video.mode).toBe('copy');
    expect(output.video!.table.count).toBe(180);
    const n = 2 * RATE;
    expect(fed[0]!.length).toBe(3 * n);
    const gain = 10 ** (-6 / 20);
    for (let k = 0; k < 3; k += 1) {
      for (let m = 0; m < n; m += 61) {
        expect(fed[0]![k * n + m]).toBeCloseTo(shown(m, 0) * gain, 6);
      }
    }
  });

  it('a boomerang’s sound plays forwards, then backwards from the turn to the second frame', async () => {
    const bytes = await clip();
    const source = bytesSource(bytes);
    const input = await demux(source);
    const plan = planJob(
      input.facts,
      makeRequest({ start: 0.5, end: 1.5, boomerang: true }),
      CHROMIUM,
    );
    const shape = passShape(plan, input.video!.table)!;
    const sink: Sink = { addVideo: () => undefined, addAudio: () => undefined, finish: () => [] };
    await encodeAudio(
      { kind: 'samples', source, track: input.audio!, facts: input.facts },
      { ...plan, outputDuration: shape.pass },
      sink,
      { shape },
    );
    const forward = RATE; // one second
    const backward = Math.round((28 / 30) * RATE); // frames 16 to 43 of 30 fps
    expect(fed[0]!.length).toBe(Math.round(shape.unit * RATE));
    expect(fed[0]!.length).toBe(forward + backward);
    for (let j = 0; j < forward; j += 53) {
      expect(fed[0]![j]).toBeCloseTo(shown(RATE / 2 + j, 0), 6);
    }
    // Backwards: from just before 44/30 s down to 16/30 s.
    const to = Math.round((44 / 30) * RATE);
    for (let j = 0; j < backward; j += 53) {
      expect(fed[0]![forward + j]).toBeCloseTo(shown(to - 1 - j, 0), 6);
    }
  });
});
