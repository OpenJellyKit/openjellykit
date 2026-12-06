import { describe, expect, it } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import {
  MAX_TAIL_SECONDS,
  lineLengths,
  reverb,
  reverbTailFrames,
  type ReverbParams,
} from './index';

const RATE = 22_050;

const impulse = (length = 1): AudioData => {
  const channel = new Float32Array(length);
  channel[0] = 1;
  return { sampleRate: RATE, channels: [channel] };
};

const energy = (channel: Float32Array, from = 0, to = channel.length) => {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += (channel[i] ?? 0) ** 2;
  return sum;
};

/**
 * Reverb time from Schroeder's backward-integrated energy decay: the time from
 * −5 to −25 dB, times three (the T20 estimate of RT60).
 */
function measuredRt60(channel: Float32Array, rate: number): number {
  const decay = new Float64Array(channel.length + 1);
  for (let i = channel.length - 1; i >= 0; i -= 1) {
    decay[i] = (decay[i + 1] ?? 0) + (channel[i] ?? 0) ** 2;
  }
  const total = decay[0] ?? 1;
  let at5 = 0;
  let at25 = 0;
  for (let i = 0; i < channel.length; i += 1) {
    const level = 10 * Math.log10((decay[i] ?? 0) / total);
    if (level > -5) at5 = i;
    if (level > -25) at25 = i;
  }
  return ((at25 - at5) / rate) * 3;
}

const wetOnly = (params: Partial<ReverbParams>): ReverbParams => ({
  size: 0.5,
  decay: 2,
  damping: 0,
  mix: 1,
  ...params,
});

