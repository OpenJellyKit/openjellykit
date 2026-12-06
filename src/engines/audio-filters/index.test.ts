import { describe, expect, it } from 'vitest';
import {
  BUTTERWORTH_4_Q,
  checkBand,
  designBands,
  designBiquad,
  filterChannel,
  filterChannels,
  magnitudeDb,
  type Biquad,
  type FilterBand,
} from './index';

const RATE = 48_000;

const sine = (frequency: number, seconds: number, rate = RATE, amplitude = 0.5) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, index) => Math.sin((2 * Math.PI * frequency * index) / rate) * amplitude,
  );

/** RMS of the second half, after the filter has settled. */
const settledRms = (channel: Float32Array) => {
  const start = Math.floor(channel.length / 2);
  let sum = 0;
  for (let index = start; index < channel.length; index += 1) sum += (channel[index] ?? 0) ** 2;
  return Math.sqrt(sum / (channel.length - start));
};

const measuredDb = (band: FilterBand, frequency: number) => {
  const input = sine(frequency, 1);
  const output = filterChannel(input, designBands([band], RATE));
  return 20 * Math.log10(settledRms(output) / settledRms(input));
};

const design = (band: FilterBand, rate = RATE): Biquad => {
  const filter = designBiquad(band, rate);
  if (!filter) throw new Error('expected a filter');
  return filter;
};

describe('designBiquad', () => {
  it('gives a peak exactly its gain at its centre and none far away', () => {
    const filter = design({ kind: 'peaking', frequency: 1000, gainDb: 6, q: 1 });
    expect(magnitudeDb([filter], 1000, RATE)).toBeCloseTo(6, 9);
    expect(Math.abs(magnitudeDb([filter], 20, RATE))).toBeLessThan(0.05);
    expect(Math.abs(magnitudeDb([filter], 20_000, RATE))).toBeLessThan(0.1);
  });

  it('cuts as deeply as it boosts', () => {
    const filter = design({ kind: 'peaking', frequency: 250, gainDb: -9.5, q: 2 });
    expect(magnitudeDb([filter], 250, RATE)).toBeCloseTo(-9.5, 9);
  });

  it('puts a shelf at its gain on its own side and at half its gain at the corner', () => {
    const low = design({ kind: 'lowshelf', frequency: 200, gainDb: -12 });
    expect(magnitudeDb([low], 1, RATE)).toBeCloseTo(-12, 3);
    expect(magnitudeDb([low], 200, RATE)).toBeCloseTo(-6, 6);
    expect(Math.abs(magnitudeDb([low], 20_000, RATE))).toBeLessThan(0.01);

    const high = design({ kind: 'highshelf', frequency: 5000, gainDb: 9 });
    expect(magnitudeDb([high], RATE / 2, RATE)).toBeCloseTo(9, 6);
    expect(magnitudeDb([high], 5000, RATE)).toBeCloseTo(4.5, 6);
    expect(Math.abs(magnitudeDb([high], 20, RATE))).toBeLessThan(0.01);
  });

  it('makes Butterworth passes 3 dB down at their cut-off', () => {
    const high = design({ kind: 'highpass', frequency: 100 });
    expect(magnitudeDb([high], 100, RATE)).toBeCloseTo(-3.0103, 3);
    expect(magnitudeDb([high], 10_000, RATE)).toBeCloseTo(0, 3);
    expect(magnitudeDb([high], 0, RATE)).toBe(-Infinity);

    const low = design({ kind: 'lowpass', frequency: 3400 });
    expect(magnitudeDb([low], 3400, RATE)).toBeCloseTo(-3.0103, 3);
    expect(magnitudeDb([low], 1, RATE)).toBeCloseTo(0, 6);
    // 12 dB per octave well above the cut-off.
    expect(magnitudeDb([low], 13_600, RATE) - magnitudeDb([low], 6800, RATE)).toBeLessThan(-10);
  });

  it('makes a fourth-order Butterworth pass from two sections', () => {
    const bands = BUTTERWORTH_4_Q.map((q) => ({ kind: 'highpass' as const, frequency: 300, q }));
    const filters = designBands(bands, RATE);
    expect(magnitudeDb(filters, 300, RATE)).toBeCloseTo(-3.0103, 3);
    // 24 dB per octave below the cut-off.
    expect(magnitudeDb(filters, 37.5, RATE) - magnitudeDb(filters, 75, RATE)).toBeCloseTo(-24, 0);
  });

  it('leaves out bands that would change nothing', () => {
    expect(designBiquad({ kind: 'peaking', frequency: 1000, gainDb: 0 }, RATE)).toBeNull();
    expect(designBiquad({ kind: 'lowshelf', frequency: 100, gainDb: 0 }, RATE)).toBeNull();
    expect(designBiquad({ kind: 'highshelf', frequency: 100 }, RATE)).toBeNull();
    // Above the Nyquist limit of an 8 kHz file.
    expect(designBiquad({ kind: 'peaking', frequency: 6000, gainDb: 3 }, 8000)).toBeNull();
    expect(designBiquad({ kind: 'highshelf', frequency: 4000, gainDb: 3 }, 8000)).toBeNull();
    expect(designBiquad({ kind: 'lowpass', frequency: 12_000 }, 22_050)).toBeNull();
  });

  it('pulls a high pass above the Nyquist limit just below it, keeping it stable', () => {
    const filter = design({ kind: 'highpass', frequency: 30_000 }, 22_050);
    expect(magnitudeDb([filter], 100, 22_050)).toBeLessThan(-60);
    expect(Math.abs(filter.a2)).toBeLessThan(1);
  });

  it('designs only stable filters across the whole range', () => {
    for (const kind of ['peaking', 'lowshelf', 'highshelf', 'highpass', 'lowpass'] as const) {
      for (const frequency of [10, 50, 440, 5000, 19_000, 23_000, 40_000]) {
        for (const q of [0.1, 0.707, 4, 24]) {
          for (const gainDb of [-24, -3, 3, 24]) {
            const filter = designBiquad({ kind, frequency, q, gainDb }, 44_100);
            if (!filter) continue;
            // Poles inside the unit circle (the stability triangle).
            expect(Math.abs(filter.a2)).toBeLessThan(1);
            expect(Math.abs(filter.a1)).toBeLessThan(1 + filter.a2);
          }
        }
      }
    }
  });
});

