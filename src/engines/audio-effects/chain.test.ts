import { describe, expect, it, vi } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import {
  MAX_STEPS,
  chainOutputShape,
  checkChain,
  checkResultBudget,
  createEffectSession,
  excerpt,
  runChain,
  wavBytes,
  type EffectChain,
  type EffectStep,
  type SessionDeps,
} from './index';

const RATE = 16_000;

const tone = (seconds: number, amplitude = 0.5, frequency = 330) =>
  Float32Array.from(
    { length: Math.round(RATE * seconds) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE),
  );

const rmsOf = (channel: Float32Array, from: number, to: number) => {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += (channel[i] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
};

const stereo = (seconds: number, amplitude = 0.5): AudioData => ({
  sampleRate: RATE,
  channels: [tone(seconds, amplitude), tone(seconds, amplitude, 440)],
});

/** Every kind of step, with settings that make each one do something. */
const EVERYTHING: EffectChain = [
  { effect: 'speed', params: { factor: 0.8 } },
  { effect: 'pitch', params: { semitones: -3 } },
  { effect: 'filter', params: { type: 'highpass', frequency: 120 } },
  { effect: 'saturate', params: { drive: 3 } },
  { effect: 'ringMod', params: { frequency: 40, mix: 0.5 } },
  { effect: 'echo', params: { time: 0.2, feedback: 0.4, mix: 0.3 } },
  { effect: 'rotate', params: { period: 3, direction: 'clockwise' } },
  { effect: 'reverb', params: { size: 0.7, decay: 1.5, damping: 0.4, mix: 0.4, seed: 3 } },
  { effect: 'gain', params: { db: 12 } },
  { effect: 'limit', params: { ceilingDb: -1 } },
];

describe('checkChain', () => {
  it('accepts a chain of every effect', () => {
    expect(() => checkChain(EVERYTHING, RATE)).not.toThrow();
    expect(() => checkChain([], RATE)).not.toThrow();
  });

  it('refuses unknown effects, missing parameters, too many steps and bad values', () => {
    expect(() =>
      checkChain([{ effect: 'flanger', params: {} } as unknown as EffectStep], RATE),
    ).toThrow(/not an effect/);
    expect(() => checkChain([{ effect: 'gain' } as unknown as EffectStep], RATE)).toThrow(
      /not an effect/,
    );
    expect(() => checkChain([null as unknown as EffectStep], RATE)).toThrow(/not an effect/);
    const many = Array.from({ length: MAX_STEPS + 1 }, (): EffectStep => ({
      effect: 'gain',
      params: { db: 0 },
    }));
    expect(() => checkChain(many, RATE)).toThrow(/at most 32 steps/);
    expect(() => checkChain([{ effect: 'speed', params: { factor: 0.1 } }], RATE)).toThrow(
      /speed must be between 0.25× and 4×/,
    );
    expect(() =>
      checkChain([{ effect: 'pitch', params: { semitones: Number.NaN } }], RATE),
    ).toThrow(/pitch shift/);
    // A frequency that is fine at 48 kHz is past Nyquist at 16 kHz.
    expect(() =>
      checkChain([{ effect: 'filter', params: { type: 'lowpass', frequency: 12_000 } }], RATE),
    ).toThrow(/between 10 Hz and 7,840 Hz/);
  });
});

describe('runChain', () => {
  it('produces the shape it predicts', () => {
    const input = stereo(2);
    const predicted = chainOutputShape({ frames: 2 * RATE, channels: 2 }, RATE, EVERYTHING);
    const { audio, report } = runChain(input, EVERYTHING);
    expect(audio.channels).toHaveLength(predicted.channels);
    expect(audio.channels[0]?.length).toBe(predicted.frames);
    expect(report.frames).toBe(predicted.frames);
    expect(report.channels).toBe(2);
    expect(report.seconds).toBeCloseTo(predicted.frames / RATE, 9);
    // 2 s at 0.8× is 2.5 s, plus the echo's and the reverb's tails.
    expect(predicted.frames).toBe(
      Math.floor((2 * RATE) / 0.8) + Math.round(0.2 * RATE) * 9 + Math.round(1.5 * RATE),
    );
  });

  it('keeps the result inside full scale after the limiter, with no NaN', () => {
    const { audio, report } = runChain(stereo(1.5, 0.9), EVERYTHING);
    for (const channel of audio.channels) {
      expect(channel.every(Number.isFinite)).toBe(true);
      for (const value of channel)
        expect(Math.abs(value)).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-7);
    }
    expect(report.limiter?.acted).toBe(true);
    expect(report.outputPeak).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-7);
    expect(report.inputPeak).toBeCloseTo(0.9, 3);
  });

  it('gives silence for silence through every step', () => {
    const silent: AudioData = { sampleRate: RATE, channels: [new Float32Array(RATE)] };
    const { audio, report } = runChain(silent, EVERYTHING);
    for (const channel of audio.channels) expect(channel.every((v) => v === 0)).toBe(true);
    expect(report.limiter?.acted).toBe(false);
  });

  it('is deterministic and leaves its input alone', () => {
    const input = stereo(1);
    const copies = input.channels.map((channel) => channel.slice());
    const a = runChain(input, EVERYTHING);
    const b = runChain(input, EVERYTHING);
    expect(a.audio.channels).toEqual(b.audio.channels);
    expect(input.channels).toEqual(copies);
  });

  it('returns a copy for an empty chain, and reduces more than two channels to two', () => {
    const input = stereo(0.1);
    const { audio } = runChain(input, []);
    expect(audio.channels).toEqual(input.channels);
    expect(audio.channels[0]).not.toBe(input.channels[0]);
    const surround: AudioData = {
      sampleRate: RATE,
      channels: [tone(0.1), tone(0.1, 0.2), tone(0.1, 0.3), tone(0.1, 0.4)],
    };
    const reduced = runChain(surround, [{ effect: 'gain', params: { db: 0 } }]);
    expect(reduced.audio.channels).toHaveLength(2);
    // Quad (L, R, SL, SR) as the browser plays it in stereo: right is 0.5 · (R + SR).
    const right = reduced.audio.channels[1] as Float32Array;
    for (let i = 0; i < right.length; i += 97) {
      const expected = 0.5 * ((surround.channels[1]?.[i] ?? 0) + (surround.channels[3]?.[i] ?? 0));
      expect(right[i]).toBeCloseTo(expected, 6);
    }
    expect(surround.channels).toHaveLength(4);
  });

  it('keeps the centre of a 5.1 file, where speech usually is, in both sides', () => {
    const silent = () => new Float32Array(RATE / 2);
    const centre = tone(0.5, 0.5);
    // WAV and browser order: L, R, C, LFE, SL, SR.
    const surround: AudioData = {
      sampleRate: RATE,
      channels: [silent(), silent(), centre, silent(), silent(), silent()],
    };
    const { audio, report } = runChain(surround, [{ effect: 'gain', params: { db: 0 } }]);
    expect(audio.channels).toHaveLength(2);
    expect(report.outputPeak).toBeCloseTo(0.5 * Math.SQRT1_2, 3);
    for (const channel of audio.channels) {
      for (let i = 0; i < channel.length; i += 101) {
        expect(channel[i]).toBeCloseTo(Math.SQRT1_2 * (centre[i] ?? 0), 6);
      }
    }
    // A surround channel goes to its own side only.
    const rearLeft: AudioData = {
      sampleRate: RATE,
      channels: [silent(), silent(), silent(), silent(), centre, silent()],
    };
    const side = runChain(rearLeft, [{ effect: 'gain', params: { db: 0 } }]).audio;
    expect(side.channels[0]?.[123]).toBeCloseTo(Math.SQRT1_2 * (centre[123] ?? 0), 6);
    expect(side.channels[1]?.every((v) => v === 0)).toBe(true);
  });

  it('treats a NaN or infinite sample as silence instead of letting it spread', () => {
    const ceiling = 10 ** (-1 / 20);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const input = stereo(2);
      (input.channels[0] as Float32Array)[100] = bad;
      (input.channels[1] as Float32Array)[5000] = bad;
      const { audio, report } = runChain(input, EVERYTHING);
      for (const channel of audio.channels) {
        expect(channel.every(Number.isFinite)).toBe(true);
        // The sound goes on after the bad sample instead of turning into NaN (written as silence).
        expect(rmsOf(channel, 8000, 24_000)).toBeGreaterThan(0.05);
      }
      expect(report.outputPeak).toBeLessThanOrEqual(ceiling + 1e-7);
      // The input is left as it was.
      expect(input.channels[0]?.[100]).toBe(Math.fround(bad));
    }
    // A finite but absurd value cannot overflow the feedback loops either.
    const huge = stereo(1);
    (huge.channels[0] as Float32Array)[10] = 3e38;
    const reverbOnly: EffectChain = [
      { effect: 'reverb', params: { size: 0.5, decay: 2, damping: 0, mix: 0.5 } },
      { effect: 'limit', params: { ceilingDb: -1 } },
    ];
    const out = runChain(huge, reverbOnly).audio;
    for (const channel of out.channels) expect(channel.every(Number.isFinite)).toBe(true);
  });

  it('reports progress that only grows and ends at 1', () => {
    const seen: number[] = [];
    runChain(stereo(3), EVERYTHING, { onProgress: (fraction) => seen.push(fraction) });
    expect(seen.length).toBeGreaterThan(10);
    for (let i = 1; i < seen.length; i += 1) {
      expect(seen[i]).toBeGreaterThanOrEqual((seen[i - 1] ?? 0) - 1e-12);
    }
    expect(seen[0]).toBeGreaterThanOrEqual(0);
    expect(seen.at(-1)).toBeCloseTo(1, 9);
  });

  it('stops between blocks when the signal aborts', () => {
    const before = new AbortController();
    before.abort();
    expect(() => runChain(stereo(1), EVERYTHING, { signal: before.signal })).toThrow(
      expect.objectContaining({ name: 'AbortError' }),
    );
    const during = new AbortController();
    const reverbOnly: EffectChain = [
      { effect: 'reverb', params: { size: 0.5, decay: 2, damping: 0, mix: 0.5 } },
    ];
    let calls = 0;
    expect(() =>
      runChain(stereo(20), reverbOnly, {
        signal: during.signal,
        onProgress: () => {
          calls += 1;
          if (calls === 3) during.abort();
        },
      }),
    ).toThrow(expect.objectContaining({ name: 'AbortError' }));
    expect(calls).toBe(3);
  });

  it('refuses a bad step before doing any work', () => {
    const onProgress = vi.fn();
    expect(() =>
      runChain(
        stereo(1),
        [
          { effect: 'gain', params: { db: 0 } },
          { effect: 'echo', params: { time: -1, feedback: 0, mix: 0.5 } },
        ],
        { onProgress },
      ),
    ).toThrow(/delay must be/);
    expect(onProgress).not.toHaveBeenCalled();
  });
});

