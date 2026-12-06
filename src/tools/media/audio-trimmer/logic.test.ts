import { describe, expect, it } from 'vitest';
import { decodeWav, render } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { formatTimecode, parseTimecode, planTrim } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  start: '0:05',
  end: '0:20',
  format: 'wav',
  ...overrides,
});

describe('parseTimecode', () => {
  it('reads seconds, minutes and hours', () => {
    expect(parseTimecode('90')).toBe(90);
    expect(parseTimecode('12.5')).toBe(12.5);
    expect(parseTimecode('1:30')).toBe(90);
    expect(parseTimecode('01:02:03')).toBe(3723);
    expect(parseTimecode('1:02:03.25')).toBe(3723.25);
    expect(parseTimecode('0:00')).toBe(0);
  });

  it('accepts a decimal comma and surrounding spaces', () => {
    expect(parseTimecode(' 1:05,5 ')).toBe(65.5);
  });

  it('returns null for empty input', () => {
    expect(parseTimecode('')).toBeNull();
    expect(parseTimecode('   ')).toBeNull();
  });

  it('rejects unreadable times', () => {
    for (const bad of ['abc', '1:2:3:4', '-5', '1:60', '1:75:00', '1::2', ':30', '1.5.2']) {
      expect(() => parseTimecode(bad), bad).toThrow(ToolError);
    }
  });

  it('allows more than 59 only in the leading unit', () => {
    expect(parseTimecode('90:00')).toBe(5400);
    expect(parseTimecode('125')).toBe(125);
  });
});

describe('formatTimecode', () => {
  it('formats and round-trips', () => {
    expect(formatTimecode(0)).toBe('0:00');
    expect(formatTimecode(83.5)).toBe('1:23.5');
    expect(formatTimecode(3723)).toBe('1:02:03');
    expect(formatTimecode(59.9996)).toBe('1:00');
    for (const seconds of [0, 7, 65.25, 600, 3723.5]) {
      expect(parseTimecode(formatTimecode(seconds))).toBe(seconds);
    }
  });
});

describe('planTrim', () => {
  it('plans a cut between two times', () => {
    expect(planTrim('song.mp3', options())).toEqual({
      ops: [{ op: 'trim', start: 5, end: 20 }],
      output: { bitDepth: '16' },
      downloadName: 'song-trimmed.wav',
      start: 5,
      end: 20,
    });
  });

  it('maps every output format to a bit depth', () => {
    expect(planTrim('a.wav', options({ format: 'wav24' })).output).toEqual({ bitDepth: '24' });
    expect(planTrim('a.wav', options({ format: 'wav32f' })).output).toEqual({ bitDepth: '32f' });
  });

  it('trims from the start or to the end', () => {
    expect(planTrim('a.ogg', options({ start: '', end: '0:10' })).ops).toEqual([
      { op: 'trim', start: 0, end: 10 },
    ]);
    expect(planTrim('a.ogg', options({ start: '1:00', end: '' })).ops).toEqual([
      { op: 'trim', start: 60, end: null },
    ]);
  });

  it('names the download after the file, whatever its script', () => {
    expect(planTrim('Été — 夏 🎧.m4a', options()).downloadName).toBe('Été — 夏 🎧-trimmed.wav');
    expect(planTrim('noext', options()).downloadName).toBe('noext-trimmed.wav');
    expect(planTrim('', options()).downloadName).toBe('audio-trimmed.wav');
  });

  it('refuses an end at or before the start', () => {
    expect(() => planTrim('a.mp3', options({ start: '0:20', end: '0:05' }))).toThrow(
      'The end time must be after the start time.',
    );
    expect(() => planTrim('a.mp3', options({ start: '10', end: '0:10' }))).toThrow(
      'The end time must be after the start time.',
    );
  });

  it('refuses a start past the known end of the file, with its length', () => {
    let caught: unknown;
    try {
      planTrim('a.mp3', options({ start: '2:00', end: '' }), 83.5);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ToolError);
    expect((caught as ToolError).message).toBe('The start time is past the end of the file.');
    expect((caught as ToolError).detail).toBe('This file is 1:23.5 long.');
    expect(() => planTrim('a.mp3', options({ start: '1:23.5', end: '' }), 83.5)).toThrow(
      'The start time is past the end',
    );
    expect(planTrim('a.mp3', options({ start: '1:23', end: '' }), 83.5).start).toBe(83);
  });

  it('ignores a duration the browser could not measure', () => {
    expect(planTrim('a.mp3', options({ start: '2:00', end: '' }), Number.NaN).start).toBe(120);
    expect(planTrim('a.mp3', options({ start: '2:00', end: '' }), 0).start).toBe(120);
  });

  it('says when there is nothing to trim', () => {
    expect(() => planTrim('a.mp3', options({ start: '0:00', end: '' }))).toThrow(
      'Nothing to trim.',
    );
  });

  it('passes on unreadable times', () => {
    expect(() => planTrim('a.mp3', options({ start: 'soon' }))).toThrow('“soon” is not a time.');
  });
});

describe('the rendered clip', () => {
  const tone = {
    sampleRate: 8000,
    channels: [Float32Array.from({ length: 24_000 }, (_, i) => (i % 8000) / 8000)],
  };

  it('is exactly the chosen seconds, cut at the sample', () => {
    const plan = planTrim('tone.wav', options({ start: '0:01', end: '0:02', format: 'wav32f' }));
    const { wav, report } = render(tone, plan.ops, plan.output);
    expect(report.seconds).toBe(1);
    const decoded = decodeWav(wav);
    expect(decoded?.channels[0]?.[0]).toBe(0);
    expect(decoded?.channels[0]?.[7999]).toBe(Math.fround(7999 / 8000));
  });

  it('stops at the end when the end time is past it', () => {
    const plan = planTrim('tone.wav', options({ start: '2.5', end: '9' }));
    expect(render(tone, plan.ops, plan.output).report.seconds).toBe(0.5);
  });

  it('refuses a start past the end the decoder found', () => {
    const plan = planTrim('tone.wav', options({ start: '3', end: '' }));
    expect(() => render(tone, plan.ops, plan.output)).toThrow(
      'The start time is past the end of the audio.',
    );
  });
});