describe('filterChannel', () => {
  it('matches the designed response on a real sine', () => {
    expect(measuredDb({ kind: 'peaking', frequency: 1000, gainDb: 6, q: 1 }, 1000)).toBeCloseTo(
      6,
      1,
    );
    expect(measuredDb({ kind: 'highpass', frequency: 1000 }, 1000)).toBeCloseTo(-3.01, 1);
    expect(measuredDb({ kind: 'lowshelf', frequency: 500, gainDb: 10 }, 40)).toBeCloseTo(10, 0);
  });

  it('computes the first samples of an impulse response by hand', () => {
    const filter: Biquad = { b0: 0.5, b1: 0.25, b2: 0.125, a1: -0.5, a2: 0.25 };
    const output = filterChannel(Float32Array.from([1, 0, 0, 0]), [filter]);
    // y0 = 0.5; y1 = 0.25 + 0.5*0.5 = 0.5; y2 = 0.125 + 0.5*0.5 - 0.25*0.5 = 0.25;
    // y3 = 0.5*0.25 - 0.25*0.5 = 0
    expect(Array.from(output)).toEqual([0.5, 0.5, 0.25, 0]);
  });

  it('returns a copy and leaves the input alone', () => {
    const input = Float32Array.from([0.1, -0.2, 0.3]);
    const untouched = filterChannel(input, []);
    expect(untouched).toEqual(input);
    expect(untouched).not.toBe(input);
    filterChannel(input, designBands([{ kind: 'lowpass', frequency: 100 }], RATE));
    expect(Array.from(input)).toEqual([0.1, -0.2, 0.3].map(Math.fround));
  });

  it('handles empty and very long channels', () => {
    expect(
      filterChannel(new Float32Array(0), designBands([{ kind: 'highpass', frequency: 50 }], RATE))
        .length,
    ).toBe(0);
    const long = new Float32Array(5_000_000).fill(0.25);
    const filtered = filterChannel(long, designBands([{ kind: 'highpass', frequency: 50 }], RATE));
    expect(filtered.length).toBe(long.length);
    // A high pass removes a constant offset once it has settled.
    expect(Math.abs(filtered[filtered.length - 1] ?? 1)).toBeLessThan(1e-6);
  });

  it('treats a NaN or infinite sample as silence instead of losing the rest of the file', () => {
    // A damaged float WAV can hold such values; the filter's feedback would carry them on forever.
    const input = sine(1000, 0.5);
    input[100] = Number.NaN;
    input[200] = Number.POSITIVE_INFINITY;
    const filtered = filterChannel(
      input,
      designBands([{ kind: 'peaking', frequency: 1000, gainDb: 6, q: 1 }], RATE),
    );
    expect(filtered.every(Number.isFinite)).toBe(true);
    expect(settledRms(filtered)).toBeCloseTo((0.5 / Math.SQRT2) * 10 ** (6 / 20), 2);
  });

  it('filters every channel the same way', () => {
    const left = sine(440, 0.1);
    const channels = filterChannels(
      [left, left],
      [{ kind: 'peaking', frequency: 440, gainDb: 3 }],
      RATE,
    );
    expect(channels).toHaveLength(2);
    expect(channels[0]).toEqual(channels[1]);
  });
});

describe('checkBand', () => {
  it('names the value that cannot be used', () => {
    expect(() => checkBand({ kind: 'peaking', frequency: 5 })).toThrow(
      'A filter frequency of 5 Hz cannot be used. Choose between 10 and 40000 Hz.',
    );
    expect(() => checkBand({ kind: 'peaking', frequency: Number.NaN })).toThrow(
      'A filter frequency of ? Hz cannot be used.',
    );
    expect(() => checkBand({ kind: 'lowshelf', frequency: 100, gainDb: 30 })).toThrow(
      'A filter gain of 30 dB cannot be used. Choose between -24 and +24 dB.',
    );
    expect(() => checkBand({ kind: 'peaking', frequency: 100, q: 0 })).toThrow(
      'A filter Q of 0 cannot be used. Choose between 0.1 and 24.',
    );
    expect(() => designBiquad({ kind: 'peaking', frequency: 100, gainDb: 1 }, 0)).toThrow(
      'The audio has no usable sample rate.',
    );
  });
});
