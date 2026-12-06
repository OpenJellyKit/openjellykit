import { describe, expect, it } from 'vitest';
import { decodeWav, render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

const RATE = 16_000;

const tone = (frequency: number, seconds: number) =>
  Float32Array.from(
    { length: Math.round(RATE * seconds) },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / RATE),
  );

/** Upward zero crossings per second over the middle 80%: a pure tone's frequency. */
function frequencyOf(channel: Float32Array): number {
  const from = Math.floor(channel.length * 0.1);
  const to = Math.floor(channel.length * 0.9);
  let count = 0;
  for (let i = from + 1; i < to; i += 1) {
    if ((channel[i - 1] ?? 0) < 0 && (channel[i] ?? 0) >= 0) count += 1;
  }
  return (count * RATE) / (to - from);
}

describe('plan', () => {
  it('maps the options to a tempo step', () => {
    expect(plan({ tempo: 0.8, bitDepth: '16' })).toEqual({
      ops: [{ op: 'tempo', factor: 0.8 }],
      output: { bitDepth: '16' },
    });
    expect(plan({ tempo: 2, bitDepth: '24' }).output).toEqual({ bitDepth: '24' });
    expect(plan({ tempo: 0.5, bitDepth: '32f' }).ops).toEqual([{ op: 'tempo', factor: 0.5 }]);
  });

  it('refuses 1×, which would change nothing', () => {
    expect(() => plan({ tempo: 1, bitDepth: '16' })).toThrow('Choose a tempo other than 1×.');
  });

  it('refuses a tempo outside 0.5× to 2×', () => {
    for (const tempo of [0.49, 2.01, Number.NaN, 0, -1]) {
      expect(() => plan({ tempo, bitDepth: '16' })).toThrow(
        'The tempo must be between 0.5× and 2×.',
      );
    }
  });
});

describe('the rendered result', () => {
  it.each([0.5, 0.8, 1.25, 2])('at %s× changes the length and keeps the pitch', (tempo) => {
    const { ops, output } = plan({ tempo, bitDepth: '32f' });
    const { wav, report } = render({ sampleRate: RATE, channels: [tone(440, 2)] }, ops, output);
    expect(report.seconds).toBeCloseTo(2 / tempo, 3);
    const channel = decodeWav(wav)?.channels[0] ?? new Float32Array(0);
    expect(frequencyOf(channel)).toBeGreaterThan(430);
    expect(frequencyOf(channel)).toBeLessThan(450);
  });

  it('keeps stereo as stereo', () => {
    const { ops, output } = plan({ tempo: 1.5, bitDepth: '16' });
    const { report } = render(
      { sampleRate: RATE, channels: [tone(300, 1), tone(500, 1)] },
      ops,
      output,
    );
    expect(report.channels).toBe(2);
  });
});

describe('outputName', () => {
  it('names the file after the input and tempo', () => {
    expect(outputName('song.mp3', 0.8)).toBe('song-tempo-0.8x.wav');
    expect(outputName('Чайковский — вальс 🎻.flac', 1.25)).toBe(
      'Чайковский — вальс 🎻-tempo-1.25x.wav',
    );
    expect(outputName('', 2)).toBe('audio-tempo-2x.wav');
    expect(outputName('a.b.wav', 1 / 3)).toBe('a.b-tempo-0.333x.wav');
  });
});