describe('sizes and budgets', () => {
  it('works out the size of a WAV', () => {
    expect(wavBytes({ frames: 44_100, channels: 2 }, '16')).toBe(44 + 176_400);
    expect(wavBytes({ frames: 1000, channels: 1 }, '24')).toBe(3044);
    expect(wavBytes({ frames: 1000, channels: 2 }, '32f')).toBe(8044);
  });

  it('refuses a result too long to hold, saying how long it would be', () => {
    expect(() =>
      checkResultBudget({ frames: 48_000 * 60 * 20, channels: 2 }, 48_000),
    ).not.toThrow();
    expect(() => checkResultBudget({ frames: 48_000 * 60 * 30, channels: 2 }, 48_000)).toThrow(
      /about 30 minutes long, more than this tool can hold in memory \(about 23 minutes/,
    );
  });

  it('cuts an excerpt within the audio, never empty', () => {
    const audio = stereo(2);
    expect(excerpt(audio, 0.5, 1).channels[0]).toEqual(audio.channels[0]?.slice(8000, 24_000));
    expect(excerpt(audio, 1.5, 10).channels[0]?.length).toBe(8000);
    expect(excerpt(audio, 5, 10).channels[0]?.length).toBe(1);
    expect(excerpt(audio, -3, 0.5).channels[0]?.length).toBe(8000);
    expect(excerpt(audio, Number.NaN, Number.NaN).channels[0]?.length).toBe(1);
  });
});

describe('createEffectSession', () => {
  const file = new Blob(['not decoded here']);

  function fakes(seconds = 2) {
    const decode = vi.fn(async () => stereo(seconds));
    const render = vi.fn<SessionDeps['render']>(async (audio, chain, output, options) => {
      const { audio: result, report } = runChain(audio, chain);
      const wav = new Uint8Array(
        wavBytes({ frames: report.frames, channels: report.channels }, output.bitDepth),
      );
      void result;
      return { wav, report, source: options.returnSource ? audio : undefined };
    });
    return { decode, render };
  }

  const chain: EffectChain = [{ effect: 'gain', params: { db: -6 } }];

  it('loads, previews a part and renders the whole file', async () => {
    const deps = fakes(20);
    const session = createEffectSession(deps, 60);
    const facts = await session.load(file);
    expect(facts).toEqual({ sampleRate: RATE, channels: 2, frames: 20 * RATE, seconds: 20 });
    const preview = await session.preview(chain, 4, { bitDepth: '16' });
    expect(preview.report.frames).toBe(15 * RATE);
    const whole = await session.render(chain, { bitDepth: '16' });
    expect(whole.report.frames).toBe(20 * RATE);
    expect(whole.wav.length).toBe(wavBytes({ frames: 20 * RATE, channels: 2 }, '16'));
    // The audio came back from the render, so a second one needs no decoding.
    await session.render(chain, { bitDepth: '24' });
    expect(deps.decode).toHaveBeenCalledTimes(1);
    expect(session.plan(chain)).toEqual({ frames: 20 * RATE, channels: 2 });
  });

  it('decodes again when a render did not hand the audio back', async () => {
    const deps = fakes();
    deps.render.mockImplementationOnce(async () => {
      throw new DOMException('stopped', 'AbortError');
    });
    const session = createEffectSession(deps, 60);
    await session.load(file);
    await expect(session.render(chain, { bitDepth: '16' })).rejects.toThrow('stopped');
    const onDecoding = vi.fn();
    await session.preview(chain, 0, { bitDepth: '16', onDecoding });
    expect(onDecoding).toHaveBeenCalledTimes(1);
    expect(deps.decode).toHaveBeenCalledTimes(2);
  });

  it('drops a file that finishes decoding after a newer one was chosen', async () => {
    let finishFirst: (audio: AudioData) => void = () => undefined;
    const decode = vi
      .fn<SessionDeps['decode']>()
      .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
      .mockImplementationOnce(async () => stereo(3));
    const session = createEffectSession({ decode, render: fakes().render }, 60);
    const first = session.load(new Blob(['a']));
    const second = await session.load(new Blob(['b']));
    finishFirst(stereo(1));
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(second.seconds).toBe(3);
    expect(session.facts?.seconds).toBe(3);
  });

  it('refuses a file over its length, and work before a file', async () => {
    const session = createEffectSession(fakes(130), 120);
    await expect(session.preview(chain, 0, { bitDepth: '16' })).rejects.toThrow(
      /Choose an audio file first/,
    );
    await expect(session.load(file)).rejects.toThrow(/takes up to 2 minutes/);
    expect(session.facts).toBeNull();
    expect(() => session.plan(chain)).toThrow(/Choose an audio file first/);
  });

  it('checks the chain before handing anything to the worker', async () => {
    const deps = fakes();
    const session = createEffectSession(deps, 60);
    await session.load(file);
    await expect(
      session.render([{ effect: 'speed', params: { factor: 9 } }], { bitDepth: '16' }),
    ).rejects.toThrow(/speed must be/);
    expect(deps.render).not.toHaveBeenCalled();
    session.clear();
    expect(session.facts).toBeNull();
  });
});
