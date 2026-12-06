import { describe, expect, it } from 'vitest';
import { PITCH_DEFAULTS, detectPitch, noteOf, pitchFrameSize } from './index';

/** Cents between two frequencies. */
const centsBetween = (measured: number, expected: number) => 1200 * Math.log2(measured / expected);

/** A small seeded generator, so noise is the same on every run. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const sine = (frequency: number, length: number, rate: number, amplitude = 0.5, offset = 0) =>
  Float32Array.from(
    { length },
    (_, index) => offset + amplitude * Math.sin((2 * Math.PI * frequency * index) / rate),
  );

/**
 * A plucked string: harmonics whose second is stronger than the fundamental,
 * random phases, higher partials dying away faster, and a little
 * inharmonicity (partials slightly sharp, as on a real string).
 */
function pluck(
  frequency: number,
  rate: number,
  seconds: number,
  {
    amplitudes = [0.45, 1, 0.7, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08, 0.05],
    inharmonicity = 0.00008,
    seed = 7,
  } = {},
) {
  const next = random(seed);
  const length = Math.round(seconds * rate);
  const out = new Float32Array(length);
  amplitudes.forEach((amplitude, index) => {
    const k = index + 1;
    const partial = frequency * k * Math.sqrt(1 + inharmonicity * k * k);
    if (partial >= rate / 2) return;
    const phase = next() * 2 * Math.PI;
    const decay = 1.2 + 0.6 * k;
    for (let n = 0; n < length; n += 1) {
      const t = n / rate;
      out[n] =
        (out[n] ?? 0) +
        amplitude * Math.exp(-decay * t) * Math.sin(2 * Math.PI * partial * t + phase);
    }
  });
  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  for (let n = 0; n < length; n += 1) out[n] = ((out[n] ?? 0) / peak) * 0.6;
  return out;
}

