import { describe, expect, it } from 'vitest';
import { render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

describe('plan', () => {
  it('keeps everything by default', () => {
    expect(plan({ bitDepth: '16', sampleRate: 'original', channels: 'keep' })).toEqual({
      ops: [],
      output: { bitDepth: '16' },
    });
  });

  it('maps every option', () => {
    expect(plan({ bitDepth: '24', sampleRate: '44100', channels: 'mono' })).toEqual({
      ops: [{ op: 'channels', mode: 'mono' }],
      output: { bitDepth: '24', sampleRate: 44_100 },
    });
    expect(plan({ bitDepth: '32f', sampleRate: '8000', channels: 'stereo' })).toEqual({
      ops: [{ op: 'channels', mode: 'stereo' }],
      output: { bitDepth: '32f', sampleRate: 8000 },
    });
  });

  it('produces a WAV of the chosen rate, depth and channels', () => {
    const audio = { sampleRate: 48_000, channels: [new Float32Array(48_000).fill(0.5)] };
    const { ops, output } = plan({ bitDepth: '24', sampleRate: '16000', channels: 'stereo' });
    const { wav, report } = render(audio, ops, output);
    const view = new DataView(wav.buffer);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(34, true)).toBe(24);
    expect(wav).toHaveLength(44 + 16_000 * 2 * 3);
    expect(report.seconds).toBe(1);
  });
});

describe('outputName', () => {
  it('swaps the extension for .wav', () => {
    expect(outputName('song.mp3')).toBe('song.wav');
    expect(outputName('clip.final.M4A')).toBe('clip.final.wav');
    expect(outputName('Видео — été 🎵.webm')).toBe('Видео — été 🎵.wav');
  });

  it('marks a converted WAV so it does not look like the original', () => {
    expect(outputName('take.WAV')).toBe('take-converted.wav');
  });

  it('copes with names without an extension or a base', () => {
    expect(outputName('recording')).toBe('recording.wav');
    expect(outputName('')).toBe('audio.wav');
  });
});
