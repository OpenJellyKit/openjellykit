import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from '@/engines/audio-buffer';
import {
  TARGET_RMS,
  checkRequest,
  createNoise,
  exportName,
  loopingNoise,
  renderNoise,
  seededRandom,
  volumeGain,
  type NoiseColor,
} from './logic';

const RATE = 48000;

function rms(samples: Float32Array): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return Math.sqrt(sum / samples.length);
}

function noise(color: NoiseColor, length: number, seed = 7): Float32Array {
  const out = new Float32Array(length);
  createNoise(color, RATE, seededRandom(seed)).fill(out);
  return out;
}

/** Average power at one DFT bin over many blocks (a Welch periodogram, Hann window). */
function bandPower(samples: Float32Array, bin: number, size = 1024): number {
  let total = 0;
  let blocks = 0;
  for (let start = 0; start + size <= samples.length; start += size) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < size; n++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / size);
      const x = (samples[start + n] ?? 0) * w;
      const angle = (2 * Math.PI * bin * n) / size;
      re += x * Math.cos(angle);
      im -= x * Math.sin(angle);
    }
    total += re * re + im * im;
    blocks++;
  }
  return total / blocks;
}

/** Slope in dB per octave between two bins four octaves apart. */
function slope(samples: Float32Array): number {
  const low = bandPower(samples, 8);
  const high = bandPower(samples, 128);
  return (10 * Math.log10(high / low)) / 4;
}

describe('seededRandom', () => {
  it('repeats for a seed, stays in [0, 1) and is roughly uniform', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    let sum = 0;
    for (let i = 0; i < 100_000; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      sum += value;
    }
    expect(sum / 100_000).toBeCloseTo(0.5, 2);
  });

  it('survives a zero seed, which would otherwise stick at zero', () => {
    const random = seededRandom(0);
    expect(new Set([random(), random(), random()]).size).toBe(3);
  });

  it('is seeded from the secure source when no seed is given', () => {
    expect(seededRandom()()).not.toBe(seededRandom()());
  });
});

describe('createNoise', () => {
  const length = 1 << 17;

  it.each(['white', 'pink', 'brown'] as const)(
    '%s noise sits at the common level, inside full scale, centred on zero',
    (color) => {
      const samples = noise(color, length * 2);
      expect(rms(samples)).toBeGreaterThan(TARGET_RMS * 0.8);
      expect(rms(samples)).toBeLessThan(TARGET_RMS * 1.2);
      let mean = 0;
      for (const value of samples) {
        expect(Math.abs(value)).toBeLessThanOrEqual(1);
        mean += value;
      }
      expect(Math.abs(mean / samples.length)).toBeLessThan(0.05);
    },
  );

  it('white noise has a flat spectrum', () => {
    expect(Math.abs(slope(noise('white', length)))).toBeLessThan(0.5);
  });

  it('pink noise falls by about 3 dB per octave', () => {
    const value = slope(noise('pink', length));
    expect(value).toBeLessThan(-2.2);
    expect(value).toBeGreaterThan(-3.8);
  });

  it('brown noise falls by about 6 dB per octave', () => {
    const value = slope(noise('brown', length));
    expect(value).toBeLessThan(-5.2);
    expect(value).toBeGreaterThan(-6.8);
  });

  it('white noise samples are uncorrelated; brown noise is smooth', () => {
    const lagOne = (samples: Float32Array) => {
      let num = 0;
      let den = 0;
      for (let i = 1; i < samples.length; i++) {
        num += (samples[i] ?? 0) * (samples[i - 1] ?? 0);
        den += (samples[i] ?? 0) ** 2;
      }
      return num / den;
    };
    expect(Math.abs(lagOne(noise('white', length)))).toBeLessThan(0.02);
    expect(lagOne(noise('brown', length))).toBeGreaterThan(0.99);
  });

  it('continues one signal across fills', () => {
    const whole = noise('pink', 1000, 3);
    const source = createNoise('pink', RATE, seededRandom(3));
    const first = new Float32Array(400);
    const second = new Float32Array(600);
    source.fill(first);
    source.fill(second);
    expect([...first, ...second]).toEqual([...whole]);
  });

  it('is the same for the same seed and differs for another', () => {
    expect(noise('brown', 64, 5)).toEqual(noise('brown', 64, 5));
    expect(noise('brown', 64, 5)).not.toEqual(noise('brown', 64, 6));
  });

  it('fills an empty array without failing', () => {
    expect(() =>
      createNoise('pink', RATE, seededRandom(1)).fill(new Float32Array(0)),
    ).not.toThrow();
  });

  it('keeps brown noise at the same level at 44.1 kHz', () => {
    const samples = new Float32Array(length);
    createNoise('brown', 44100, seededRandom(9)).fill(samples);
    expect(rms(samples)).toBeGreaterThan(TARGET_RMS * 0.8);
    expect(rms(samples)).toBeLessThan(TARGET_RMS * 1.2);
  });
});

