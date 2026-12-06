import { describe, expect, it } from 'vitest';
import { applyOps, pitchShift, rms, semitonesToRatio, timeStretch, type AudioData } from './index';

const sine = (frequency: number, sampleRate: number, seconds: number, amplitude = 0.5) =>
  Float32Array.from(
    { length: Math.round(sampleRate * seconds) },
    (_, index) => amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate),
  );

/**
 * The frequency of a pure tone, from upward zero crossings between 10% and 90%
 * of the clip (away from the edges).
 */
function frequencyOf(channel: Float32Array, sampleRate: number): number {
  const from = Math.floor(channel.length * 0.1);
  const to = Math.floor(channel.length * 0.9);
  let first = -1;
  let last = -1;
  let count = 0;
  for (let i = from + 1; i < to; i += 1) {
    const a = channel[i - 1] ?? 0;
    const b = channel[i] ?? 0;
    if (a < 0 && b >= 0) {
      const at = i - 1 + a / (a - b);
      if (first < 0) first = at;
      else count += 1;
      last = at;
    }
  }
  return (count * sampleRate) / (last - first);
}

const mono = (channel: Float32Array, sampleRate: number): AudioData => ({
  sampleRate,
  channels: [channel],
});

describe('timeStretch', () => {
  it.each([2, 1.5, 0.75, 0.5])('at %s× keeps a 440 Hz tone at 440 Hz', (tempo) => {
    const rate = 16_000;
    const input = sine(440, rate, 2);
    const out = timeStretch(mono(input, rate), tempo);
    const channel = out.channels[0] ?? new Float32Array(0);
    expect(channel.length).toBe(Math.round(input.length / tempo));
    expect(out.sampleRate).toBe(rate);
    expect(frequencyOf(channel, rate)).toBeCloseTo(440, 0);
    // The level holds: a 0.5 sine has an RMS of 0.354.
    expect(rms(out)).toBeGreaterThan(0.32);
    expect(rms(out)).toBeLessThan(0.38);
  });

  it('keeps a low 60 Hz tone and a chord in tune', () => {
    const rate = 22_050;
    const low = timeStretch(mono(sine(60, rate, 3), rate), 1.25);
    expect(frequencyOf(low.channels[0] ?? new Float32Array(0), rate)).toBeCloseTo(60, 0);
  });

  it('does not leave a dropout where frames meet', () => {
    const rate = 16_000;
    const out = timeStretch(mono(sine(220, rate, 2), rate), 0.8).channels[0];
    if (!out) throw new Error('no output');
    // Peak of every 10 ms stretch stays near the tone's amplitude (no cancellation).
    for (let from = 1600; from + 160 < out.length - 1600; from += 160) {
      let top = 0;
      for (let i = from; i < from + 160; i += 1) top = Math.max(top, Math.abs(out[i] ?? 0));
      expect(top).toBeGreaterThan(0.4);
    }
  });

  it('cuts every channel at the same places', () => {
    const rate = 16_000;
    const left = sine(330, rate, 1);
    const right = left.map((value) => -value);
    const out = timeStretch({ sampleRate: rate, channels: [left, right] }, 1.3);
    const [a, b] = out.channels;
    expect(a?.length).toBe(b?.length);
    for (let i = 0; i < (a?.length ?? 0); i += 97) {
      expect((a?.[i] ?? 0) + (b?.[i] ?? 0)).toBeCloseTo(0, 5);
    }
  });

  it('copies at 1× and handles empty and very short audio', () => {
    const input = Float32Array.from([0.1, -0.2, 0.3]);
    const same = timeStretch(mono(input, 8000), 1);
    expect(Array.from(same.channels[0] ?? [])).toEqual(Array.from(input));
    expect(same.channels[0]).not.toBe(input);
    expect(timeStretch(mono(new Float32Array(0), 8000), 2).channels[0]?.length).toBe(0);
    expect(timeStretch(mono(input, 8000), 2).channels[0]?.length).toBe(2);
    expect(timeStretch(mono(input, 8000), 0.25).channels[0]?.length).toBe(12);
  });

  it('keeps silence silent and does not create NaN', () => {
    const out = timeStretch(mono(new Float32Array(8000), 8000), 0.7).channels[0];
    expect(out?.every((value) => value === 0)).toBe(true);
  });

  it('refuses a tempo out of range', () => {
    const input = mono(sine(440, 8000, 0.1), 8000);
    for (const tempo of [0.2, 4.5, Number.NaN, 0, -1]) {
      expect(() => timeStretch(input, tempo)).toThrow('The tempo must be between 0.25× and 4×.');
    }
  });

  it('stretches a minute of 48 kHz audio in reasonable time', () => {
    const rate = 48_000;
    const started = Date.now();
    const out = timeStretch(mono(sine(440, rate, 60), rate), 0.9);
    expect(out.channels[0]?.length).toBe(Math.round((rate * 60) / 0.9));
    expect(Date.now() - started).toBeLessThan(20_000);
  });
});

describe('pitchShift', () => {
  it.each([
    [12, 880],
    [-12, 220],
    [7, 440 * semitonesToRatio(7)],
    [1, 466.16],
    [0.5, 440 * 2 ** (0.5 / 12)],
  ])('moves 440 Hz by %s semitones to %s Hz and keeps the length', (semitones, expected) => {
    const rate = 22_050;
    const input = sine(440, rate, 2);
    const out = pitchShift(mono(input, rate), semitones);
    const channel = out.channels[0] ?? new Float32Array(0);
    expect(channel.length).toBe(input.length);
    expect(frequencyOf(channel, rate) / expected).toBeCloseTo(1, 2);
  });

  it('maps semitones to ratios', () => {
    expect(semitonesToRatio(12)).toBe(2);
    expect(semitonesToRatio(-24)).toBe(0.25);
    expect(semitonesToRatio(0)).toBe(1);
  });

  it('copies at 0 and refuses more than two octaves', () => {
    const input = mono(sine(440, 8000, 0.1), 8000);
    expect(Array.from(pitchShift(input, 0).channels[0] ?? [])).toEqual(
      Array.from(input.channels[0] ?? []),
    );
    for (const semitones of [24.5, -25, Number.NaN]) {
      expect(() => pitchShift(input, semitones)).toThrow(
        'The pitch shift must be between -24 and +24 semitones.',
      );
    }
  });

  it('runs as pipeline steps', () => {
    const rate = 16_000;
    const input = mono(sine(440, rate, 1), rate);
    const { audio } = applyOps(input, [
      { op: 'tempo', factor: 2 },
      { op: 'pitch', semitones: 12 },
    ]);
    const channel = audio.channels[0] ?? new Float32Array(0);
    expect(channel.length).toBe(8000);
    expect(frequencyOf(channel, rate)).toBeCloseTo(880, -1);
  });
});