/** A normally distributed number, from two uniform ones. */
function gaussian(next: () => number) {
  const u = Math.max(next(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
}

/**
 * A steady tone: harmonics at the given amplitudes (the first is the
 * fundamental) with seeded random phases, plus white Gaussian noise at
 * `snrDb` below the tone's power when given. Peak 0.5.
 */
function synth(
  frequency: number,
  rate: number,
  length: number,
  { harmonics = [1], snrDb = null as number | null, seed = 1 } = {},
) {
  const next = random(seed);
  const out = new Float64Array(length);
  harmonics.forEach((amplitude, index) => {
    const partial = frequency * (index + 1);
    if (partial >= rate / 2) return;
    const phase = next() * 2 * Math.PI;
    for (let n = 0; n < length; n += 1) {
      out[n] = (out[n] ?? 0) + amplitude * Math.sin((2 * Math.PI * partial * n) / rate + phase);
    }
  });
  if (snrDb !== null) {
    let power = 0;
    for (const value of out) power += value * value;
    const deviation = Math.sqrt(power / length / 10 ** (snrDb / 10));
    for (let n = 0; n < length; n += 1) out[n] = (out[n] ?? 0) + deviation * gaussian(next);
  }
  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  return Float32Array.from(out, (value) => (value / peak) * 0.5);
}

/** The stated range, its two ends included, and notes between. */
const RANGE = [30, 41.2034, 82.4069, 220, 440, 1000, 2000];
const RATES = [44_100, 48_000];
/** The stated frame lengths: pitchFrameSize at these rates (4096) and twice that. */
const SIZES = [4096, 8192];

/** The largest error in cents over every rate, frame length and note of the stated range, three seeds each. */
function worstCents(
  make: (frequency: number, rate: number, size: number, seed: number) => Float32Array,
) {
  let worst = 0;
  for (const rate of RATES) {
    for (const size of SIZES) {
      for (const frequency of RANGE) {
        for (const seed of [1, 2, 3]) {
          const result = detectPitch(make(frequency, rate, size, seed), rate);
          const label = `${frequency} Hz at ${rate}, frame ${size}, seed ${seed}`;
          expect(result, label).not.toBeNull();
          worst = Math.max(worst, Math.abs(centsBetween(result?.frequency ?? 0, frequency)));
        }
      }
    }
  }
  return worst;
}

const frameAt = (signal: Float32Array, start: number, size: number) =>
  signal.slice(start, start + size);

// Bass low E to ukulele high A, and on up past the guitar's twelfth fret.
const NOTES = [
  41.2034, 55, 73.4162, 82.4069, 98, 110, 146.832, 196, 246.942, 261.626, 329.628, 392, 440,
  659.255, 880, 1318.51,
];

describe('detectPitch: known answers over the stated range (30 Hz to 2 kHz)', () => {
  it('pure tone: within 0.25 cents', () => {
    expect(worstCents((f, rate, size, seed) => synth(f, rate, size, { seed }))).toBeLessThan(0.25);
  });

  it('tone with harmonics (six, falling): within 1.5 cents', () => {
    const harmonics = [1, 0.6, 0.4, 0.3, 0.2, 0.1];
    expect(
      worstCents((f, rate, size, seed) => synth(f, rate, size, { harmonics, seed })),
    ).toBeLessThan(1.5);
  });

  // At 20 dB the error is the noise's doing, so it is measured on a fine grid:
  // 147 pitches, every half semitone up from 30 Hz (the 146th is 1976.26 Hz)
  // and the top of the range, 2000 Hz; both rates, both frame lengths, six
  // noise seeds. Worst measured: 6.1 cents with harmonics, 8.6 pure.
  const HALF_SEMITONES = [...Array.from({ length: 146 }, (_, step) => 30 * 2 ** (step / 24)), 2000];
  function worstAt20Db(harmonics: number[]) {
    let worst = 0;
    for (const rate of RATES) {
      for (const size of SIZES) {
        for (const frequency of HALF_SEMITONES) {
          for (const seed of [1, 2, 3, 4, 5, 6]) {
            const result = detectPitch(
              synth(frequency, rate, size, { harmonics, snrDb: 20, seed }),
              rate,
            );
            const label = `${frequency} Hz at ${rate}, frame ${size}, seed ${seed}`;
            expect(result, label).not.toBeNull();
            worst = Math.max(worst, Math.abs(centsBetween(result?.frequency ?? 0, frequency)));
          }
        }
      }
    }
    return worst;
  }

  it(
    'tone with harmonics in white noise at 20 dB signal-to-noise: within 8 cents',
    { timeout: 120_000 },
    () => {
      expect(worstAt20Db([1, 0.5, 0.3])).toBeLessThan(8);
    },
  );

  it(
    'pure tone in white noise at 20 dB signal-to-noise: within 10 cents',
    { timeout: 120_000 },
    () => {
      expect(worstAt20Db([1])).toBeLessThan(10);
    },
  );

  it('low note whose second harmonic is stronger than its fundamental: the fundamental, within 1.5 cents', () => {
    // A guitar's low E (82.41 Hz) and a bass's (41.20 Hz), the fundamental at
    // 30 % of the second harmonic: an octave error would read 1200 cents out.
    const harmonics = [0.3, 1, 0.6, 0.4, 0.2];
    for (const frequency of [82.4069, 41.2034]) {
      for (const rate of RATES) {
        for (const size of SIZES) {
          const result = detectPitch(synth(frequency, rate, size, { harmonics }), rate);
          const label = `${frequency} Hz at ${rate}, frame ${size}`;
          expect(result, label).not.toBeNull();
          expect(Math.abs(centsBetween(result?.frequency ?? 0, frequency)), label).toBeLessThan(
            1.5,
          );
        }
      }
    }
    expect(
      worstCents((f, rate, size, seed) => synth(f, rate, size, { harmonics, seed })),
    ).toBeLessThan(1.5);
  });

  it('returns no pitch outside the range rather than the nearest end', () => {
    // Within a quarter of a semitone of an end, the pitch is still reported, as measured.
    for (const frequency of [29.9, 2010]) {
      const result = detectPitch(synth(frequency, 48_000, 4096), 48_000);
      expect(Math.abs(centsBetween(result?.frequency ?? 0, frequency))).toBeLessThan(0.25);
    }
    for (const rate of RATES) {
      for (const size of SIZES) {
        for (const frequency of [20, 25, 29, 2050, 2100, 3000]) {
          for (const harmonics of [[1], [1, 0.5, 0.3]]) {
            const label = `${frequency} Hz at ${rate}, frame ${size}`;
            expect(
              detectPitch(synth(frequency, rate, size, { harmonics }), rate),
              label,
            ).toBeNull();
          }
        }
      }
    }
  });

  it('noisier than 20 dB: never an octave off, within 30 cents at 10 dB and 60 at 3 dB, null at 0 dB', () => {
    // A 2 kHz tone at 6 dB once read as 32 Hz: noise lifts every dip, and the
    // deepest of the period's many multiples was taken.
    const harmonics = [1, 0.5, 0.3];
    const meanConfidence: number[] = [];
    for (const [snrDb, bound] of [
      [10, 30],
      [6, 60],
      [3, 60],
    ] as const) {
      let sum = 0;
      let count = 0;
      for (const rate of RATES) {
        for (const size of SIZES) {
          for (const frequency of RANGE) {
            for (const seed of [1, 2, 3]) {
              const result = detectPitch(
                synth(frequency, rate, size, { harmonics, snrDb, seed }),
                rate,
              );
              const label = `${frequency} Hz at ${rate}, frame ${size}, seed ${seed}, ${snrDb} dB`;
              if (snrDb === 10) expect(result, label).not.toBeNull();
              if (result === null) continue;
              expect(Math.abs(centsBetween(result.frequency, frequency)), label).toBeLessThan(
                bound,
              );
              sum += result.confidence;
              count += 1;
            }
          }
        }
      }
      meanConfidence.push(sum / count);
    }
    // Confidence falls as the noise rises: something a caller can set a floor on.
    expect(meanConfidence[0]).toBeGreaterThan(meanConfidence[1] ?? 1);
    expect(meanConfidence[1]).toBeGreaterThan(meanConfidence[2] ?? 1);
    // The figures the README gives: about 0.9 at 10 dB and 0.7 at 3 dB.
    expect(meanConfidence[0]).toBeGreaterThan(0.85);
    expect(meanConfidence[0]).toBeLessThan(0.95);
    expect(meanConfidence[2]).toBeGreaterThan(0.6);
    expect(meanConfidence[2]).toBeLessThan(0.8);
    for (const rate of RATES) {
      for (const frequency of RANGE) {
        const noisy = synth(frequency, rate, 4096, { harmonics, snrDb: 0 });
        expect(detectPitch(noisy, rate), `${frequency} Hz at ${rate}, 0 dB`).toBeNull();
      }
    }
  });

  it('two notes a fifth apart read as their common fundamental, an octave below the lower', () => {
    // A2 and E3 together repeat every 1/55 s: a sound with only the second and
    // third harmonics of A1 is the same signal. A tuner hears one string at a time.
    for (const rate of RATES) {
      const fifth = synth(55, rate, 8192, { harmonics: [0, 1, 1] });
      expect(detectPitch(fifth, rate)?.frequency).toBeCloseTo(55, 1);
    }
  });

  it('returns no pitch for white noise alone', () => {
    for (const rate of RATES) {
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        const next = random(seed);
        const noise = Float32Array.from({ length: 4096 }, () => gaussian(next) * 0.2);
        expect(detectPitch(noise, rate)).toBeNull();
      }
    }
  });
});

describe('detectPitch', () => {
  it('finds pure tones to within a cent, at 44.1 and 48 kHz', () => {
    for (const rate of [44_100, 48_000]) {
      for (const frequency of NOTES) {
        const size = pitchFrameSize(rate);
        const result = detectPitch(sine(frequency, size, rate), rate);
        expect(result, `${frequency} Hz at ${rate}`).not.toBeNull();
        expect(Math.abs(centsBetween(result?.frequency ?? 0, frequency))).toBeLessThan(1);
        expect(result?.confidence).toBeGreaterThan(0.95);
      }
    }
  });

  it('reads plucked strings with a stronger second harmonic at the fundamental, never an octave off', () => {
    for (const rate of [44_100, 48_000]) {
      for (const frequency of NOTES) {
        const signal = pluck(frequency, rate, 2.2);
        for (const size of [pitchFrameSize(rate), 8192]) {
          // From just after the attack to well into the decay.
          for (const at of [0.05, 0.3, 0.8, 1.5]) {
            const result = detectPitch(frameAt(signal, Math.round(at * rate), size), rate);
            const label = `${frequency} Hz at ${rate}, frame ${size}, ${at} s`;
            expect(result, label).not.toBeNull();
            // The partials of a real string are slightly sharp, so allow a few cents.
            expect(Math.abs(centsBetween(result?.frequency ?? 0, frequency)), label).toBeLessThan(
              5,
            );
          }
        }
      }
    }
  });

  it('names the right note for the open strings of a guitar, a bass and a ukulele', () => {
    const rate = 48_000;
    const strings: [number, string][] = [
      [41.2034, 'E1'],
      [55, 'A1'],
      [73.4162, 'D2'],
      [97.9989, 'G2'],
      [82.4069, 'E2'],
      [110, 'A2'],
      [146.832, 'D3'],
      [195.998, 'G3'],
      [246.942, 'B3'],
      [329.628, 'E4'],
      [391.995, 'G4'],
      [261.626, 'C4'],
      [440, 'A4'],
    ];
    for (const [frequency, name] of strings) {
      const result = detectPitch(frameAt(pluck(frequency, rate, 1), 9600, 8192), rate);
      const note = noteOf(result?.frequency ?? 0);
      expect(`${note?.name}${note?.octave}`).toBe(name);
      expect(Math.abs(note?.cents ?? 99)).toBeLessThanOrEqual(3);
    }
  });

  it('keeps to the fundamental when the fundamental is very weak', () => {
    const rate = 44_100;
    const signal = pluck(82.4069, rate, 1, { amplitudes: [0.2, 1, 0.8, 0.6, 0.4, 0.3], seed: 3 });
    const result = detectPitch(frameAt(signal, 4410, 4096), rate);
    expect(Math.abs(centsBetween(result?.frequency ?? 0, 82.4069))).toBeLessThan(5);
  });

  it('copes with background noise and a DC offset', () => {
    const rate = 48_000;
    const next = random(11);
    const tone = pluck(110, rate, 0.5);
    // Noise about 20 dB below the note.
    const noisy = tone.map((value) => value + (next() - 0.5) * 0.1 + 0.2);
    const result = detectPitch(frameAt(noisy, 2400, 8192), rate);
    expect(Math.abs(centsBetween(result?.frequency ?? 0, 110))).toBeLessThan(5);
    expect(detectPitch(sine(220, 4096, rate, 0.3, 0.4), rate)?.frequency).toBeCloseTo(220, 1);
  });

  it('returns null for silence, quiet hiss and white noise', () => {
    const rate = 48_000;
    expect(detectPitch(new Float32Array(4096), rate)).toBeNull();
    expect(detectPitch(new Float32Array(4096).fill(0.3), rate)).toBeNull();
    // A tone below the silence floor (-60 dBFS RMS).
    expect(detectPitch(sine(440, 4096, rate, 0.0005), rate)).toBeNull();
    expect(detectPitch(sine(440, 4096, rate, 0.0005), rate, { silenceDb: -80 })).not.toBeNull();
    for (const seed of [1, 2, 3, 4, 5]) {
      const next = random(seed);
      const noise = Float32Array.from({ length: 4096 }, () => (next() - 0.5) * 0.8);
      expect(detectPitch(noise, rate)).toBeNull();
    }
  });

  it('refuses a pitch above maxHz rather than reporting a subharmonic', () => {
    const rate = 48_000;
    expect(detectPitch(sine(3000, 4096, rate), rate)).toBeNull();
    expect(detectPitch(sine(3000, 4096, rate), rate, { maxHz: 4000 })?.frequency).toBeCloseTo(
      3000,
      0,
    );
  });

  it('cannot report a pitch whose period the frame does not hold twice', () => {
    const rate = 48_000;
    // 256 samples hold two periods of 375 Hz at most.
    expect(detectPitch(sine(100, 256, rate), rate)).toBeNull();
    expect(detectPitch(sine(1000, 256, rate), rate)?.frequency).toBeCloseTo(1000, 0);
    expect(detectPitch(new Float32Array(0), rate)).toBeNull();
    expect(detectPitch(sine(440, 3, rate), rate)).toBeNull();
  });

  it('respects minHz', () => {
    const rate = 48_000;
    expect(detectPitch(sine(41.2, 8192, rate), rate, { minHz: 60 })).not.toMatchObject({
      frequency: expect.closeTo(41.2, 0) as number,
    });
  });

  it('rejects settings that cannot work', () => {
    const frame = sine(440, 1024, 48_000);
    expect(() => detectPitch(frame, 0)).toThrow(RangeError);
    expect(() => detectPitch(frame, Number.NaN)).toThrow(RangeError);
    expect(() => detectPitch(frame, 48_000, { minHz: 500, maxHz: 400 })).toThrow(RangeError);
    expect(() => detectPitch(frame, 48_000, { minHz: 0 })).toThrow(RangeError);
    expect(() => detectPitch(new Float32Array(65_536), 48_000)).toThrow(RangeError);
  });

  it('ignores NaN samples instead of returning NaN', () => {
    const frame = sine(440, 4096, 48_000);
    frame[100] = Number.NaN;
    const result = detectPitch(frame, 48_000);
    expect(result === null || Number.isFinite(result.frequency)).toBe(true);
  });
});

describe('pitchFrameSize', () => {
  it('holds two periods of the lowest pitch, as a power of two', () => {
    expect(pitchFrameSize(48_000)).toBe(4096);
    expect(pitchFrameSize(44_100)).toBe(4096);
    expect(pitchFrameSize(48_000, 20)).toBe(8192);
    expect(pitchFrameSize(48_000, 1000)).toBe(128);
    expect(pitchFrameSize(192_000, 1)).toBe(32_768);
    expect(PITCH_DEFAULTS.minHz).toBe(30);
  });
});
