import { describe, expect, it } from 'vitest';
import { decodeWav, render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

describe('plan', () => {
  it('reverses at the chosen depth', () => {
    expect(plan({ bitDepth: '16' })).toEqual({
      ops: [{ op: 'reverse' }],
      output: { bitDepth: '16' },
    });
    expect(plan({ bitDepth: '32f' }).output).toEqual({ bitDepth: '32f' });
  });
});

describe('the rendered result', () => {
  it('plays every channel backwards, exactly', () => {
    const left = Float32Array.from([0.1, 0.2, 0.3, 0.4]);
    const right = Float32Array.from([-0.5, 0, 0.5, 1]);
    const { ops, output } = plan({ bitDepth: '32f' });
    const decoded = decodeWav(
      render({ sampleRate: 8000, channels: [left, right] }, ops, output).wav,
    );
    expect(decoded?.channels.map((channel) => Array.from(channel))).toEqual([
      Array.from(left).reverse(),
      Array.from(right).reverse(),
    ]);
  });

  it('keeps the length and copes with a single sample and with silence', () => {
    const { ops, output } = plan({ bitDepth: '16' });
    expect(
      render({ sampleRate: 8000, channels: [new Float32Array(12_345)] }, ops, output).report
        .seconds,
    ).toBe(12_345 / 8000);
    const one = decodeWav(
      render({ sampleRate: 8000, channels: [Float32Array.from([0.5])] }, ops, output).wav,
    );
    expect(one?.channels[0]?.[0]).toBeCloseTo(0.5, 4);
  });
});

describe('outputName', () => {
  it('adds a suffix and the .wav extension', () => {
    expect(outputName('message.mp3')).toBe('message-reversed.wav');
    expect(outputName('Hölle 🔁.ogg')).toBe('Hölle 🔁-reversed.wav');
    expect(outputName('')).toBe('audio-reversed.wav');
  });
});
