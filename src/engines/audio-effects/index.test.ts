import { describe, expect, it } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import {
  BUTTERWORTH_Q,
  FILTER_TYPES,
  MAX_TAIL_SECONDS,
  biquadCoefficients,
  echo,
  echoTailFrames,
  filter,
  gain,
  isStable,
  magnitudeDb,
  ringMod,
  saturate,
  seededRandom,
  type FilterParams,
} from './index';

const RATE = 48_000;

const sine = (frequency: number, seconds: number, amplitude = 0.5, rate = RATE) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / rate),
  );

const mono = (channel: Float32Array, rate = RATE): AudioData => ({
  sampleRate: rate,
  channels: [channel],
});

const rmsOf = (channel: Float32Array, from = 0, to = channel.length) => {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += (channel[i] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
};

const db = (ratio: number) => 20 * Math.log10(ratio);

const noise = (length: number, seed = 7) => {
  const random = seededRandom(seed);
  return Float32Array.from({ length }, () => random() * 2 - 1);
};

describe('filters (audio-EQ biquads)', () => {
  const at = (params: FilterParams, frequency: number) =>
    magnitudeDb(biquadCoefficients(params, RATE), frequency, RATE);
  const warped = (frequency: number, corner: number) =>
    -10 *
    Math.log10(
      1 + (Math.tan((Math.PI * frequency) / RATE) / Math.tan((Math.PI * corner) / RATE)) ** 4,
    );

  it('low-pass: 0 dB at DC, −3.01 dB at the corner, −12.3 dB an octave up, nothing at Nyquist', () => {
    const params: FilterParams = { type: 'lowpass', frequency: 1000 };
    expect(at(params, 0)).toBeCloseTo(0, 9);
    expect(at(params, 1000)).toBeCloseTo(-3.0103, 3);
    // Bilinear Butterworth: |H|² = 1 / (1 + (tan(πf/fs) / tan(πf0/fs))⁴); about −12.3 dB.
    expect(at(params, 2000)).toBeCloseTo(warped(2000, 1000), 6);
    expect(at(params, 2000)).toBeCloseTo(-12.3, 0);
    expect(at(params, RATE / 2)).toBeLessThan(-200);
  });

  it('high-pass: −3.01 dB at the corner, 0 dB at Nyquist, nothing at DC', () => {
    const params: FilterParams = { type: 'highpass', frequency: 500 };
    expect(at(params, 500)).toBeCloseTo(-3.0103, 3);
    expect(at(params, RATE / 2)).toBeCloseTo(0, 9);
    expect(at(params, 250)).toBeCloseTo(warped(500, 250), 6);
    expect(at(params, 0)).toBeLessThan(-200);
  });

  it('band-pass: 0 dB at the centre, falling either side', () => {
    const params: FilterParams = { type: 'bandpass', frequency: 1500, q: 2 };
    expect(at(params, 1500)).toBeCloseTo(0, 6);
    expect(at(params, 500)).toBeLessThan(-8);
    expect(at(params, 4500)).toBeLessThan(-8);
  });

  it('peaking: exactly the gain at the centre, 0 dB far away', () => {
    const params: FilterParams = { type: 'peaking', frequency: 2000, q: 1, gainDb: 6 };
    expect(at(params, 2000)).toBeCloseTo(6, 9);
    expect(at(params, 0)).toBeCloseTo(0, 9);
    expect(at(params, RATE / 2)).toBeCloseTo(0, 9);
    expect(at({ ...params, gainDb: -9 }, 2000)).toBeCloseTo(-9, 9);
  });

  it('shelves: the full gain on their side, half of it (in dB) at the corner', () => {
    const low: FilterParams = { type: 'lowshelf', frequency: 300, gainDb: 6 };
    expect(at(low, 0)).toBeCloseTo(6, 9);
    expect(at(low, 300)).toBeCloseTo(3, 6);
    expect(at(low, RATE / 2)).toBeCloseTo(0, 9);
    const high: FilterParams = { type: 'highshelf', frequency: 4000, gainDb: -8 };
    expect(at(high, RATE / 2)).toBeCloseTo(-8, 9);
    expect(at(high, 4000)).toBeCloseTo(-4, 6);
    expect(at(high, 0)).toBeCloseTo(0, 9);
  });

  it('measured on sines, the filtered level matches the computed response', () => {
    const params: FilterParams = { type: 'lowpass', frequency: 1000, q: BUTTERWORTH_Q };
    for (const frequency of [250, 1000, 3000]) {
      const input = sine(frequency, 0.5);
      const output = filter(mono(input), params).channels[0] as Float32Array;
      // Skip the first 0.1 s, where the filter is still settling.
      const measured = db(rmsOf(output, 4800) / rmsOf(input, 4800));
      expect(measured).toBeCloseTo(at(params, frequency), 1);
    }
  });

  it('stays stable at the extremes of every allowed range', () => {
    const noisy = mono(noise(RATE));
    for (const type of FILTER_TYPES) {
      for (const frequency of [10, Math.floor(RATE * 0.49)]) {
        for (const q of [0.1, 24]) {
          for (const gainDb of [-36, 36]) {
            const params: FilterParams = { type, frequency, q, gainDb };
            expect(isStable(biquadCoefficients(params, RATE))).toBe(true);
          }
        }
      }
      const output = filter(noisy, { type, frequency: 10, q: 24, gainDb: 36 });
      expect((output.channels[0] as Float32Array).every(Number.isFinite)).toBe(true);
    }
  });

  it('gives silence for silence, and leaves its input alone', () => {
    const silent = mono(new Float32Array(10_000));
    const out = filter(silent, { type: 'peaking', frequency: 100, gainDb: 12 });
    expect((out.channels[0] as Float32Array).every((v) => v === 0)).toBe(true);
    const input = sine(440, 0.1);
    const copy = input.slice();
    filter(mono(input), { type: 'highpass', frequency: 1000 });
    expect(input).toEqual(copy);
  });

  it('filters each channel of a stereo file on its own', () => {
    const left = sine(200, 0.3);
    const right = sine(5000, 0.3);
    const out = filter(
      { sampleRate: RATE, channels: [left, right] },
      {
        type: 'lowpass',
        frequency: 1000,
      },
    );
    expect(rmsOf(out.channels[0] as Float32Array, 4800)).toBeGreaterThan(0.3);
    expect(rmsOf(out.channels[1] as Float32Array, 4800)).toBeLessThan(0.02);
  });

  it('refuses parameters it cannot honour, in words', () => {
    const audio = mono(sine(440, 0.01));
    const message = /filter frequency must be between 10 Hz and 23,520 Hz/;
    for (const frequency of [0, -100, 5, 23_521, 1e9, Number.NaN, Infinity]) {
      expect(() => filter(audio, { type: 'lowpass', frequency })).toThrow(message);
    }
    for (const q of [0, -1, 25, Number.NaN]) {
      expect(() => filter(audio, { type: 'lowpass', frequency: 100, q })).toThrow(/Q must be/);
    }
    expect(() => filter(audio, { type: 'peaking', frequency: 100, gainDb: 40 })).toThrow(
      /gain must be between -36 and \+36 dB/,
    );
    expect(() => filter(audio, { type: 'notch' as FilterParams['type'], frequency: 100 })).toThrow(
      /not a filter/,
    );
    expect(() =>
      filter(
        { sampleRate: Number.NaN, channels: [new Float32Array(4)] },
        {
          type: 'lowpass',
          frequency: 100,
        },
      ),
    ).toThrow(/sample rate/);
    expect(() =>
      filter(
        { sampleRate: RATE, channels: [new Float32Array(4), new Float32Array(5)] },
        {
          type: 'lowpass',
          frequency: 100,
        },
      ),
    ).toThrow(/channels are missing or of different lengths/);
    expect(() =>
      filter({ sampleRate: RATE, channels: [] }, { type: 'lowpass', frequency: 100 }),
    ).toThrow(/channels are missing/);
  });
});

describe('echo', () => {
  const impulse = (length: number) => {
    const channel = new Float32Array(length);
    channel[0] = 1;
    return channel;
  };

  it('repeats at the delay, each echo `feedback` times the one before', () => {
    const delay = 4800; // 0.1 s
    const out = echo(mono(impulse(10)), { time: 0.1, feedback: 0.5, mix: 0.4 });
    const channel = out.channels[0] as Float32Array;
    expect(channel[0]).toBeCloseTo(0.6, 6);
    expect(channel[delay]).toBeCloseTo(0.4, 6);
    expect(channel[2 * delay]).toBeCloseTo(0.2, 6);
    expect(channel[3 * delay]).toBeCloseTo(0.1, 6);
    expect(channel[delay - 1]).toBe(0);
    expect(channel[delay + 1]).toBe(0);
  });

  it('renders the tail until the echoes are 60 dB down', () => {
    // 0.5^10 < 0.001, so 11 echoes: 11 × 0.1 s.
    expect(echoTailFrames({ time: 0.1, feedback: 0.5, mix: 0.4 }, RATE)).toBe(11 * 4800);
    expect(echoTailFrames({ time: 0.25, feedback: 0, mix: 0.4 }, RATE)).toBe(12_000);
    expect(echoTailFrames({ time: 0.25, feedback: 0.5, mix: 0 }, RATE)).toBe(0);
    const out = echo(mono(impulse(RATE)), { time: 0.1, feedback: 0.5, mix: 0.4 });
    expect(out.channels[0]?.length).toBe(RATE + 11 * 4800);
  });

  it('bounds the tail and fades it out where the bound cuts it', () => {
    const params = { time: 2, feedback: 0.95, mix: 0.5 };
    expect(echoTailFrames(params, RATE)).toBe(MAX_TAIL_SECONDS * RATE);
    const rate = 8000;
    const out = echo(mono(sine(300, 1, 0.5, rate), rate), params);
    const channel = out.channels[0] as Float32Array;
    expect(channel.length).toBe(rate + MAX_TAIL_SECONDS * rate);
    expect(Math.abs(channel[channel.length - 1] ?? 1)).toBeLessThan(1e-6);
  });

  it('with no mix it is the input, and silence stays silent', () => {
    const input = sine(440, 0.05);
    expect(echo(mono(input), { time: 0.3, feedback: 0.6, mix: 0 }).channels[0]).toEqual(input);
    const silent = echo(mono(new Float32Array(1000)), { time: 0.01, feedback: 0.9, mix: 1 });
    expect((silent.channels[0] as Float32Array).every((v) => v === 0)).toBe(true);
  });

  it('echoes each channel on its own', () => {
    const left = impulse(10);
    const right = new Float32Array(10);
    const out = echo(
      { sampleRate: RATE, channels: [left, right] },
      {
        time: 0.01,
        feedback: 0,
        mix: 0.5,
      },
    );
    expect(out.channels[0]?.[480]).toBeCloseTo(0.5, 6);
    expect(out.channels[1]?.every((v) => v === 0)).toBe(true);
  });

  it('refuses parameters it cannot honour', () => {
    const audio = mono(impulse(10));
    for (const time of [0, -1, 2.5, Number.NaN]) {
      expect(() => echo(audio, { time, feedback: 0.5, mix: 0.5 })).toThrow(/delay must be/);
    }
    for (const feedback of [-0.1, 0.96, 1, Number.NaN]) {
      expect(() => echo(audio, { time: 0.1, feedback, mix: 0.5 })).toThrow(/feedback must be/);
    }
    for (const mix of [-0.1, 1.01, Number.NaN]) {
      expect(() => echo(audio, { time: 0.1, feedback: 0.5, mix })).toThrow(/mix must be/);
    }
  });
});

describe('ring modulation, saturation and gain', () => {
  it('ring modulation multiplies by the carrier', () => {
    const ones = new Float32Array(RATE).fill(1);
    const out = ringMod(mono(ones), { frequency: 50, mix: 1 }).channels[0] as Float32Array;
    expect(out[0]).toBe(0);
    expect(out[240]).toBeCloseTo(1, 6); // a quarter of a 50 Hz cycle
    expect(out[480]).toBeCloseTo(0, 6);
    expect(out[720]).toBeCloseTo(-1, 6);
    const half = ringMod(mono(ones), { frequency: 50, mix: 0.5 }).channels[0] as Float32Array;
    expect(half[240]).toBeCloseTo(1, 6);
    expect(half[720]).toBeCloseTo(0, 6);
    const input = sine(440, 0.05);
    expect(ringMod(mono(input), { frequency: 30, mix: 0 }).channels[0]).toEqual(input);
  });

  it('ring modulation moves a tone to the sum and difference frequencies', () => {
    const out = ringMod(mono(sine(1000, 1, 1)), { frequency: 100, mix: 1 })
      .channels[0] as Float32Array;
    // sin(a)·sin(b) = ½cos(a−b) − ½cos(a+b): 900 and 1100 Hz at half amplitude each.
    const expected = Float32Array.from(
      { length: RATE },
      (_, i) =>
        0.5 * Math.cos((2 * Math.PI * 900 * i) / RATE) -
        0.5 * Math.cos((2 * Math.PI * 1100 * i) / RATE),
    );
    let error = 0;
    for (let i = 0; i < RATE; i += 1)
      error = Math.max(error, Math.abs((out[i] ?? 0) - (expected[i] ?? 0)));
    expect(error).toBeLessThan(1e-5);
  });

  it('saturation keeps full scale, stays within it, and is symmetric', () => {
    const ramp = Float32Array.from({ length: 2001 }, (_, i) => i / 1000 - 1);
    for (const drive of [1, 4, 30]) {
      const out = saturate(mono(ramp), { drive }).channels[0] as Float32Array;
      expect(out[2000]).toBeCloseTo(1, 6);
      expect(out[0]).toBeCloseTo(-1, 6);
      expect(out[1000]).toBe(0);
      for (let i = 0; i < 2001; i += 1) {
        expect(Math.abs(out[i] ?? 2)).toBeLessThanOrEqual(1 + 1e-6);
        expect(out[i]).toBeCloseTo(-(out[2000 - i] ?? 0), 6);
      }
    }
    // Small signals are raised by drive / tanh(drive).
    const quiet = saturate(mono(new Float32Array([0.001])), { drive: 4 }).channels[0];
    expect(quiet?.[0]).toBeCloseTo((0.001 * 4) / Math.tanh(4), 6);
  });

  it('gain in dB', () => {
    const out = gain(mono(new Float32Array([0.25, -0.5])), { db: 20 * Math.log10(2) });
    expect(out.channels[0]?.[0]).toBeCloseTo(0.5, 6);
    expect(out.channels[0]?.[1]).toBeCloseTo(-1, 6);
  });

  it('refuses parameters it cannot honour', () => {
    const audio = mono(new Float32Array(4));
    expect(() => ringMod(audio, { frequency: 0, mix: 1 })).toThrow(/modulation frequency/);
    expect(() => ringMod(audio, { frequency: 1e5, mix: 1 })).toThrow(/modulation frequency/);
    expect(() => ringMod(audio, { frequency: 50, mix: 2 })).toThrow(/mix must be/);
    expect(() => saturate(audio, { drive: 0.5 })).toThrow(/drive must be/);
    expect(() => saturate(audio, { drive: Number.NaN })).toThrow(/drive must be/);
    expect(() => gain(audio, { db: 100 })).toThrow(/gain must be between -60 and \+36 dB/);
    expect(() => gain(audio, { db: -Infinity })).toThrow(/gain must be/);
  });
});

describe('seededRandom', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(seededRandom(0)()).toBeGreaterThan(0);
  });
});