describe('reverb (feedback delay network)', () => {
  it('decays in the time it is set to', () => {
    for (const size of [0, 0.5, 1]) {
      for (const decay of [0.5, 1.5, 4, 9]) {
        const out = reverb(impulse(), wetOnly({ size, decay }));
        for (const channel of out.channels) {
          const rt60 = measuredRt60(channel, RATE);
          expect(Math.abs(rt60 - decay) / decay).toBeLessThan(0.05);
        }
      }
    }
  });

  it('keeps the decay time at other sample rates', () => {
    const out = reverb(
      { sampleRate: 48_000, channels: [Float32Array.from({ length: 1 }, () => 1)] },
      wetOnly({ decay: 1.2 }),
    );
    expect(measuredRt60(out.channels[0] as Float32Array, 48_000)).toBeCloseTo(1.2, 1);
  });

  it('gives about as much energy out as goes in', () => {
    for (const decay of [0.3, 1, 5, 15]) {
      const out = reverb(impulse(), wetOnly({ decay }));
      for (const channel of out.channels) {
        const e = energy(channel);
        expect(e).toBeGreaterThan(0.7);
        expect(e).toBeLessThan(1.3);
      }
    }
  });

  it('is stereo and decorrelated, from mono and from stereo input', () => {
    const correlation = (a: Float32Array, b: Float32Array) => {
      let ab = 0;
      for (let i = 0; i < a.length; i += 1) ab += (a[i] ?? 0) * (b[i] ?? 0);
      return ab / Math.sqrt(energy(a) * energy(b));
    };
    const fromMono = reverb(impulse(), wetOnly({ decay: 3 }));
    expect(fromMono.channels).toHaveLength(2);
    const [l, r] = fromMono.channels as [Float32Array, Float32Array];
    expect(Math.abs(correlation(l, r))).toBeLessThan(0.25);
    const left = new Float32Array(1);
    left[0] = 1;
    const fromLeft = reverb(
      { sampleRate: RATE, channels: [left, new Float32Array(1)] },
      wetOnly({ decay: 3 }),
    );
    const [ll, rr] = fromLeft.channels as [Float32Array, Float32Array];
    expect(Math.abs(correlation(ll, rr))).toBeLessThan(0.25);
    // A sound on the left alone still reaches both sides.
    expect(energy(rr)).toBeGreaterThan(0.3);
  });

  it('lets high frequencies die sooner as the damping goes up', () => {
    // The share of a late part of the tail that is high frequency, by the first difference.
    const brightness = (channel: Float32Array) => {
      const from = Math.round(0.5 * RATE);
      const to = Math.round(1 * RATE);
      let diff = 0;
      for (let i = from; i < to; i += 1) diff += ((channel[i] ?? 0) - (channel[i - 1] ?? 0)) ** 2;
      return diff / energy(channel, from, to);
    };
    const open = reverb(impulse(), wetOnly({ decay: 2, damping: 0 }));
    const damped = reverb(impulse(), wetOnly({ decay: 2, damping: 1 }));
    expect(brightness(damped.channels[0] as Float32Array)).toBeLessThan(
      0.25 * brightness(open.channels[0] as Float32Array),
    );
    expect(measuredRt60(damped.channels[0] as Float32Array, RATE)).toBeLessThan(2);
  });

  it('renders the tail past the end, bounded, and fades it out', () => {
    const second = { sampleRate: RATE, channels: [new Float32Array(RATE)] };
    expect(reverbTailFrames(wetOnly({ decay: 2.5, preDelay: 0.05 }), RATE)).toBe(
      Math.round(2.55 * RATE),
    );
    expect(reverbTailFrames(wetOnly({ decay: 20 }), RATE)).toBe(MAX_TAIL_SECONDS * RATE);
    expect(reverbTailFrames(wetOnly({ decay: 5, mix: 0 }), RATE)).toBe(0);
    const out = reverb(second, wetOnly({ decay: 2.5 }));
    expect(out.channels[0]?.length).toBe(RATE + 2.5 * RATE);
    const long = reverb(impulse(), wetOnly({ decay: 20 }));
    const tail = long.channels[1] as Float32Array;
    expect(tail.length).toBe(1 + MAX_TAIL_SECONDS * RATE);
    expect(Math.abs(tail[tail.length - 1] ?? 1)).toBeLessThan(1e-6);
  });

  it('waits for the pre-delay before the first reflection', () => {
    const pre = 0.1;
    const params = wetOnly({ preDelay: pre });
    const out = reverb(impulse(), params);
    const channel = out.channels[0] as Float32Array;
    const first = channel.findIndex((value) => value !== 0);
    expect(first).toBe(Math.round(pre * RATE) + (lineLengths(params, RATE)[0] ?? 0));
  });

  it('mixes dry and wet', () => {
    const input = Float32Array.from({ length: 100 }, (_, i) => (i === 0 ? 1 : 0));
    const out = reverb({ sampleRate: RATE, channels: [input] }, wetOnly({ mix: 0.3 }));
    expect(out.channels[0]?.[0]).toBeCloseTo(0.7, 6);
    expect(out.channels[1]?.[0]).toBeCloseTo(0.7, 6);
    const dry = reverb({ sampleRate: RATE, channels: [input] }, wetOnly({ mix: 0 }));
    expect(dry.channels[0]).toEqual(input);
    expect(dry.channels[1]).toEqual(input);
  });

  it('is deterministic for a seed, and the seed changes the lines', () => {
    const noisy = Float32Array.from({ length: 2000 }, (_, i) => Math.sin(i * 0.37) * 0.5);
    const audio = { sampleRate: RATE, channels: [noisy] };
    const a = reverb(audio, wetOnly({ seed: 9 }));
    const b = reverb(audio, wetOnly({ seed: 9 }));
    expect(a.channels[0]).toEqual(b.channels[0]);
    expect(a.channels[1]).toEqual(b.channels[1]);
    expect(lineLengths(wetOnly({ seed: 9 }), RATE)).not.toEqual(
      lineLengths(wetOnly({ seed: 10 }), RATE),
    );
    const lengths = lineLengths(wetOnly({ size: 0 }), 3000);
    expect(new Set(lengths).size).toBe(8);
    expect([...lengths].sort((x, y) => x - y)).toEqual(lengths);
  });

  it('gives exact silence for silence, and nothing but finite numbers for loud input', () => {
    const silent = reverb(
      { sampleRate: RATE, channels: [new Float32Array(RATE), new Float32Array(RATE)] },
      wetOnly({ decay: 20, size: 1 }),
    );
    for (const channel of silent.channels) expect(channel.every((v) => v === 0)).toBe(true);
    const loud = Float32Array.from({ length: RATE }, (_, i) => (i % 50 < 25 ? 1e4 : -1e4));
    const out = reverb({ sampleRate: RATE, channels: [loud] }, wetOnly({ decay: 20, size: 0 }));
    for (const channel of out.channels) expect(channel.every(Number.isFinite)).toBe(true);
  });

  it('leaves its input alone', () => {
    const input = Float32Array.from({ length: 500 }, (_, i) => Math.cos(i));
    const copy = input.slice();
    reverb({ sampleRate: RATE, channels: [input] }, wetOnly({}));
    expect(input).toEqual(copy);
  });

  it('refuses parameters and audio it cannot honour, in words', () => {
    const audio = impulse();
    const bad: [Partial<ReverbParams>, RegExp][] = [
      [{ size: -0.1 }, /room size/],
      [{ size: 1.5 }, /room size/],
      [{ decay: 0 }, /reverb time/],
      [{ decay: 21 }, /reverb time/],
      [{ decay: Number.NaN }, /reverb time/],
      [{ damping: 2 }, /damping/],
      [{ mix: -1 }, /mix/],
      [{ preDelay: 0.3 }, /pre-delay/],
      [{ seed: 1.5 }, /seed/],
      [{ seed: -1 }, /seed/],
      [{ seed: 2 ** 32 }, /seed/],
    ];
    for (const [params, message] of bad) {
      expect(() => reverb(audio, wetOnly(params))).toThrow(message);
    }
    const three = { sampleRate: RATE, channels: [1, 2, 3].map(() => new Float32Array(4)) };
    expect(() => reverb(three, wetOnly({}))).toThrow(/mono or stereo/);
  });
});
