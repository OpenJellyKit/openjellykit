import { describe, expect, it } from 'vitest';
import {
  FLOOR_DB,
  averageSpectrum,
  dominantFrequency,
  fft,
  noteOf,
  reducePeaks,
  spectrogram,
  waveformPeaks,
  windowCoefficients,
} from './index';

const sineWave = (frequency: number, seconds: number, rate: number, amplitude = 1) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, index) => amplitude * Math.sin((2 * Math.PI * frequency * index) / rate),
  );

describe('fft', () => {
  it('matches a direct discrete Fourier transform', () => {
    const size = 64;
    const input = Array.from(
      { length: size },
      (_, index) => Math.sin(index * 0.37) + (index % 5) / 7,
    );
    const re = Float64Array.from(input);
    const im = new Float64Array(size);
    fft(re, im);
    for (const k of [0, 1, 5, 31, 32, 63]) {
      let sumRe = 0;
      let sumIm = 0;
      input.forEach((value, n) => {
        sumRe += value * Math.cos((2 * Math.PI * k * n) / size);
        sumIm -= value * Math.sin((2 * Math.PI * k * n) / size);
      });
      expect(re[k]).toBeCloseTo(sumRe, 9);
      expect(im[k]).toBeCloseTo(sumIm, 9);
    }
  });

  it('turns an impulse into a flat spectrum and refuses other lengths', () => {
    const re = new Float64Array(8);
    re[0] = 1;
    const im = new Float64Array(8);
    fft(re, im);
    expect([...re]).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow(RangeError);
    expect(() => fft(new Float64Array(8), new Float64Array(4))).toThrow(RangeError);
  });
});

describe('windowCoefficients', () => {
  it('has the textbook shapes', () => {
    const hann = windowCoefficients('hann', 5);
    expect([...hann].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(windowCoefficients('hamming', 5)[0]).toBeCloseTo(0.08, 12);
    expect(windowCoefficients('blackman', 5)[2]).toBeCloseTo(1, 12);
  });
});

describe('spectrogram', () => {
  it('puts a full-scale sine centred on a bin at 0 dB, in the right bin, in every column', () => {
    const rate = 48_000;
    // 1500 Hz is bin 64 of a 2048-point window at 48 kHz.
    const result = spectrogram(sineWave(1500, 1, rate), rate, { windowSize: 2048, columns: 10 });
    expect(result.bins).toBe(1025);
    expect(result.binHz).toBeCloseTo(23.4375, 9);
    expect(result.secondsPerColumn).toBeCloseTo(0.1, 9);
    for (let column = 1; column < 9; column += 1) {
      const slice = result.data.subarray(column * 1025, (column + 1) * 1025);
      const loudest = slice.indexOf(Math.max(...slice));
      expect(loudest).toBe(64);
      expect(slice[64]).toBeCloseTo(0, 1);
      expect(slice[300]).toBeLessThan(-60);
    }
  });

  it('real-packed FFT spectrum matches a full complex FFT at every bin including DC and Nyquist', () => {
    const size = 256;
    const rate = 8000;
    const samples = Float32Array.from(
      { length: size },
      (_, index) =>
        0.3 +
        0.4 * Math.sin((2 * Math.PI * 17 * index) / size + 0.5) +
        0.25 * Math.cos((2 * Math.PI * 73 * index) / size) +
        0.2 * (index % 2 === 0 ? 1 : -1),
    );
    const actual = averageSpectrum(samples, rate, { windowSize: size, window: 'hann' });
    const win = windowCoefficients('hann', size);
    let winSum = 0;
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let index = 0; index < size; index += 1) {
      const coeff = win[index] ?? 0;
      winSum += coeff;
      re[index] = (samples[index] ?? 0) * coeff;
    }
    fft(re, im);
    const half = size / 2;
    const invRef = 4 / (winSum * winSum);
    for (let bin = 0; bin <= half; bin += 1) {
      const magSq = (re[bin] ?? 0) ** 2 + (im[bin] ?? 0) ** 2;
      const expectedDb = Math.max(FLOOR_DB, 10 * Math.log10(Math.max(magSq * invRef, 1e-30)));
      expect(actual.db[bin]).toBeCloseTo(expectedDb, 4);
    }
  });

  it('reads silence and empty input as the floor, and clamps the column count', () => {
    const silent = spectrogram(new Float32Array(4096), 8000, { windowSize: 256, columns: 3 });
    expect(Math.max(...silent.data)).toBe(FLOOR_DB);
    const empty = spectrogram(new Float32Array(0), 8000, { windowSize: 256, columns: 0 });
    expect(empty.columns).toBe(1);
    expect(spectrogram(new Float32Array(10), 8000, { windowSize: 64, columns: 1e9 }).columns).toBe(
      8192,
    );
  });

  it('refuses a window that is not a power of two in range', () => {
    for (const windowSize of [32, 1000, 65_536]) {
      expect(() => spectrogram(new Float32Array(10), 8000, { windowSize, columns: 1 })).toThrow(
        RangeError,
      );
    }
  });
});

