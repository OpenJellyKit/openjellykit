import { describe, expect, it } from 'vitest';
import { render } from '@/engines/audio-buffer';
import { outputName, plan } from './logic';

const tone = (frequency: number, sampleRate: number, seconds: number) =>
  Float32Array.from(
    { length: Math.round(sampleRate * seconds) },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / sampleRate),
  );

/** Counts upward zero crossings: a pure tone's frequency times its length. */
const crossings = (channel: Float32Array) => {
  let count = 0;
  for (let i = 1; i < channel.length; i += 1) {
    if ((channel[i - 1] ?? 0) < 0 && (channel[i] ?? 0) >= 0) count += 1;
  }
  return count;
};

describe('plan', () => {
  it('maps the options', () => {
    expect(plan({ speed: 1.25, bitDepth: '16' })).toEqual({
      ops: [{ op: 'speed', factor: 1.25 }],
      output: { bitDepth: '16' },
    });
    expect(plan({ speed: 0.25, bitDepth: '32f' }).ops).toEqual([{ op: 'speed', factor: 0.25 }]);
  });

  it('refuses 1×, which would change nothing', () => {
    expect(() => plan({ speed: 1, bitDepth: '16' })).toThrow('Choose a speed other than 1×.');
  });
});

describe('the rendered result', () => {
  it('at 2× is half as long and an octave higher', () => {
    const { ops, output } = plan({ speed: 2, bitDepth: '32f' });
    const { wav, report } = render(
      { sampleRate: 8000, channels: [tone(250, 8000, 2)] },
      ops,
      output,
    );
    expect(report.seconds).toBe(1);
    const samples = new Float32Array(wav.buffer.slice(44));
    expect(crossings(samples)).toBeGreaterThanOrEqual(499);
    expect(crossings(samples)).toBeLessThanOrEqual(501);
  });

  it('at 0.5× is twice as long and an octave lower', () => {
    const { ops, output } = plan({ speed: 0.5, bitDepth: '32f' });
    const { wav, report } = render(
      { sampleRate: 8000, channels: [tone(400, 8000, 1)] },
      ops,
      output,
    );
    expect(report.seconds).toBe(2);
    const samples = new Float32Array(wav.buffer.slice(44));
    expect(Math.abs(crossings(samples) - 400)).toBeLessThanOrEqual(1);
  });

  it('refuses speeds the engine cannot do', () => {
    const audio = { sampleRate: 8000, channels: [tone(100, 8000, 0.1)] };
    for (const speed of [0.2, 4.5, Number.NaN]) {
      const { ops, output } = plan({ speed, bitDepth: '16' });
      expect(() => render(audio, ops, output)).toThrow('The speed must be between 0.25× and 4×.');
    }
  });
});

describe('outputName', () => {
  it('names the speed', () => {
    expect(outputName('lecture.mp3', 1.25)).toBe('lecture-1.25x.wav');
    expect(outputName('beat.wav', 0.5)).toBe('beat-0.5x.wav');
    expect(outputName('名前.ogg', 1 / 3)).toBe('名前-0.333x.wav');
    expect(outputName('', 2)).toBe('audio-2x.wav');
  });
});
