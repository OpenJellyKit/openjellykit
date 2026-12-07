import { describe, expect, it } from 'vitest';
import { decodeWav } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import {
  createSynth,
  cyclesAt,
  frequencyAt,
  synthesize,
  synthToWav,
  waveSample,
  type SynthSpec,
  type ToneSpec,
} from './index';

const sine = (frequency: number, extra: Partial<ToneSpec> = {}): ToneSpec => ({
  waveform: 'sine',
  frequency,
  gain: 1,
  ...extra,
});

const mono = (tones: ToneSpec[], seconds = 1, sampleRate = 48_000): SynthSpec => ({
  sampleRate,
  seconds,
  channels: [{ tones }],
  ramp: 0,
});

/** Upward zero crossings in a stretch of samples, per second. */
function crossingRate(data: Float32Array, from: number, to: number, rate: number): number {
  let count = 0;
  for (let index = from + 1; index < to; index += 1) {
    if ((data[index - 1] ?? 0) < 0 && (data[index] ?? 0) >= 0) count += 1;
  }
  return (count * rate) / (to - from);
}

const rmsOf = (data: Float32Array, from = 0, to = data.length) => {
  let sum = 0;
  for (let index = from; index < to; index += 1) sum += (data[index] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
};

describe('waveSample', () => {
  it('starts every shape at zero and rising, with known values at quarter cycles', () => {
    expect(waveSample('sine', 0.25, 0)).toBeCloseTo(1, 12);
    expect(waveSample('sine', 0.75, 0)).toBeCloseTo(-1, 12);
    expect(waveSample('triangle', 0, 0)).toBeCloseTo(0, 12);
    expect(waveSample('triangle', 0.25, 0)).toBeCloseTo(1, 12);
    expect(waveSample('triangle', 0.5, 0)).toBeCloseTo(0, 12);
    expect(waveSample('triangle', 0.75, 0)).toBeCloseTo(-1, 12);
    expect(waveSample('sawtooth', 0, 0.001)).toBeCloseTo(0, 12);
    expect(waveSample('sawtooth', 0.25, 0.001)).toBeCloseTo(0.5, 12);
    expect(waveSample('square', 0.25, 0.001)).toBe(1);
    expect(waveSample('square', 0.75, 0.001)).toBe(-1);
  });

  it('never leaves -1 to 1, even with the band-limiting corrections', () => {
    for (const waveform of ['sine', 'square', 'sawtooth', 'triangle'] as const) {
      for (let phase = 0; phase < 1; phase += 1 / 997) {
        const value = waveSample(waveform, phase, 0.2);
        expect(Math.abs(value)).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });
});

describe('cyclesAt and frequencyAt', () => {
  it('counts a steady tone’s cycles', () => {
    expect(cyclesAt(sine(440), 2, 10)).toBe(880);
    expect(frequencyAt(sine(440), 2, 10)).toBe(440);
  });

  it('integrates a linear glide: 100 to 300 Hz over 2 s is 400 cycles', () => {
    const tone = sine(100, { endFrequency: 300, curve: 'linear' });
    expect(cyclesAt(tone, 2, 2)).toBeCloseTo(400, 9);
    expect(frequencyAt(tone, 1, 2)).toBe(200);
  });

  it('integrates a logarithmic glide: one octave per second from 100 Hz', () => {
    const tone = sine(100, { endFrequency: 400, curve: 'log' });
    // ∫ 100·2^t dt from 0 to 2 = 100·(4 − 1)/ln 2.
    expect(cyclesAt(tone, 2, 2)).toBeCloseTo(300 / Math.LN2, 9);
    expect(frequencyAt(tone, 1, 2)).toBeCloseTo(200, 9);
    expect(frequencyAt(tone, 5, 2)).toBeCloseTo(400, 9);
  });

  it('glides downwards as well as upwards', () => {
    const tone = sine(1000, { endFrequency: 250 });
    expect(frequencyAt(tone, 1, 2)).toBeCloseTo(500, 9);
    expect(cyclesAt(tone, 2, 2)).toBeCloseTo((1000 * 2 * (0.25 - 1)) / Math.log(0.25), 9);
  });
});

describe('createSynth', () => {
  it('renders a 1 kHz sine with exact samples', () => {
    const { channels } = synthesize(mono([sine(1000)]));
    const data = channels[0] ?? new Float32Array();
    expect(data.length).toBe(48_000);
    expect(data[0]).toBe(0);
    expect(data[12]).toBeCloseTo(1, 6); // a quarter of a 48-sample cycle
    expect(data[36]).toBeCloseTo(-1, 6);
    expect(rmsOf(data)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(crossingRate(data, 0, data.length, 48_000)).toBeCloseTo(1000, -1);
  });

  it('gives square, sawtooth and triangle their textbook loudness', () => {
    const level = (waveform: ToneSpec['waveform']) =>
      rmsOf(
        synthesize(mono([{ waveform, frequency: 100, gain: 1 }]))?.channels[0] ??
          new Float32Array(),
      );
    expect(level('square')).toBeCloseTo(1, 1);
    expect(level('sawtooth')).toBeCloseTo(1 / Math.sqrt(3), 2);
    expect(level('triangle')).toBeCloseTo(1 / Math.sqrt(3), 2);
  });

  it('applies the level and a click-free ramp at both ends', () => {
    const spec: SynthSpec = { ...mono([sine(1000, { gain: 0.5 })]), ramp: 0.01 };
    const data = synthesize(spec).channels[0] ?? new Float32Array();
    expect(Math.abs(data[1] ?? 1)).toBeLessThan(0.001);
    expect(Math.abs(data[data.length - 1] ?? 1)).toBeLessThan(0.001);
    expect(Math.max(...data)).toBeCloseTo(0.5, 3);
  });

  it('gives the same samples however the sound is split into pieces', () => {
    const spec: SynthSpec = {
      sampleRate: 44_100,
      seconds: 0.5,
      channels: [
        { tones: [sine(220, { endFrequency: 880 })], noise: { color: 'pink', gain: 0.1 } },
        { tones: [{ waveform: 'square', frequency: 330, gain: 0.3, start: 0.1, end: 0.3 }] },
      ],
    };
    const whole = synthesize(spec).channels;
    const synth = createSynth(spec);
    const pieces: Float32Array[][] = [];
    for (const size of [1, 7, 1000, 4096, 100_000]) pieces.push(synth.next(size));
    expect(synth.position).toBe(synth.frames);
    expect(synth.next(10)[0]?.length).toBe(0);
    for (const channel of [0, 1]) {
      const joined = new Float32Array(synth.frames);
      let offset = 0;
      for (const piece of pieces) {
        joined.set(piece[channel] ?? new Float32Array(), offset);
        offset += piece[channel]?.length ?? 0;
      }
      expect(joined).toEqual(whole[channel]);
    }
  });

  it('keeps a tone silent outside its window', () => {
    const spec = mono([sine(500, { start: 0.25, end: 0.5 })]);
    const data = synthesize(spec).channels[0] ?? new Float32Array();
    expect(rmsOf(data, 0, 12_000)).toBe(0);
    expect(rmsOf(data, 24_000, 48_000)).toBe(0);
    expect(rmsOf(data, 12_000, 24_000)).toBeCloseTo(Math.SQRT1_2, 3);
  });

  it('glides between the frequencies it is given', () => {
    const spec = mono([sine(200, { endFrequency: 2000, curve: 'linear' })], 2);
    const data = synthesize(spec).channels[0] ?? new Float32Array();
    // Around 0.5 s the frequency is 200 + 1800 × 0.25 = 650 Hz.
    expect(crossingRate(data, 21_600, 26_400, 48_000)).toBeGreaterThan(620);
    expect(crossingRate(data, 21_600, 26_400, 48_000)).toBeLessThan(680);
  });

  it('makes noise that is repeatable, in range and of the right colour', () => {
    for (const color of ['white', 'pink', 'brown'] as const) {
      const spec: SynthSpec = {
        sampleRate: 48_000,
        seconds: 1,
        channels: [{ tones: [], noise: { color, gain: 1 } }],
        ramp: 0,
      };
      const first = synthesize(spec).channels[0] ?? new Float32Array();
      const again = synthesize(spec).channels[0] ?? new Float32Array();
      expect(first).toEqual(again);
      expect(Math.max(...first.map(Math.abs))).toBeLessThanOrEqual(1);
      expect(rmsOf(first)).toBeGreaterThan(0.05);
      const other = synthesize({ ...spec, seed: 99 }).channels[0] ?? new Float32Array();
      expect(other).not.toEqual(first);
    }
    // Neighbouring samples of white noise are unrelated; of brown, nearly equal.
    const correlation = (color: 'white' | 'brown') => {
      const data =
        synthesize({
          sampleRate: 48_000,
          seconds: 1,
          channels: [{ tones: [], noise: { color, gain: 1 } }],
          ramp: 0,
        }).channels[0] ?? new Float32Array();
      let product = 0;
      let square = 0;
      for (let index = 1; index < data.length; index += 1) {
        product += (data[index] ?? 0) * (data[index - 1] ?? 0);
        square += (data[index] ?? 0) ** 2;
      }
      return product / square;
    };
    expect(Math.abs(correlation('white'))).toBeLessThan(0.02);
    expect(correlation('brown')).toBeGreaterThan(0.9);
  });

  it('refuses what cannot be made, saying why', () => {
    const attempt = (spec: SynthSpec) => () => createSynth(spec);
    expect(attempt(mono([sine(24_000)]))).toThrow(
      '24,000 Hz is too high for a 48,000 Hz sample rate, which holds frequencies up to 24,000 Hz.',
    );
    expect(attempt(mono([sine(100, { endFrequency: 30_000 })]))).toThrow(ToolError);
    expect(attempt(mono([sine(0.5)]))).toThrow('Each frequency must be at least 1 Hz.');
    expect(attempt(mono([sine(Number.NaN)]))).toThrow('Each frequency must be at least 1 Hz.');
    expect(attempt(mono([sine(440)], 0))).toThrow(
      'The length must be more than 0 seconds and at most 10 minutes.',
    );
    expect(attempt(mono([sine(440)], 601))).toThrow(ToolError);
    expect(attempt(mono([sine(440)], 1, 4000))).toThrow(
      'The sample rate must be between 8,000 and 192,000 Hz.',
    );
    expect(attempt(mono([sine(440, { gain: 1.5 })]))).toThrow(
      'Each level must be a number between 0 and 1.',
    );
    expect(attempt(mono([sine(440, { start: 0.5, end: 0.5 })]))).toThrow(
      'Each tone must end after it starts, within the length of the sound.',
    );
    expect(attempt(mono([sine(440, { end: 2 })]))).toThrow(ToolError);
    expect(attempt({ sampleRate: 48_000, seconds: 1, channels: [] })).toThrow(
      'A sound needs between 1 and 8 channels.',
    );
    expect(attempt(mono(Array.from({ length: 1025 }, () => sine(440))))).toThrow(
      'A sound can hold at most 1024 tones.',
    );
  });
});

describe('synthToWav', () => {
  it('writes a WAV that reads back as the same sound', () => {
    const spec: SynthSpec = {
      sampleRate: 44_100,
      seconds: 1.5,
      channels: [{ tones: [sine(440, { gain: 0.5 })] }, { tones: [sine(660, { gain: 0.25 })] }],
    };
    for (const bitDepth of ['16', '24', '32f'] as const) {
      const wav = synthToWav(spec, { bitDepth });
      const decoded = decodeWav(wav);
      expect(decoded?.sampleRate).toBe(44_100);
      expect(decoded?.channels.length).toBe(2);
      expect(decoded?.channels[0]?.length).toBe(66_150);
      const expected = synthesize(spec).channels;
      const tolerance = bitDepth === '16' ? 1e-4 : 1e-6;
      for (const index of [0, 100, 30_000, 66_149]) {
        expect(
          Math.abs((decoded?.channels[1]?.[index] ?? 9) - (expected[1]?.[index] ?? 0)),
        ).toBeLessThan(tolerance);
      }
    }
  });

  it('handles a long sound in pieces without holding it as floats', () => {
    const spec = mono([sine(1000, { gain: 0.1 })], 600, 8000);
    const wav = synthToWav(spec, { bitDepth: '16' });
    expect(wav.length).toBe(44 + 600 * 8000 * 2);
  });
});

describe('AudioContext lifecycle', () => {
  it('returns null from probeOutput and throws ToolError from playSynth when AudioContext throws', async () => {
    const { vi } = await import('vitest');
    const { playSynth, probeOutput } = await import('./index');
    const { s } = await import('./strings');
    vi.stubGlobal(
      'AudioContext',
      class ThrowingContext {
        constructor() {
          throw new DOMException('Hardware limit reached', 'NotSupportedError');
        }
      },
    );
    try {
      expect(probeOutput()).toBeNull();
      expect(() => playSynth(mono([sine(440)]))).toThrow(new ToolError(s.noPlayback));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
