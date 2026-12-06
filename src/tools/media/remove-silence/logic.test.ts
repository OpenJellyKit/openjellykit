import { describe, expect, it } from 'vitest';
import { decodeWav, render } from '@/engines/audio-buffer';
import type { Options } from './options';
import { outputName, plan } from './logic';

const RATE = 8000;

/** Segments of [seconds, amplitude]: 0 is silence, otherwise a 300 Hz tone. */
function track(...segments: [number, number][]): Float32Array {
  const out = new Float32Array(Math.round(segments.reduce((t, [sec]) => t + sec, 0) * RATE));
  let offset = 0;
  for (const [seconds, amplitude] of segments) {
    const length = Math.round(seconds * RATE);
    for (let i = 0; i < length; i += 1) {
      out[offset + i] = amplitude * Math.sin((2 * Math.PI * 300 * i) / RATE);
    }
    offset += length;
  }
  return out;
}

const defaults: Options = {
  scope: 'all',
  thresholdDb: -45,
  minSilence: 0.6,
  keep: 0.25,
  bitDepth: '16',
};

const run = (channel: Float32Array, options: Partial<Options> = {}) => {
  const { ops, output } = plan({ ...defaults, ...options });
  return render({ sampleRate: RATE, channels: [channel] }, ops, output);
};

describe('plan', () => {
  it('maps the options to a silence step', () => {
    expect(plan(defaults)).toEqual({
      ops: [{ op: 'silence', scope: 'all', thresholdDb: -45, minSilence: 0.6, keep: 0.25 }],
      output: { bitDepth: '16' },
    });
  });

  it('ignores the hidden pause settings when only the edges are trimmed', () => {
    expect(plan({ ...defaults, scope: 'edges', minSilence: 999, keep: -5 }).ops).toEqual([
      { op: 'silence', scope: 'edges', thresholdDb: -45, minSilence: 0, keep: 0 },
    ]);
  });

  it('refuses settings out of range, with a message for each', () => {
    expect(() => plan({ ...defaults, thresholdDb: -5 })).toThrow(
      'The threshold must be between -90 and -10 dB.',
    );
    expect(() => plan({ ...defaults, thresholdDb: Number.NaN })).toThrow('threshold');
    expect(() => plan({ ...defaults, minSilence: 0.01 })).toThrow(
      'The minimum pause must be between 0.05 and 60 seconds.',
    );
    expect(() => plan({ ...defaults, keep: 11, minSilence: 30 })).toThrow(
      'The pause left in place must be between 0 and 10 seconds.',
    );
    expect(() => plan({ ...defaults, keep: 0.6 })).toThrow(
      'The pause left in place must be shorter than the minimum pause.',
    );
  });
});

describe('the rendered result', () => {
  const talk = () => track([0.4, 0], [1, 0.5], [1.2, 0], [1, 0.5], [0.3, 0.0001], [1, 0.5], [1, 0]);

  it('trims both edges and shortens long pauses to the kept length', () => {
    // The 1.2 s pause becomes 0.25 s; the 0.3 s one is under the minimum and stays.
    const { report } = run(talk());
    expect(report.seconds).toBeCloseTo(1 + 0.25 + 1 + 0.3 + 1, 6);
    expect(report.silence).toEqual({ removedSeconds: expect.closeTo(0.4 + 0.95 + 1, 6), cuts: 3 });
  });

  it('removes pauses completely with nothing kept', () => {
    const { report } = run(talk(), { keep: 0, minSilence: 0.2 });
    expect(report.seconds).toBeCloseTo(3, 6);
  });

  it('only trims the edges when asked to', () => {
    const { report } = run(talk(), { scope: 'edges' });
    expect(report.seconds).toBeCloseTo(4.5, 6);
    expect(report.silence?.cuts).toBe(2);
  });

  it('treats sound above the threshold as sound', () => {
    // At -90 dB the very quiet 0.3 s stretch (about -83 dB) is no longer silent; digital silence is.
    const { report } = run(talk(), { thresholdDb: -90, keep: 0, minSilence: 0.1 });
    expect(report.seconds).toBeCloseTo(3.3, 6);
  });

  it('keeps the audio intact around a cut', () => {
    const { wav } = run(track([1, 0.5], [1, 0], [1, 0.5]), { keep: 0, bitDepth: '32f' });
    const out = decodeWav(wav)?.channels[0];
    expect(out?.length).toBe(2 * RATE);
    expect(out?.[RATE / 2]).toBeCloseTo(0.5 * Math.sin((2 * Math.PI * 300 * (RATE / 2)) / RATE), 6);
  });

  it('says so when the file is silent all through, or nothing matched', () => {
    expect(() => run(new Float32Array(RATE))).toThrow(
      'All of this audio is at or below -45 dB, so nothing would be left.',
    );
    expect(() => run(track([3, 0.5]))).toThrow(
      'No silence matched these settings, so nothing was removed.',
    );
  });
});

describe('outputName', () => {
  it('names the file after the input', () => {
    expect(outputName('talk.m4a')).toBe('talk-no-silence.wav');
    expect(outputName('épisode 12 — été 🎙️.mp3')).toBe('épisode 12 — été 🎙️-no-silence.wav');
    expect(outputName('')).toBe('audio-no-silence.wav');
  });
});
