import { describe, expect, it } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import {
  BEHIND_LEVEL,
  MAX_EAR_DELAY_SECONDS,
  angleAt,
  limit,
  panGains,
  rotate,
  type RotateParams,
} from './index';

const RATE = 48_000;

const sine = (frequency: number, seconds: number, amplitude: number, rate = RATE) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / rate),
  );

const peakOf = (channels: Float32Array[]) => {
  let peak = 0;
  for (const channel of channels)
    for (const value of channel) peak = Math.max(peak, Math.abs(value));
  return peak;
};

describe('limiter', () => {
  const ceiling = 10 ** (-1 / 20);

  it('keeps every sample at or under the ceiling and says how much it took off', () => {
    const loud: AudioData = {
      sampleRate: RATE,
      channels: [sine(220, 1, 2), sine(330, 1, 1.5)],
    };
    const { audio, report } = limit(loud, { ceilingDb: -1 });
    expect(peakOf(audio.channels)).toBeLessThanOrEqual(ceiling + 1e-7);
    expect(report.acted).toBe(true);
    // The loudest moment needs 2 → 0.891: 7.02 dB.
    expect(report.maxReductionDb).toBeCloseTo(20 * Math.log10(2 / ceiling), 1);
    expect(report.reducedSeconds).toBeGreaterThan(0.9);
  });

  it('leaves quiet audio exactly as it is', () => {
    const quiet = sine(440, 0.5, 0.5);
    const { audio, report } = limit({ sampleRate: RATE, channels: [quiet] }, { ceilingDb: -1 });
    expect(audio.channels[0]).toEqual(quiet);
    expect(report).toEqual({ acted: false, maxReductionDb: 0, reducedSeconds: 0 });
  });

  it('moves the gain smoothly instead of clipping', () => {
    const input = sine(100, 1, 3);
    const { audio } = limit(
      { sampleRate: RATE, channels: [input] },
      {
        ceilingDb: -1,
        lookahead: 0.005,
      },
    );
    const output = audio.channels[0] as Float32Array;
    // Recover the gain wherever the input is far from zero: it may change by at
    // most one look-ahead step (1/240 of the full swing) per frame.
    let previous: number | null = null;
    let largestStep = 0;
    for (let i = 0; i < input.length; i += 1) {
      const x = input[i] ?? 0;
      if (Math.abs(x) < 0.5) {
        previous = null;
        continue;
      }
      const g = (output[i] ?? 0) / x;
      if (previous !== null) largestStep = Math.max(largestStep, Math.abs(g - previous));
      previous = g;
    }
    expect(largestStep).toBeLessThan(1 / 240 + 1e-6);
    // A hard clipper would hold many samples at the ceiling; this touches it only at peaks.
    const atCeiling = output.filter((v) => Math.abs(v) > ceiling - 1e-6).length;
    expect(atCeiling).toBeLessThan(input.length / 100);
  });

  it('turns down a single spike and only the time around it', () => {
    const input = sine(200, 2, 0.3);
    input[RATE] = 4;
    const { audio, report } = limit(
      { sampleRate: RATE, channels: [input] },
      {
        ceilingDb: -1,
        release: 0.05,
        lookahead: 0.002,
      },
    );
    const output = audio.channels[0] as Float32Array;
    expect(output[RATE]).toBeCloseTo(ceiling, 5);
    expect(report.maxReductionDb).toBeCloseTo(20 * Math.log10(4 / ceiling), 2);
    // Well before the spike, and well after the release, nothing changed.
    for (const i of [0, RATE / 2, RATE - 200, RATE * 1.8, 2 * RATE - 1]) {
      expect(output[i]).toBe(input[i]);
    }
  });

  it('gives silence for silence and is deterministic', () => {
    const silent = limit(
      { sampleRate: RATE, channels: [new Float32Array(1000)] },
      {
        ceilingDb: -3,
      },
    );
    expect(silent.audio.channels[0]?.every((v) => v === 0)).toBe(true);
    const input = sine(50, 0.2, 5);
    const a = limit({ sampleRate: RATE, channels: [input] }, { ceilingDb: -0.5 });
    const b = limit({ sampleRate: RATE, channels: [input] }, { ceilingDb: -0.5 });
    expect(a.audio.channels[0]).toEqual(b.audio.channels[0]);
    expect(input[1]).toBeCloseTo(5 * Math.sin((2 * Math.PI * 50) / RATE), 5);
  });

  it('handles audio shorter than its look-ahead', () => {
    const { audio } = limit(
      { sampleRate: RATE, channels: [new Float32Array([3, -3, 0.1])] },
      {
        ceilingDb: 0,
      },
    );
    expect(peakOf(audio.channels)).toBeLessThanOrEqual(1 + 1e-9);
    expect(audio.channels[0]?.length).toBe(3);
  });

  it('refuses parameters it cannot honour', () => {
    const audio = { sampleRate: RATE, channels: [new Float32Array(4)] };
    expect(() => limit(audio, { ceilingDb: 1 })).toThrow(/ceiling must be between -20 and 0 dB/);
    expect(() => limit(audio, { ceilingDb: Number.NaN })).toThrow(/ceiling/);
    expect(() => limit(audio, { ceilingDb: -1, release: 0 })).toThrow(/release/);
    expect(() => limit(audio, { ceilingDb: -1, lookahead: 1 })).toThrow(/look-ahead/);
  });
});

