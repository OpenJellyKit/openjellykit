import { describe, expect, it } from 'vitest';
import { dbToGain, render } from '@/engines/audio-buffer';
import { isToolError } from '@/lib/errors';
import { checkClipping, outputName, plan, signed } from './logic';
import type { Options } from './options';

const base: Options = { change: 6, fadeIn: 0, fadeOut: 0, stopOnClip: true, bitDepth: '16' };

const clip = (amplitude: number) => ({
  sampleRate: 1000,
  channels: [Float32Array.from({ length: 1000 }, (_, i) => amplitude * Math.sin(i / 10))],
});

const run = (options: Options, amplitude: number) => {
  const { ops, output } = plan(options);
  return render(clip(amplitude), ops, output);
};

describe('plan', () => {
  it('maps a change and fades', () => {
    expect(plan(base)).toEqual({ ops: [{ op: 'gain', db: 6 }], output: { bitDepth: '16' } });
    expect(plan({ ...base, change: -3, fadeIn: 1, fadeOut: 2, bitDepth: '24' })).toEqual({
      ops: [
        { op: 'gain', db: -3 },
        { op: 'fade', fadeIn: 1, fadeOut: 2, curve: 'equal-power' },
      ],
      output: { bitDepth: '24' },
    });
    expect(plan({ ...base, change: 0, fadeOut: 1 }).ops).toEqual([
      { op: 'fade', fadeIn: 0, fadeOut: 1, curve: 'equal-power' },
    ]);
  });

  it('refuses a request that changes nothing', () => {
    expect(() => plan({ ...base, change: 0 })).toThrow(
      'Choose a change other than 0 dB, or add a fade.',
    );
    expect(() => plan({ ...base, change: Number.NaN, fadeIn: -1 })).toThrow('Choose a change');
  });
});

describe('the rendered level', () => {
  it('raises the peak by the chosen amount', () => {
    const { report } = run({ ...base, bitDepth: '32f' }, 0.25);
    expect(report.outputPeak / report.inputPeak).toBeCloseTo(dbToGain(6), 5);
  });

  it('lowers it too', () => {
    const { report } = run({ ...base, change: -20 }, 0.5);
    expect(report.outputPeak / report.inputPeak).toBeCloseTo(0.1, 5);
  });
});

describe('checkClipping', () => {
  it('passes a result that stays within full scale', () => {
    const { report } = run(base, 0.4);
    expect(() => checkClipping(report, base)).not.toThrow();
  });

  it('stops a result that would clip and names the safe change', () => {
    const options = { ...base, change: 12 };
    const { report } = run(options, 0.5);
    let caught: unknown;
    try {
      checkClipping(report, options);
    } catch (error) {
      caught = error;
    }
    expect(isToolError(caught)).toBe(true);
    const error = caught as Error & { detail?: string };
    // 0.5 is -6.02 dBFS, so +12 dB peaks at +5.98 and +6.0 dB is the most that fits.
    expect(error.message).toBe(
      'Changing the volume by +12 dB would clip: the loudest peak would reach +6 dBFS, above full scale.',
    );
    expect(error.detail).toBe(
      'Use +6 dB or less, or turn off “Stop if the result would clip” to keep the clipped result.',
    );
    const safe = run({ ...options, change: 6 }, 0.5);
    expect(safe.report.clippedSamples).toBe(0);
  });

  it('keeps a clipped result when asked, and says so even in float', () => {
    const options = { ...base, change: 12, stopOnClip: false };
    const { report } = run(options, 0.5);
    expect(report.clippedSamples).toBeGreaterThan(0);
    expect(() => checkClipping(report, options)).not.toThrow();
    const float = { ...base, change: 12, bitDepth: '32f' as const };
    expect(() => checkClipping(run(float, 0.5).report, float)).toThrow('would clip');
  });

  it('rounds a barely clipping peak up so it never reads as 0 dBFS', () => {
    const options = { ...base, change: 0.01 };
    const { report } = run(options, 1);
    expect(() => checkClipping(report, options)).toThrow('would reach +0.1 dBFS');
  });
});

describe('signed', () => {
  it('formats with a sign and at most one decimal', () => {
    expect(signed(6)).toBe('+6');
    expect(signed(-3.25)).toBe('-3.2');
    expect(signed(0)).toBe('0');
    expect(signed(5.98)).toBe('+6');
  });
});

describe('outputName', () => {
  it('adds a suffix and the .wav extension', () => {
    expect(outputName('talk.m4a')).toBe('talk-volume.wav');
    expect(outputName('Запись 1.ogg')).toBe('Запись 1-volume.wav');
    expect(outputName('')).toBe('audio-volume.wav');
  });
});
