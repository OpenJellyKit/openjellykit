import { describe, expect, it } from 'vitest';
import { decodeWav, renderJoin, type AudioData } from '@/engines/audio-buffer';
import type { Options } from './options';
import { OUTPUT_NAME, plan } from './logic';
import meta from './meta';

const defaults: Options = { transition: 'none', seconds: 1, sampleRate: 'highest', bitDepth: '16' };

const clip = (sampleRate: number, seconds: number, value: number, channels = 1): AudioData => ({
  sampleRate,
  channels: Array.from({ length: channels }, () =>
    new Float32Array(Math.round(sampleRate * seconds)).fill(value),
  ),
});

const join = (clips: AudioData[], options: Partial<Options> = {}) => {
  const { transition, output } = plan({ ...defaults, ...options });
  return renderJoin(clips, transition, output);
};

describe('plan', () => {
  it('maps each transition', () => {
    expect(plan(defaults)).toEqual({ transition: { kind: 'none' }, output: { bitDepth: '16' } });
    expect(plan({ ...defaults, transition: 'gap', seconds: 0.5 }).transition).toEqual({
      kind: 'gap',
      seconds: 0.5,
    });
    expect(plan({ ...defaults, transition: 'crossfade', seconds: 2 }).transition).toEqual({
      kind: 'crossfade',
      seconds: 2,
    });
  });

  it('maps the sample rate', () => {
    expect(plan({ ...defaults, sampleRate: '44100' }).output).toEqual({
      bitDepth: '16',
      sampleRate: 44_100,
    });
    expect(plan({ ...defaults, sampleRate: '48000', bitDepth: '24' }).output).toEqual({
      bitDepth: '24',
      sampleRate: 48_000,
    });
  });

  it('ignores the hidden length with no transition, and checks it otherwise', () => {
    expect(plan({ ...defaults, seconds: -3 }).transition).toEqual({ kind: 'none' });
    for (const seconds of [0, 0.04, 10.5, Number.NaN]) {
      expect(() => plan({ ...defaults, transition: 'gap', seconds })).toThrow(
        'The gap or crossfade must be between 0.05 and 10 seconds.',
      );
    }
  });
});

describe('the joined result', () => {
  it('lays files end to end in the order given', () => {
    const { wav, report } = join([clip(8000, 1, 0.25), clip(8000, 0.5, -0.5)], {
      bitDepth: '32f',
    });
    expect(report.seconds).toBe(1.5);
    const out = decodeWav(wav)?.channels[0];
    expect(out?.[7999]).toBe(0.25);
    expect(out?.[8000]).toBe(-0.5);
  });

  it('adds a gap between files only', () => {
    const { report } = join([clip(8000, 1, 0.1), clip(8000, 1, 0.1), clip(8000, 1, 0.1)], {
      transition: 'gap',
      seconds: 0.5,
    });
    expect(report.seconds).toBe(4);
  });

  it('shortens the result by the crossfade at each join', () => {
    const { report } = join([clip(8000, 3, 0.1), clip(8000, 3, 0.1), clip(8000, 3, 0.1)], {
      transition: 'crossfade',
      seconds: 1,
    });
    expect(report.seconds).toBe(7);
  });

  it('brings mixed rates and channel counts together', () => {
    const { report } = join([clip(22_050, 1, 0.2), clip(48_000, 1, 0.2, 2)]);
    expect(report).toMatchObject({ sampleRate: 48_000, channels: 2, seconds: 2 });
    const fixed = join([clip(22_050, 1, 0.2), clip(48_000, 1, 0.2, 2)], { sampleRate: '44100' });
    expect(fixed.report).toMatchObject({ sampleRate: 44_100, seconds: 2 });
  });

  it('refuses an empty set', () => {
    expect(() => join([])).toThrow('There is no audio to join.');
  });

  it('names the output', () => {
    expect(OUTPUT_NAME).toBe('joined.wav');
  });

  // The shell reorders files with move up and move down buttons; it has no drag and drop.
  it('does not promise drag and drop in its copy', () => {
    expect(JSON.stringify(meta).toLowerCase()).not.toContain('drag');
  });
});
