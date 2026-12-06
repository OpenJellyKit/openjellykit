import { describe, expect, it } from 'vitest';
import { chainOutputShape, runChain } from '@/engines/audio-effects';
import type { Options } from './options';
import {
  CEILING_DB,
  describeResult,
  outputName,
  previewCaption,
  roomReverb,
  rotationChain,
} from './logic';

const RATE = 8000;

const steady = (seconds: number, channels = 1, value = 0.5) => ({
  sampleRate: RATE,
  channels: Array.from({ length: channels }, () =>
    new Float32Array(Math.round(seconds * RATE)).fill(value),
  ),
});

describe('rotationChain', () => {
  it('rotates, adds a room, then limits', () => {
    expect(rotationChain({ period: 8, direction: 'clockwise', room: 50 })).toEqual([
      { effect: 'rotate', params: { period: 8, direction: 'clockwise' } },
      {
        effect: 'reverb',
        params: { size: 0.5, decay: 1.8, damping: 0.5, mix: 0.25, preDelay: 0.015, seed: 1 },
      },
      { effect: 'limit', params: { ceilingDb: CEILING_DB } },
    ]);
    expect(
      rotationChain({ period: 4, direction: 'counterclockwise', room: 0 }).map(
        (step) => step.effect,
      ),
    ).toEqual(['rotate', 'limit']);
  });

  it('maps the room from none to a long, wet reverb', () => {
    expect(roomReverb(1).decay).toBeCloseTo(0.624, 6);
    expect(roomReverb(100)).toMatchObject({ size: 0.7, decay: 3, mix: 0.4 });
  });

  it('refuses settings outside the controls', () => {
    for (const period of [1.5, 31, 0, Number.NaN]) {
      expect(() => rotationChain({ period, direction: 'clockwise', room: 30 })).toThrow(
        'One turn must take between 2 and 30 seconds.',
      );
    }
    expect(() =>
      rotationChain({ period: 8, direction: 'up' as Options['direction'], room: 30 }),
    ).toThrow('Choose clockwise or counterclockwise.');
    for (const room of [-1, 101, 2.5]) {
      expect(() => rotationChain({ period: 8, direction: 'clockwise', room })).toThrow(
        'The room must be a whole number from 0 to 100.',
      );
    }
  });
});

describe('the sound it makes', () => {
  it('goes front, right, behind, left in one turn, clockwise', () => {
    const { audio } = runChain(
      steady(4),
      rotationChain({ period: 4, direction: 'clockwise', room: 0 }),
    );
    const [left, right] = audio.channels as [Float32Array, Float32Array];
    expect(left[RATE]).toBeCloseTo(0, 4); // after a quarter turn: to the right
    expect(right[RATE]).toBeCloseTo(0.5, 4);
    expect(left[3 * RATE]).toBeCloseTo(0.5, 4); // three quarters: to the left
    expect(right[3 * RATE]).toBeCloseTo(0, 4);
    // Behind is quieter than in front.
    expect((left[2 * RATE] ?? 0) + (right[2 * RATE] ?? 0)).toBeLessThan(
      (left[0] ?? 0) + (right[0] ?? 0),
    );
  });

  it('makes stereo from mono or stereo, as long as the input plus the room', () => {
    for (const channels of [1, 2]) {
      for (const room of [0, 40, 100]) {
        const chain = rotationChain({ period: 6, direction: 'clockwise', room });
        const input = steady(1.5, channels, 0.3);
        const predicted = chainOutputShape({ frames: 1.5 * RATE, channels }, RATE, chain);
        const { audio } = runChain(input, chain);
        expect(audio.channels).toHaveLength(2);
        expect(predicted.channels).toBe(2);
        expect(audio.channels[0]?.length).toBe(predicted.frames);
        const reverbTime = room > 0 ? roomReverb(room).decay + 0.015 : 0;
        expect(predicted.frames).toBe(1.5 * RATE + Math.round(reverbTime * RATE));
      }
    }
  });

  it('keeps a loud song inside full scale with no NaN, and silence silent', () => {
    const loud = {
      sampleRate: RATE,
      channels: [0, 1].map((c) =>
        Float32Array.from({ length: 2 * RATE }, (_, i) => 0.99 * Math.sin((i * (c + 1)) / 7)),
      ),
    };
    const { audio } = runChain(
      loud,
      rotationChain({ period: 2, direction: 'clockwise', room: 100 }),
    );
    const ceiling = 10 ** (CEILING_DB / 20);
    for (const channel of audio.channels) {
      // One assertion per channel, not per sample: thousands of expect() calls are slow.
      expect(channel.every(Number.isFinite)).toBe(true);
      expect(channel.every((value) => Math.abs(value) <= ceiling + 1e-7)).toBe(true);
    }
    const silent = runChain(
      steady(1, 2, 0),
      rotationChain({ period: 8, direction: 'clockwise', room: 60 }),
    );
    for (const channel of silent.audio.channels) expect(channel.every((v) => v === 0)).toBe(true);
  });
});

