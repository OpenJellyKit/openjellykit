import { describe, expect, it } from 'vitest';
import { render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

const base = { fadeIn: 2, fadeOut: 3, curve: 'equal-power', bitDepth: '16' } as const;

describe('plan', () => {
  it('maps the options to one fade step', () => {
    expect(plan(base)).toEqual({
      ops: [{ op: 'fade', fadeIn: 2, fadeOut: 3, curve: 'equal-power' }],
      output: { bitDepth: '16' },
    });
    expect(plan({ ...base, fadeIn: 0, curve: 'linear', bitDepth: '32f' }).ops).toEqual([
      { op: 'fade', fadeIn: 0, fadeOut: 3, curve: 'linear' },
    ]);
  });

  it('treats negative and non-numeric lengths as no fade', () => {
    expect(plan({ ...base, fadeIn: -4, curve: 's-curve' }).ops).toEqual([
      { op: 'fade', fadeIn: 0, fadeOut: 3, curve: 's-curve' },
    ]);
    expect(plan({ ...base, fadeOut: Number.NaN }).ops).toEqual([
      { op: 'fade', fadeIn: 2, fadeOut: 0, curve: 'equal-power' },
    ]);
    expect(() => plan({ ...base, fadeIn: -1, fadeOut: Number.NaN })).toThrow('Set a fade-in');
  });

  it('refuses a request with no fade at all', () => {
    expect(() => plan({ ...base, fadeIn: 0, fadeOut: 0 })).toThrow(
      'Set a fade-in, a fade-out or both.',
    );
  });
});

describe('the rendered result', () => {
  it('starts and ends in silence and is untouched in the middle', () => {
    const audio = { sampleRate: 100, channels: [new Float32Array(1000).fill(0.5)] };
    const { ops, output } = plan({ ...base, bitDepth: '32f' });
    const { wav } = render(audio, ops, output);
    const view = new DataView(wav.buffer);
    const sample = (index: number) => view.getFloat32(44 + index * 4, true);
    expect(sample(0)).toBe(0);
    expect(sample(100)).toBeCloseTo(0.5 * Math.SQRT1_2, 6);
    expect(sample(500)).toBe(0.5);
    expect(sample(999)).toBe(0);
  });
});

describe('outputName', () => {
  it('adds a suffix and the .wav extension', () => {
    expect(outputName('intro.mp3')).toBe('intro-faded.wav');
    expect(outputName('Chanson été 🎶.flac')).toBe('Chanson été 🎶-faded.wav');
    expect(outputName('')).toBe('audio-faded.wav');
  });
});