describe('rotation around the listener', () => {
  const rate = 8000;
  const steady = (seconds: number, channels = 1): AudioData => ({
    sampleRate: rate,
    channels: Array.from({ length: channels }, () => new Float32Array(seconds * rate).fill(0.5)),
  });
  const params: RotateParams = { period: 4, direction: 'clockwise' };

  it('pans with equal power: front, right, behind, left', () => {
    const out = rotate(steady(4), params);
    const [left, right] = out.channels as [Float32Array, Float32Array];
    const front = 0.5 * Math.SQRT1_2;
    expect(left[0]).toBeCloseTo(front, 5);
    expect(right[0]).toBeCloseTo(front, 5);
    expect(left[rate]).toBeCloseTo(0, 5); // one second in: to the right
    expect(right[rate]).toBeCloseTo(0.5, 5);
    expect(left[2 * rate]).toBeCloseTo(front * BEHIND_LEVEL, 4); // behind: lower
    expect(right[2 * rate]).toBeCloseTo(front * BEHIND_LEVEL, 4);
    expect(left[3 * rate]).toBeCloseTo(0.5, 5); // to the left
    expect(right[3 * rate]).toBeCloseTo(0, 5);
    // Across the front half the power stays the same.
    for (let i = 0; i < rate; i += 97) {
      expect((left[i] ?? 0) ** 2 + (right[i] ?? 0) ** 2).toBeCloseTo(0.25, 6);
    }
  });

  it('turns the other way when asked', () => {
    const out = rotate(steady(2), { period: 4, direction: 'counterclockwise' });
    expect(out.channels[0]?.[rate]).toBeCloseTo(0.5, 5);
    expect(out.channels[1]?.[rate]).toBeCloseTo(0, 5);
    expect(angleAt({ period: 4, direction: 'counterclockwise' }, 1)).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('pan gains keep their power at every angle', () => {
    for (let angle = -7; angle < 7; angle += 0.1) {
      const { left, right } = panGains(angle);
      expect(left ** 2 + right ** 2).toBeCloseTo(1, 12);
    }
  });

  it('delays the far ear by up to 0.65 ms', () => {
    const at = rate / 2; // half a second in: 45° to the right
    const source = new Float32Array(rate);
    source[at] = 1;
    const out = rotate({ sampleRate: rate, channels: [source] }, params);
    const centre = (channel: Float32Array) => {
      let weighted = 0;
      let sum = 0;
      for (let i = at - 20; i < at + 20; i += 1) {
        weighted += i * Math.abs(channel[i] ?? 0);
        sum += Math.abs(channel[i] ?? 0);
      }
      return weighted / sum;
    };
    const expected = MAX_EAR_DELAY_SECONDS * Math.SQRT1_2 * rate;
    expect(centre(out.channels[1] as Float32Array)).toBeCloseTo(at, 6);
    expect(centre(out.channels[0] as Float32Array) - at).toBeCloseTo(expected, 1);
  });

  it('dulls the sound from behind', () => {
    const r = 48_000;
    const bright = sine(8000, 4, 0.5, r);
    const out = rotate({ sampleRate: r, channels: [bright] }, params);
    const powerAround = (seconds: number) => {
      let sum = 0;
      const from = Math.round((seconds - 0.05) * r);
      for (let i = from; i < from + 0.1 * r; i += 1) {
        sum += (out.channels[0]?.[i] ?? 0) ** 2 + (out.channels[1]?.[i] ?? 0) ** 2;
      }
      return sum;
    };
    // Behind is quieter than the level drop alone would make it: high frequencies are dulled.
    expect(powerAround(2) / powerAround(0.1)).toBeLessThan(BEHIND_LEVEL ** 2 * 0.5);
  });

  it('takes mono or stereo, always gives stereo of the same length, and silence stays silent', () => {
    const fromStereo = rotate(steady(1, 2), params);
    expect(fromStereo.channels).toHaveLength(2);
    expect(fromStereo.channels[0]?.length).toBe(rate);
    expect(fromStereo.channels[0]?.[0]).toBeCloseTo(0.5 * Math.SQRT1_2, 5);
    const silent = rotate({ sampleRate: rate, channels: [new Float32Array(rate)] }, params);
    for (const channel of silent.channels) expect(channel.every((v) => v === 0)).toBe(true);
  });

  it('refuses parameters it cannot honour', () => {
    const audio = steady(1);
    for (const period of [0, 0.5, 121, Number.NaN, -4]) {
      expect(() => rotate(audio, { period, direction: 'clockwise' })).toThrow(/turn must take/);
    }
    expect(() =>
      rotate(audio, { period: 4, direction: 'sideways' as RotateParams['direction'] }),
    ).toThrow(/clockwise or counterclockwise/);
  });
});