describe('words', () => {
  it('names the file', () => {
    expect(outputName('track 01.mp3')).toBe('track 01-8d.wav');
    expect(outputName('Ça va 🎧.m4a')).toBe('Ça va 🎧-8d.wav');
    expect(outputName('')).toBe('song-8d.wav');
  });

  it('says how large the WAV is', () => {
    expect(describeResult({ frames: 44_100 * 210, channels: 2 }, 44_100, '16')).toBe(
      'The result is a 16-bit stereo WAV file, 3:30 long, about 35.3 MB.',
    );
    expect(previewCaption(0, 5)).toMatch(/0:00 to 0:05/);
  });
});

describe('reviewer probes', () => {
  const ceiling = 10 ** (CEILING_DB / 20);

  it('the pan law at 0, a quarter, a half and three quarters of a turn', () => {
    // Equal power: cos and sin of (sin(angle) + 1) · π/4. Behind, the level is 0.75.
    const { audio } = runChain(
      steady(8),
      rotationChain({ period: 8, direction: 'counterclockwise', room: 0 }),
    );
    const [left, right] = audio.channels as [Float32Array, Float32Array];
    expect(left[0]).toBeCloseTo(0.5 * Math.SQRT1_2, 5);
    expect(right[0]).toBeCloseTo(0.5 * Math.SQRT1_2, 5);
    // Counterclockwise: a quarter turn is to the left.
    expect(left[2 * RATE]).toBeCloseTo(0.5, 4);
    expect(right[2 * RATE]).toBeCloseTo(0, 4);
    // Half a turn: straight behind, centred, at 75% (a steady signal is unchanged by the dulling).
    expect(left[4 * RATE]).toBeCloseTo(0.75 * 0.5 * Math.SQRT1_2, 3);
    expect(right[4 * RATE]).toBeCloseTo(0.75 * 0.5 * Math.SQRT1_2, 3);
    expect(left[6 * RATE]).toBeCloseTo(0, 4);
    expect(right[6 * RATE]).toBeCloseTo(0.5, 4);
  });

  it('mono in, stereo out, at 8 kHz and 192 kHz, from 5.1 and from one sample', () => {
    for (const rate of [8000, 192_000]) {
      const input = { sampleRate: rate, channels: [new Float32Array(rate / 2).fill(0.95)] };
      const { audio, report } = runChain(
        input,
        rotationChain({ period: 2, direction: 'clockwise', room: 100 }),
      );
      expect(audio.channels).toHaveLength(2);
      expect(report.frames).toBe(rate / 2 + Math.round(3.015 * rate));
      for (const channel of audio.channels) expect(channel.every(Number.isFinite)).toBe(true);
      expect(report.outputPeak).toBeLessThanOrEqual(ceiling + 1e-7);
    }
    const silent = () => new Float32Array(RATE);
    const surround = {
      sampleRate: RATE,
      channels: [
        silent(),
        silent(),
        new Float32Array(RATE).fill(0.5),
        silent(),
        silent(),
        silent(),
      ],
    };
    const moved = runChain(surround, rotationChain({ period: 4, direction: 'clockwise', room: 0 }));
    expect(moved.report.outputPeak).toBeGreaterThan(0.2);
    const one = runChain(
      { sampleRate: RATE, channels: [Float32Array.of(0.5)] },
      rotationChain({ period: 4, direction: 'clockwise', room: 50 }),
    );
    expect(one.audio.channels).toHaveLength(2);
  });

  it('refuses hostile settings in words', () => {
    const base: Pick<Options, 'period' | 'direction' | 'room'> = {
      period: 8,
      direction: 'clockwise',
      room: 30,
    };
    for (const period of [Number.NaN, 1.99, 30.01, Number.POSITIVE_INFINITY]) {
      expect(() => rotationChain({ ...base, period })).toThrow(/between 2 and 30/);
    }
    expect(() => rotationChain({ ...base, direction: 'up' as Options['direction'] })).toThrow(
      /clockwise or counterclockwise/,
    );
    expect(() => rotationChain({ ...base, room: 0.5 })).toThrow(/whole number/);
    expect(outputName('Ünïcødé 曲 🎧.m4a')).toBe('Ünïcødé 曲 🎧-8d.wav');
  });
});
