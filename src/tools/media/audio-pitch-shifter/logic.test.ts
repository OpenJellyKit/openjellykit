import { describe, expect, it } from 'vitest';
import { decodeWav, render } from '@/engines/audio-buffer';
import { outputName, plan, totalShift } from './logic';

const RATE = 22_050;

const tone = (frequency: number, seconds: number) =>
  Float32Array.from(
    { length: Math.round(RATE * seconds) },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / RATE),
  );

/** The frequency of a pure tone from interpolated upward zero crossings over the middle 80%. */
function frequencyOf(channel: Float32Array): number {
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
  return (count * RATE) / (last - first);
}

describe('totalShift', () => {
  it('adds cents to semitones', () => {
    expect(totalShift({ semitones: 2, cents: 0 })).toBe(2);
    expect(totalShift({ semitones: 2, cents: -50 })).toBe(1.5);
    expect(totalShift({ semitones: -12, cents: -100 })).toBe(-13);
    expect(totalShift({ semitones: 0, cents: 7 })).toBe(0.07);
  });

  it('refuses values the fields cannot produce', () => {
    for (const semitones of [13, -13, 1.5, Number.NaN]) {
      expect(() => totalShift({ semitones, cents: 0 })).toThrow(
        'Semitones must be a whole number from -12 to +12.',
      );
    }
    for (const cents of [101, -101, 0.5, Number.NaN]) {
      expect(() => totalShift({ semitones: 0, cents })).toThrow(
        'Cents must be a whole number from -100 to +100.',
      );
    }
  });
});

describe('plan', () => {
  it('maps the options to a pitch step', () => {
    expect(plan({ semitones: 2, cents: 0, bitDepth: '16' })).toEqual({
      ops: [{ op: 'pitch', semitones: 2 }],
      output: { bitDepth: '16' },
    });
    expect(plan({ semitones: 0, cents: -30, bitDepth: '24' }).ops).toEqual([
      { op: 'pitch', semitones: -0.3 },
    ]);
  });

  it('refuses a shift of zero, including one where cents cancel semitones', () => {
    for (const [semitones, cents] of [
      [0, 0],
      [1, -100],
      [-1, 100],
    ] as const) {
      expect(() => plan({ semitones, cents, bitDepth: '16' })).toThrow(
        'Choose a shift other than zero.',
      );
    }
  });
});

describe('the rendered result', () => {
  it.each([
    [12, 0, 880],
    [-12, 0, 220],
    [3, 0, 523.25],
    [0, 50, 452.89],
    [-2, -50, 382.52],
  ])('%s semitones %s cents moves 440 Hz to %s Hz at the same length', (semitones, cents, hz) => {
    const { ops, output } = plan({ semitones, cents, bitDepth: '32f' });
    const input = tone(440, 1.5);
    const { wav, report } = render({ sampleRate: RATE, channels: [input] }, ops, output);
    const channel = decodeWav(wav)?.channels[0] ?? new Float32Array(0);
    expect(channel.length).toBe(input.length);
    expect(report.sampleRate).toBe(RATE);
    expect(frequencyOf(channel) / hz).toBeCloseTo(1, 2);
  });
});

describe('outputName', () => {
  it('names the file after the input and the shift', () => {
    expect(outputName('song.mp3', 2)).toBe('song-pitch+2.wav');
    expect(outputName('song.mp3', -1.25)).toBe('song-pitch-1.25.wav');
    expect(outputName('日本の歌 🎤.m4a', 0.07)).toBe('日本の歌 🎤-pitch+0.07.wav');
    expect(outputName('', -13)).toBe('audio-pitch-13.wav');
  });
});
