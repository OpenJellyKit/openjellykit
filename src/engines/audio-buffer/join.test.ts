import { describe, expect, it } from 'vitest';
import { decodeWav, joinClips, renderJoin, type AudioData } from './index';

const clip = (sampleRate: number, ...channels: number[][]): AudioData => ({
  sampleRate,
  channels: channels.map((values) => Float32Array.from(values)),
});

const values = (channel: Float32Array | undefined) => Array.from(channel ?? []);

describe('joinClips', () => {
  it('joins end to end in the order given', () => {
    const out = joinClips([clip(4, [1, 2]), clip(4, [3]), clip(4, [4, 5])], { kind: 'none' });
    expect(values(out.channels[0])).toEqual([1, 2, 3, 4, 5]);
    const reversed = joinClips([clip(4, [4, 5]), clip(4, [1, 2])], { kind: 'none' });
    expect(values(reversed.channels[0])).toEqual([4, 5, 1, 2]);
  });

  it('puts silence between clips for a gap, not before or after', () => {
    const out = joinClips([clip(4, [1, 1]), clip(4, [2])], { kind: 'gap', seconds: 0.5 });
    expect(values(out.channels[0])).toEqual([1, 1, 0, 0, 2]);
  });

  it('overlaps clips on an equal-power curve for a crossfade', () => {
    const a = new Array(100).fill(1) as number[];
    const b = new Array(100).fill(1) as number[];
    const out = joinClips([clip(100, a), clip(100, b)], { kind: 'crossfade', seconds: 0.2 });
    const channel = out.channels[0];
    expect(channel?.length).toBe(180);
    expect(channel?.[79]).toBe(1);
    // Mid-fade both are at cos 45° = sin 45°, which sum to √2 for identical material.
    expect(channel?.[90]).toBeCloseTo(Math.SQRT2, 1);
    expect(channel?.[100]).toBe(1);
  });

  it('never overlaps more than half of a short clip', () => {
    const out = joinClips([clip(10, [1, 1, 1, 1]), clip(10, [1, 1, 1, 1, 1, 1])], {
      kind: 'crossfade',
      seconds: 5,
    });
    expect(out.channels[0]?.length).toBe(8);
  });

  it('resamples to the highest rate, or the one asked for', () => {
    const low = clip(8000, new Array(800).fill(0.5) as number[]);
    const high = clip(16_000, new Array(1600).fill(0.5) as number[]);
    const out = joinClips([low, high], { kind: 'none' });
    expect(out.sampleRate).toBe(16_000);
    expect(out.channels[0]?.length).toBe(3200);
    expect(out.channels[0]?.[400]).toBeCloseTo(0.5, 3);
    expect(joinClips([low, high], { kind: 'none' }, 8000).channels[0]?.length).toBe(1600);
  });

  it('plays a mono clip in both ears beside a stereo one', () => {
    const out = joinClips([clip(4, [1]), clip(4, [2], [3])], { kind: 'none' });
    expect(out.channels).toHaveLength(2);
    expect(values(out.channels[0])).toEqual([1, 2]);
    expect(values(out.channels[1])).toEqual([1, 3]);
  });

  it('joins a single clip and empty clips', () => {
    expect(values(joinClips([clip(4, [1, 2])], { kind: 'gap', seconds: 1 }).channels[0])).toEqual([
      1, 2,
    ]);
    const out = joinClips([clip(4, []), clip(4, [7])], { kind: 'crossfade', seconds: 1 });
    expect(values(out.channels[0])).toEqual([7]);
  });

  it('refuses nothing to join and a transition out of range', () => {
    expect(() => joinClips([], { kind: 'none' })).toThrow('There is no audio to join.');
    for (const seconds of [-1, 11, Number.NaN]) {
      expect(() => joinClips([clip(4, [1])], { kind: 'gap', seconds })).toThrow(
        'A gap or crossfade must be between 0 and 10 seconds.',
      );
    }
  });
});

describe('renderJoin', () => {
  it('encodes the joined audio and reports on it', () => {
    const { wav, report } = renderJoin(
      [clip(8000, [0.5, -0.25]), clip(8000, [0.75])],
      { kind: 'none' },
      { bitDepth: '32f' },
    );
    expect(report).toMatchObject({ sampleRate: 8000, channels: 1, inputPeak: 0.75 });
    expect(values(decodeWav(wav)?.channels[0])).toEqual([0.5, -0.25, 0.75]);
  });
});
