import { describe, expect, it } from 'vitest';
import { chainOutputShape, runChain } from '@/engines/audio-effects';
import {
  CEILING_DB,
  describePitch,
  describeResult,
  outputName,
  previewCaption,
  reverbFor,
  semitonesLower,
  slowedChain,
} from './logic';

const RATE = 22_050;

const tone = (frequency: number, seconds: number, amplitude = 0.5) =>
  Float32Array.from(
    { length: Math.round(RATE * seconds) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE),
  );

function frequencyOf(channel: Float32Array, from: number, to: number): number {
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

describe('slowedChain', () => {
  it('slows, adds reverb, then limits', () => {
    expect(slowedChain({ speed: 0.8, size: 50, mix: 30 })).toEqual([
      { effect: 'speed', params: { factor: 0.8 } },
      {
        effect: 'reverb',
        params: { size: 0.5, decay: 3.6, damping: 0.45, mix: 0.3, preDelay: 0.03, seed: 1 },
      },
      { effect: 'limit', params: { ceilingDb: CEILING_DB } },
    ]);
  });

  it('maps room size onto reverb time: 1.2 s for the smallest room, 6 s for the largest', () => {
    expect(reverbFor(0, 35).decay).toBe(1.2);
    expect(reverbFor(100, 35).decay).toBe(6);
    expect(reverbFor(100, 35).preDelay).toBe(0.05);
    expect(reverbFor(60, 100).mix).toBe(1);
  });

  it('leaves out what would change nothing, and refuses a chain that changes nothing', () => {
    expect(slowedChain({ speed: 1, size: 50, mix: 30 }).map((step) => step.effect)).toEqual([
      'reverb',
      'limit',
    ]);
    expect(slowedChain({ speed: 0.7, size: 50, mix: 0 }).map((step) => step.effect)).toEqual([
      'speed',
      'limit',
    ]);
    expect(() => slowedChain({ speed: 1, size: 50, mix: 0 })).toThrow(
      'At 1× with no reverb the song would come out unchanged.',
    );
  });

  it('refuses settings outside the controls', () => {
    for (const speed of [0.49, 1.01, 0, -1, Number.NaN]) {
      expect(() => slowedChain({ speed, size: 50, mix: 30 })).toThrow(
        'The speed must be between 0.5× and 1×.',
      );
    }
    for (const [size, mix] of [
      [-1, 30],
      [101, 30],
      [50, 30.5],
      [50, Number.NaN],
    ] as const) {
      expect(() => slowedChain({ speed: 0.8, size, mix })).toThrow(/whole numbers from 0 to 100/);
    }
  });
});

describe('the sound it makes', () => {
  it('lowers the pitch with the speed and lengthens the song by 1 / speed', () => {
    const input = { sampleRate: RATE, channels: [tone(440, 2)] };
    const chain = slowedChain({ speed: 0.8, size: 0, mix: 1 });
    const { audio, report } = runChain(input, chain);
    const tail = Math.round(1.21 * RATE); // reverb time 1.2 s plus 10 ms pre-delay
    expect(report.frames).toBe(Math.floor((2 * RATE) / 0.8) + tail);
    const slowed = audio.channels[0] as Float32Array;
    expect(frequencyOf(slowed, RATE / 2, 2 * RATE)).toBeCloseTo(440 * 0.8, 0);
    expect(semitonesLower(0.8)).toBeCloseTo(3.863, 3);
    expect(semitonesLower(0.5)).toBe(12);
  });

  it('keeps a loud song inside full scale, makes stereo, and has no NaN', () => {
    const loud = { sampleRate: RATE, channels: [tone(220, 1.5, 0.99), tone(330, 1.5, 0.99)] };
    const { audio, report } = runChain(loud, slowedChain({ speed: 0.5, size: 100, mix: 100 }));
    expect(audio.channels).toHaveLength(2);
    const ceiling = 10 ** (CEILING_DB / 20);
    for (const channel of audio.channels) {
      // One assertion per channel, not per sample: thousands of expect() calls are slow.
      expect(channel.every(Number.isFinite)).toBe(true);
      expect(channel.every((value) => Math.abs(value) <= ceiling + 1e-7)).toBe(true);
    }
    expect(report.outputPeak).toBeLessThanOrEqual(ceiling + 1e-7);
  });

  it('predicts the length and channels of the result exactly', () => {
    for (const [speed, size, mix] of [
      [0.5, 100, 100],
      [0.85, 60, 35],
      [1, 0, 20],
      [0.66, 30, 0],
    ] as const) {
      const chain = slowedChain({ speed, size, mix });
      const input = { sampleRate: RATE, channels: [tone(300, 0.7)] };
      const predicted = chainOutputShape(
        { frames: input.channels[0]?.length ?? 0, channels: 1 },
        RATE,
        chain,
      );
      const { audio } = runChain(input, chain);
      expect(audio.channels[0]?.length).toBe(predicted.frames);
      expect(audio.channels).toHaveLength(predicted.channels);
    }
  });

  it('gives silence for a silent song', () => {
    const { audio } = runChain(
      { sampleRate: RATE, channels: [new Float32Array(RATE)] },
      slowedChain({ speed: 0.7, size: 80, mix: 50 }),
    );
    for (const channel of audio.channels) expect(channel.every((v) => v === 0)).toBe(true);
  });
});

describe('words', () => {
  it('names the file', () => {
    expect(outputName('My Song (final).mp3')).toBe('My Song (final)-slowed-reverb.wav');
    expect(outputName('日本語の歌.flac')).toBe('日本語の歌-slowed-reverb.wav');
    expect(outputName('')).toBe('song-slowed-reverb.wav');
  });

  it('says how large the WAV is and how far the pitch falls', () => {
    // A 4-minute song at 0.8×: 5 minutes of 44.1 kHz 16-bit stereo, about 50.5 MB.
    expect(describeResult({ frames: 44_100 * 300, channels: 2 }, 44_100, '16')).toBe(
      'The result is a 16-bit stereo WAV file, 5:00 long, about 50.5 MB.',
    );
    expect(describeResult({ frames: 48_000, channels: 1 }, 48_000, '24')).toBe(
      'The result is a 24-bit mono WAV file, 0:01 long, about 141 KB.',
    );
    expect(describePitch(0.85)).toBe('At this speed the pitch is 2.8 semitones lower.');
    expect(describePitch(1)).toBeNull();
    expect(previewCaption(10, 200)).toMatch(/0:10 to 0:25 of the original/);
  });
});

describe('reviewer probes', () => {
  const ceiling = 10 ** (CEILING_DB / 20);

  it('tape-style: 0.8× gives 1.25 times the frames at the same rate, a fifth lower in frequency', () => {
    const input = { sampleRate: RATE, channels: [tone(500, 2)] };
    const { audio, report } = runChain(input, slowedChain({ speed: 0.8, size: 0, mix: 0 + 1 }));
    expect(report.sampleRate).toBe(RATE);
    const slowed = Math.floor((2 * RATE) / 0.8);
    expect(slowed).toBe(2.5 * RATE);
    // At 1% mix the reverb adds its tail (1.2 s plus 10 ms) after the slowed song.
    expect(report.frames).toBe(slowed + Math.round(1.21 * RATE));
    const left = audio.channels[0] as Float32Array;
    expect(frequencyOf(left, RATE / 2, 2 * RATE)).toBeCloseTo(400, 0);
    expect(semitonesLower(0.8)).toBeCloseTo(3.863, 3);
  });

  it('works at 8 kHz and 192 kHz, on a 5.1 file and a one-sample file', () => {
    for (const rate of [8000, 192_000]) {
      const input = {
        sampleRate: rate,
        channels: [Float32Array.from({ length: rate / 4 }, (_, i) => 0.9 * Math.sin(i / 7))],
      };
      const { audio, report } = runChain(input, slowedChain({ speed: 0.5, size: 100, mix: 100 }));
      expect(report.frames).toBe(rate / 2 + Math.round(6.05 * rate));
      for (const channel of audio.channels) expect(channel.every(Number.isFinite)).toBe(true);
      expect(report.outputPeak).toBeLessThanOrEqual(ceiling + 1e-7);
    }
    const silent = () => new Float32Array(RATE);
    const surround = {
      sampleRate: RATE,
      channels: [silent(), silent(), tone(220, 1), silent(), silent(), silent()],
    };
    expect(
      runChain(surround, slowedChain({ speed: 0.9, size: 50, mix: 0 })).report.outputPeak,
    ).toBeGreaterThan(0.3);
    const one = { sampleRate: RATE, channels: [Float32Array.of(1)] };
    const { audio } = runChain(one, slowedChain({ speed: 0.5, size: 50, mix: 50 }));
    for (const channel of audio.channels) expect(channel.every(Number.isFinite)).toBe(true);
  });

  it('refuses hostile settings in words', () => {
    for (const speed of [Number.NaN, 0, 0.49, 1.01, Number.POSITIVE_INFINITY]) {
      expect(() => slowedChain({ speed, size: 50, mix: 50 })).toThrow(/speed must be/);
    }
    for (const size of [Number.NaN, -1, 101, 2.5]) {
      expect(() => slowedChain({ speed: 0.8, size, mix: 50 })).toThrow(/whole numbers/);
    }
    expect(outputName('Ünïcødé — 曲.flac')).toBe('Ünïcødé — 曲-slowed-reverb.wav');
  });
});