describe('averageSpectrum and dominantFrequency', () => {
  it('finds a 440 Hz tone to within a fraction of a hertz, between bins', () => {
    const rate = 44_100;
    const { db, binHz } = averageSpectrum(sineWave(440, 2, rate, 0.5), rate, { windowSize: 4096 });
    const found = dominantFrequency(db, binHz);
    expect(found?.frequency).toBeGreaterThan(439.5);
    expect(found?.frequency).toBeLessThan(440.5);
    // Half scale is about −6 dB; off-bin scalloping may lose up to 1.5 dB.
    expect(found?.levelDb).toBeGreaterThan(-7.6);
    expect(found?.levelDb).toBeLessThan(-5.5);
  });

  it('picks the louder of two tones and ignores rumble below the minimum', () => {
    const rate = 16_000;
    const a = sineWave(1000, 1, rate, 0.2);
    const b = sineWave(3000, 1, rate, 0.6);
    const hum = sineWave(10, 1, rate, 0.9);
    const mixed = a.map((value, index) => value + (b[index] ?? 0) + (hum[index] ?? 0));
    const { db, binHz } = averageSpectrum(mixed, rate, { windowSize: 2048 });
    expect(dominantFrequency(db, binHz)?.frequency).toBeCloseTo(3000, -1);
  });

  it('names nothing in silence, and copes with audio shorter than the window', () => {
    const { db, binHz } = averageSpectrum(new Float32Array(100), 8000, { windowSize: 1024 });
    expect(dominantFrequency(db, binHz)).toBeNull();
    const short = averageSpectrum(sineWave(1000, 0.01, 8000), 8000, { windowSize: 1024 });
    expect(dominantFrequency(short.db, short.binHz)?.frequency).toBeCloseTo(1000, -2);
  });
});

describe('noteOf', () => {
  it('names notes with octave and cents', () => {
    expect(noteOf(440)).toEqual({ name: 'A', octave: 4, cents: 0, midi: 69 });
    expect(noteOf(261.6256)).toMatchObject({ name: 'C', octave: 4, cents: 0, midi: 60 });
    expect(noteOf(27.5)).toMatchObject({ name: 'A', octave: 0, midi: 21 });
    expect(noteOf(4186.01)).toMatchObject({ name: 'C', octave: 8 });
    expect(noteOf(445)).toMatchObject({ name: 'A', cents: 20 });
    expect(noteOf(277.18)).toMatchObject({ name: 'C#', octave: 4 });
    expect(noteOf(8)).toMatchObject({ name: 'C', octave: -1 });
    expect(noteOf(432, 432)).toMatchObject({ name: 'A', cents: 0 });
  });

  it('returns null for no frequency', () => {
    expect(noteOf(0)).toBeNull();
    expect(noteOf(-5)).toBeNull();
    expect(noteOf(Number.NaN)).toBeNull();
    expect(noteOf(Infinity)).toBeNull();
  });
});

describe('waveformPeaks', () => {
  it('gives each bucket its lowest, highest and RMS value', () => {
    const channel = Float32Array.from([0, 1, -1, 0.5, 0.25, -0.25, 0, 0]);
    const peaks = waveformPeaks([channel], 4);
    expect([...peaks.max]).toEqual([1, 0.5, 0.25, 0]);
    expect([...peaks.min]).toEqual([0, -1, -0.25, 0]);
    expect(peaks.rms[0]).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('mixes channels by averaging, or reads one channel', () => {
    const left = Float32Array.from([1, 1]);
    const right = Float32Array.from([-1, 0]);
    expect([...waveformPeaks([left, right], 2).max]).toEqual([0, 0.5]);
    expect([...waveformPeaks([left, right], 1, 1).min]).toEqual([-1]);
    expect([...waveformPeaks([left, right], 1, 5).max]).toEqual([0]);
  });

  it('repeats samples when there are more buckets than samples, and handles nothing', () => {
    const peaks = waveformPeaks([Float32Array.from([0.5, -0.5])], 4);
    expect([...peaks.max]).toEqual([0.5, 0.5, -0.5, -0.5]);
    expect([...waveformPeaks([], 3).max]).toEqual([0, 0, 0]);
    expect(waveformPeaks([new Float32Array(10)], 0).max.length).toBe(1);
  });

  it('covers a long sound in one pass', () => {
    const long = sineWave(50, 60, 48_000, 0.8);
    const peaks = waveformPeaks([long], 1000);
    expect(Math.max(...peaks.max)).toBeCloseTo(0.8, 3);
    expect(Math.min(...peaks.min)).toBeCloseTo(-0.8, 3);
  });
});

describe('reducePeaks', () => {
  it('gives the same answer as measuring the samples at the coarser size', () => {
    const samples = Float32Array.from(
      { length: 6000 },
      (_, index) => Math.sin(index / 37) * (index % 11) * 0.09,
    );
    const direct = waveformPeaks([samples], 30);
    const reduced = reducePeaks(waveformPeaks([samples], 600), 30);
    expect([...reduced.max]).toEqual([...direct.max]);
    expect([...reduced.min]).toEqual([...direct.min]);
    reduced.rms.forEach((value, index) => expect(value).toBeCloseTo(direct.rms[index] ?? 0, 5));
  });

  it('repeats buckets when asked for more, and handles empty peaks', () => {
    const peaks = {
      min: Float32Array.from([-1, -0.5]),
      max: Float32Array.from([1, 0.5]),
      rms: Float32Array.from([0.7, 0.3]),
    };
    expect([...reducePeaks(peaks, 4).max]).toEqual([1, 1, 0.5, 0.5]);
    const empty = { min: new Float32Array(0), max: new Float32Array(0), rms: new Float32Array(0) };
    expect([...reducePeaks(empty, 2).max]).toEqual([0, 0]);
  });
});
