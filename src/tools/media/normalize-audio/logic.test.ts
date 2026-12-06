import { describe, expect, it } from 'vitest';
import { decodeWav, gainToDb, peak, render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

const clip = (...amplitudes: number[]) => ({
  sampleRate: 1000,
  channels: amplitudes.map((amplitude) =>
    Float32Array.from({ length: 500 }, (_, i) => amplitude * Math.sin(i / 7)),
  ),
});

describe('plan', () => {
  it('maps the options', () => {
    expect(plan({ target: -1, bitDepth: '16' })).toEqual({
      ops: [{ op: 'normalize', peakDb: -1 }],
      output: { bitDepth: '16' },
    });
    expect(plan({ target: 0, bitDepth: '32f' }).ops).toEqual([{ op: 'normalize', peakDb: 0 }]);
    expect(plan({ target: -60, bitDepth: '24' }).ops).toEqual([{ op: 'normalize', peakDb: -60 }]);
  });

  it('refuses targets outside the range', () => {
    expect(() => plan({ target: 0.5, bitDepth: '16' })).toThrow(
      'The peak level must be between -60 and 0 dBFS.',
    );
    expect(() => plan({ target: -61, bitDepth: '16' })).toThrow('The peak level must be');
    expect(() => plan({ target: Number.NaN, bitDepth: '16' })).toThrow('The peak level must be');
  });
});

describe('the rendered result', () => {
  it('raises a quiet file so its peak lands on the target', () => {
    const { ops, output } = plan({ target: -1, bitDepth: '32f' });
    const { wav, report } = render(clip(0.1), ops, output);
    expect(gainToDb(report.outputPeak)).toBeCloseTo(-1, 4);
    expect(report.normalizeGainDb).toBeCloseTo(-1 - gainToDb(report.inputPeak), 6);
    const decoded = decodeWav(wav);
    expect(decoded && gainToDb(peak(decoded))).toBeCloseTo(-1, 4);
  });

  it('lowers a hot file, using the loudest channel for both', () => {
    const { ops, output } = plan({ target: -3, bitDepth: '24' });
    const { report, wav } = render(clip(1.4, 0.2), ops, output);
    expect(gainToDb(report.outputPeak)).toBeCloseTo(-3, 4);
    expect(report.clippedSamples).toBe(0);
    const decoded = decodeWav(wav);
    const right = decoded && peak({ sampleRate: 1000, channels: [decoded.channels[1]!] });
    expect(right).toBeCloseTo((0.2 / 1.4) * 10 ** (-3 / 20), 4);
  });

  it('says when the file is silent', () => {
    const { ops, output } = plan({ target: -1, bitDepth: '16' });
    expect(() => render(clip(0), ops, output)).toThrow(
      'This audio is completely silent, so there is no peak to normalize to.',
    );
  });
});

describe('outputName', () => {
  it('adds a suffix and the .wav extension', () => {
    expect(outputName('mix.flac')).toBe('mix-normalized.wav');
    expect(outputName('録音.mp3')).toBe('録音-normalized.wav');
    expect(outputName('')).toBe('audio-normalized.wav');
  });
});
