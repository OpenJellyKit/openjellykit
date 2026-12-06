import { describe, expect, it } from 'vitest';
import { decodeWav, render, type AudioData } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';
import type { Options } from './options';

const stereo: AudioData = {
  sampleRate: 44_100,
  channels: [Float32Array.from([0.5, 0.25, -1]), Float32Array.from([-0.5, 0.75, 0])],
};
const mono: AudioData = { sampleRate: 44_100, channels: [Float32Array.from([0.5, -0.25])] };

const convert = (audio: AudioData, mode: Options['mode']) => {
  const { ops, output } = plan({ mode, bitDepth: '32f' });
  return decodeWav(render(audio, ops, output).wav)?.channels.map((channel) => Array.from(channel));
};

describe('plan', () => {
  it('maps every mode and depth', () => {
    for (const mode of ['mono', 'stereo', 'swap', 'left', 'right'] as const) {
      expect(plan({ mode, bitDepth: '24' })).toEqual({
        ops: [{ op: 'channels', mode }],
        output: { bitDepth: '24' },
      });
    }
  });
});

describe('the rendered result', () => {
  it('mixes stereo down to the average of the two sides', () => {
    expect(convert(stereo, 'mono')).toEqual([[0, 0.5, -0.5]]);
  });

  it('copies mono to both sides', () => {
    expect(convert(mono, 'stereo')).toEqual([
      [0.5, -0.25],
      [0.5, -0.25],
    ]);
  });

  it('swaps left and right', () => {
    expect(convert(stereo, 'swap')).toEqual([
      [-0.5, 0.75, 0],
      [0.5, 0.25, -1],
    ]);
  });

  it('keeps one side only', () => {
    expect(convert(stereo, 'left')).toEqual([[0.5, 0.25, -1]]);
    expect(convert(stereo, 'right')).toEqual([[-0.5, 0.75, 0]]);
  });

  it('explains why a mono file cannot be swapped or split', () => {
    expect(() => convert(mono, 'swap')).toThrow(
      'This needs a stereo file, and this one has a single channel.',
    );
    expect(() => convert(mono, 'right')).toThrow('This needs a stereo file');
  });

  it('leaves mono as mono when mixing down, and keeps the front pair of surround', () => {
    expect(convert(mono, 'mono')).toEqual([[0.5, -0.25]]);
    const surround = {
      sampleRate: 48_000,
      channels: [1, 2, 3, 4, 5, 6].map((n) => Float32Array.from([n / 8])),
    };
    expect(convert(surround, 'stereo')).toEqual([[0.125], [0.25]]);
  });
});

describe('outputName', () => {
  it('names the result after the mode', () => {
    expect(outputName('interview.m4a', 'mono')).toBe('interview-mono.wav');
    expect(outputName('take.wav', 'swap')).toBe('take-swapped.wav');
    expect(outputName('Ελληνικά.mp3', 'left')).toBe('Ελληνικά-left.wav');
    expect(outputName('', 'right')).toBe('audio-right.wav');
    expect(outputName('x', 'stereo')).toBe('x-stereo.wav');
  });
});