describe('volumeGain', () => {
  it('maps 0 to 100 onto 0 to 1 and clamps outside it', () => {
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(50)).toBe(0.5);
    expect(volumeGain(100)).toBe(1);
    expect(volumeGain(140)).toBe(1);
    expect(volumeGain(-3)).toBe(0);
  });
});

describe('renderNoise', () => {
  const base = { color: 'pink', seconds: 2, sampleRate: RATE, stereo: false, volume: 100 } as const;

  it('makes exactly the requested length, mono or stereo', () => {
    expect(renderNoise(base, seededRandom(1)).map((c) => c.length)).toEqual([96000]);
    const stereo = renderNoise({ ...base, stereo: true, sampleRate: 44100 }, seededRandom(1));
    expect(stereo.map((c) => c.length)).toEqual([88200, 88200]);
    expect(stereo[0]).not.toEqual(stereo[1]);
  });

  it('scales by the volume', () => {
    const full = renderNoise(base, seededRandom(4))[0] ?? new Float32Array();
    const half = renderNoise({ ...base, volume: 50 }, seededRandom(4))[0] ?? new Float32Array();
    expect(half[100]).toBeCloseTo((full[100] ?? 0) / 2, 6);
    const silent = renderNoise({ ...base, volume: 0 }, seededRandom(4))[0] ?? new Float32Array();
    expect(rms(silent)).toBe(0);
  });

  it('round-trips through a 16-bit WAV', () => {
    const channels = renderNoise({ ...base, seconds: 1, stereo: true }, seededRandom(2));
    const decoded = decodeWav(encodeWav(channels, RATE, { bitDepth: '16' }));
    expect(decoded?.sampleRate).toBe(RATE);
    expect(decoded?.channels).toHaveLength(2);
    expect(decoded?.channels[0]?.length).toBe(RATE);
    expect(decoded?.channels[1]?.[500]).toBeCloseTo(channels[1]?.[500] ?? 0, 3);
  });

  it('handles the longest file, ten minutes', () => {
    const [channel] = renderNoise(
      { ...base, color: 'white', seconds: 600, sampleRate: 44100 },
      seededRandom(8),
    );
    expect(channel?.length).toBe(600 * 44100);
  });

  it.each([0, -1, 1.5, 601, Number.NaN])('refuses a length of %s seconds', (seconds) => {
    expect(() => renderNoise({ ...base, seconds }, seededRandom(1))).toThrow(
      'Choose a file length from 1 to 600 seconds.',
    );
  });

  it('refuses an unsupported sample rate or volume', () => {
    expect(() => checkRequest({ ...base, sampleRate: 22050 })).toThrow(
      'Choose a sample rate of 44.1 or 48 kHz.',
    );
    expect(() => checkRequest({ ...base, volume: 101 })).toThrow('Choose a volume from 0 to 100%.');
    expect(() => checkRequest({ ...base, volume: Number.NaN })).toThrow(
      'Choose a volume from 0 to 100%.',
    );
  });
});

describe('loopingNoise', () => {
  it('has the loop length and joins its end to its start without a step', () => {
    const loop = loopingNoise('brown', RATE, seededRandom(11), 2, 0.1);
    expect(loop.length).toBe(96000);
    // The sample after the last is (almost entirely) the signal's own next sample.
    const reference = new Float32Array(96000 + 4800);
    createNoise('brown', RATE, seededRandom(11)).fill(reference);
    expect(loop[0]).toBeCloseTo(reference[96000] ?? 0, 3);
    let largestStep = 0;
    for (let i = 1; i < loop.length; i++) {
      largestStep = Math.max(largestStep, Math.abs((loop[i] ?? 0) - (loop[i - 1] ?? 0)));
    }
    expect(Math.abs((loop[0] ?? 0) - (loop[loop.length - 1] ?? 0))).toBeLessThanOrEqual(
      largestStep * 1.5,
    );
  });

  it('keeps its level through the crossfade', () => {
    const loop = loopingNoise('white', RATE, seededRandom(12), 4, 1);
    expect(rms(loop.subarray(0, RATE))).toBeCloseTo(rms(loop.subarray(RATE * 2)), 2);
  });

  it('copes with a seam longer than the loop', () => {
    expect(loopingNoise('pink', RATE, seededRandom(1), 0.01, 1)).toHaveLength(480);
  });
});

describe('exportName', () => {
  it('names the color and the length', () => {
    expect(exportName('pink', 60)).toBe('pink-noise-60s.wav');
  });
});
