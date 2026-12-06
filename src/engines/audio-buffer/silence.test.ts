import { describe, expect, it } from 'vitest';
import {
  dbToGain,
  findSilence,
  removeSilence,
  render,
  silenceCuts,
  type AudioData,
  type SilenceOptions,
} from './index';

const RATE = 8000;

/** Segments of [seconds, amplitude]: 0 is digital silence, otherwise a 200 Hz tone. */
function track(...segments: [number, number][]): Float32Array {
  const parts = segments.map(([seconds, amplitude]) =>
    Float32Array.from(
      { length: Math.round(seconds * RATE) },
      (_, i) => amplitude * Math.sin((2 * Math.PI * 200 * i) / RATE),
    ),
  );
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const mono = (channel: Float32Array): AudioData => ({ sampleRate: RATE, channels: [channel] });

const options = (extra: Partial<SilenceOptions> = {}): SilenceOptions => ({
  thresholdDb: -50,
  minSilence: 0.5,
  keep: 0.2,
  scope: 'all',
  ...extra,
});

const speech = () => track([0.5, 0], [1, 0.5], [1, 0], [1, 0.5], [0.5, 0]);

describe('findSilence', () => {
  it('finds the silent runs in frames', () => {
    expect(findSilence(mono(speech()), -50)).toEqual([
      { start: 0, end: 4000 },
      { start: 12_000, end: 20_000 },
      { start: 28_000, end: 32_000 },
    ]);
  });

  it('measures against the threshold, in dBFS RMS', () => {
    // A tone at amplitude 0.001 has an RMS of -63 dBFS.
    const quiet = mono(track([1, 0.5], [1, 0.001], [1, 0.5]));
    expect(findSilence(quiet, -50)).toEqual([{ start: 8000, end: 16_000 }]);
    expect(findSilence(quiet, -70)).toEqual([]);
    expect(20 * Math.log10(0.001 / Math.SQRT2)).toBeCloseTo(-63, 0);
    expect(dbToGain(-50)).toBeCloseTo(0.00316, 5);
  });

  it('calls a window silent only when every channel is', () => {
    const left = track([1, 0.5], [1, 0], [1, 0.5]);
    const right = track([3, 0.5]);
    expect(findSilence({ sampleRate: RATE, channels: [left, right] }, -50)).toEqual([]);
    expect(findSilence({ sampleRate: RATE, channels: [left, left] }, -50)).toHaveLength(1);
  });
});

describe('silenceCuts', () => {
  const runs = [
    { start: 0, end: 100 },
    { start: 500, end: 600 },
    { start: 800, end: 1000 },
  ];
  it('always cuts the edges, and with scope all the long pauses down to the kept length', () => {
    expect(silenceCuts(runs, 1000, 1000, { minSilence: 0.05, keep: 0.02, scope: 'all' })).toEqual([
      { start: 0, end: 100 },
      { start: 510, end: 590 },
      { start: 800, end: 1000 },
    ]);
    expect(silenceCuts(runs, 1000, 1000, { minSilence: 0.2, keep: 0, scope: 'all' })).toEqual([
      { start: 0, end: 100 },
      { start: 800, end: 1000 },
    ]);
    expect(silenceCuts(runs, 1000, 1000, { minSilence: 0, keep: 0, scope: 'edges' })).toEqual([
      { start: 0, end: 100 },
      { start: 800, end: 1000 },
    ]);
  });

  it('leaves a pause no longer than the kept length alone', () => {
    expect(
      silenceCuts([{ start: 500, end: 600 }], 1000, 1000, {
        minSilence: 0,
        keep: 0.1,
        scope: 'all',
      }),
    ).toEqual([]);
  });
});

describe('removeSilence', () => {
  it('trims the edges and shortens the pause to the kept length', () => {
    const result = removeSilence(mono(speech()), options());
    expect(result.audio.channels[0]?.length).toBe(Math.round(2.2 * RATE));
    expect(result.removedSeconds).toBeCloseTo(1.8, 6);
    expect(result.cuts).toBe(3);
  });

  it('removes a pause entirely with keep 0', () => {
    const result = removeSilence(mono(speech()), options({ keep: 0 }));
    expect(result.audio.channels[0]?.length).toBe(2 * RATE);
  });

  it('with scope edges keeps the pause inside', () => {
    const result = removeSilence(mono(speech()), options({ scope: 'edges' }));
    expect(result.audio.channels[0]?.length).toBe(3 * RATE);
    expect(result.cuts).toBe(2);
  });

  it('leaves pauses shorter than the minimum', () => {
    const result = removeSilence(mono(speech()), options({ minSilence: 1.5 }));
    expect(result.audio.channels[0]?.length).toBe(3 * RATE);
  });

  it('fades each join so it does not click', () => {
    // Cut mid-tone: without a fade the join would jump by up to the full amplitude.
    const input = track([1, 0.5], [1, 0], [1, 0.5]);
    const out = removeSilence(mono(input), options({ keep: 0 })).audio.channels[0];
    if (!out) throw new Error('no output');
    let jump = 0;
    for (let i = 1; i < out.length; i += 1) {
      jump = Math.max(jump, Math.abs((out[i] ?? 0) - (out[i - 1] ?? 0)));
    }
    // A 200 Hz sine at 0.5 changes by at most 0.079 per sample at 8 kHz.
    expect(jump).toBeLessThan(0.1);
  });

  it('keeps the first and last samples untouched when there is nothing to trim at the edges', () => {
    const input = track([1, 0.5], [1, 0], [1, 0.5]);
    input[0] = 0.25;
    const out = removeSilence(mono(input), options({ keep: 0 })).audio.channels[0];
    expect(out?.[0]).toBe(0.25);
  });

  it('refuses audio that is silent all through', () => {
    expect(() => removeSilence(mono(new Float32Array(RATE)), options())).toThrow(
      'All of this audio is at or below -50 dB, so nothing would be left. Choose a lower threshold.',
    );
    expect(() => removeSilence(mono(new Float32Array(0)), options())).toThrow('-50 dB');
  });

  it('says when nothing matched', () => {
    expect(() => removeSilence(mono(track([2, 0.5])), options())).toThrow(
      'No silence matched these settings, so nothing was removed.',
    );
  });

  it('refuses settings out of range', () => {
    for (const bad of [
      { thresholdDb: 3 },
      { thresholdDb: -120 },
      { thresholdDb: Number.NaN },
      { minSilence: -1 },
      { keep: -0.1 },
      { keep: 601 },
    ]) {
      expect(() => removeSilence(mono(speech()), options(bad))).toThrow(
        'The silence threshold must be between -100 and 0 dB',
      );
    }
  });

  it('handles an hour-long-sized window count quickly and reports through the pipeline', () => {
    const long = mono(track([0.5, 0], [300, 0.5], [2, 0], [300, 0.5]));
    const { report } = render(long, [{ op: 'silence', ...options({ keep: 0.5 }) }], {
      bitDepth: '16',
    });
    expect(report.silence?.cuts).toBe(2);
    expect(report.silence?.removedSeconds).toBeCloseTo(2, 6);
    expect(report.seconds).toBeCloseTo(600.5, 6);
  });
});
