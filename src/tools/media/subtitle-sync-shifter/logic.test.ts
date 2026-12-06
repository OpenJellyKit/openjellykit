import { describe, expect, it } from 'vitest';
import { shiftSubtitles } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  mode: 'offset',
  offset: '0',
  point1From: '',
  point1To: '',
  point2From: '',
  point2To: '',
  output: 'keep',
};

const SRT =
  '1\n00:00:01,000 --> 00:00:03,000\nÉté 🌞\n\n2\n00:00:10,000 --> 00:00:12,500\n<i>Λέξη</i>\n\n3\n00:01:40,000 --> 00:01:42,000\nEnd\n';

describe('shiftSubtitles by an offset', () => {
  it('shows subtitles later', () => {
    const result = shiftSubtitles(SRT, { ...base, offset: '+2.5' });
    expect(result.output).toBe(
      '1\n00:00:03,500 --> 00:00:05,500\nÉté 🌞\n\n2\n00:00:12,500 --> 00:00:15,000\n<i>Λέξη</i>\n\n3\n00:01:42,500 --> 00:01:44,500\nEnd\n',
    );
    expect(result.format).toBe('srt');
    expect(result.notice).toBe('Moved 3 cues 2.5 s later.');
    expect(result.tone).toBe('info');
  });

  it('shows subtitles earlier, removing and clamping at zero', () => {
    const result = shiftSubtitles(SRT, { ...base, offset: '-00:00:03,000' });
    expect(result.output.startsWith('1\n00:00:07,000 --> 00:00:09,500\n<i>Λέξη</i>')).toBe(true);
    expect(result.notice).toBe(
      'Moved 2 cues 3 s earlier. 1 cue would have ended before the video starts and was removed.',
    );
    expect(result.tone).toBe('warn');
    const clamped = shiftSubtitles(SRT, { ...base, offset: '-1.5' });
    expect(clamped.output.startsWith('1\n00:00:00,000 --> 00:00:01,500\n')).toBe(true);
    expect(clamped.notice).toBe(s.withClamped('Moved 3 cues 1.5 s earlier.', 1));
  });

  it('says when nothing moved', () => {
    const result = shiftSubtitles(SRT, base);
    expect(result.output).toBe(SRT);
    expect(result.notice).toBe('3 cues read. The shift is zero, so no time changed.');
  });

  it('converts while shifting', () => {
    const result = shiftSubtitles(SRT, { ...base, offset: '1', output: 'vtt' });
    expect(result.format).toBe('vtt');
    expect(result.output).toContain('WEBVTT\n\n00:00:02.000 --> 00:00:04.000\nÉté 🌞\n');
    const ass = shiftSubtitles(SRT, { ...base, offset: '0.005', output: 'ass' });
    expect(ass.output).toContain('Dialogue: 0,0:00:01.01,0:00:03.01,Default,,0,0,0,,Été 🌞');
  });

  it('keeps the rest of a WebVTT file as it was', () => {
    const vtt =
      'WEBVTT\n\nNOTE keep me\n\nid-1\n00:00:01.000 --> 00:00:02.000 line:85%\n<v Ana>Hi</v>\n';
    expect(shiftSubtitles(vtt, { ...base, offset: '0.25' }).output).toBe(
      'WEBVTT\n\nNOTE keep me\n\nid-1\n00:00:01.250 --> 00:00:02.250 line:85%\n<v Ana>Hi</v>\n',
    );
  });

  it('refuses an offset that is not a time', () => {
    expect(() => shiftSubtitles(SRT, { ...base, offset: 'two' })).toThrow('“two” is not a time.');
    expect(() => shiftSubtitles(SRT, { ...base, offset: '' })).toThrow('Enter a time.');
    expect(() => shiftSubtitles('not subtitles', { ...base, offset: '1' })).toThrow(
      'does not look like',
    );
  });
});

describe('shiftSubtitles between two sync points', () => {
  const points: Options = {
    ...base,
    mode: 'points',
    point1From: '00:00:01,000',
    point1To: '2',
    point2From: '1:40',
    point2To: '00:01:51,000',
  };

  it('stretches and shifts linearly', () => {
    const result = shiftSubtitles(SRT, points);
    // Gaps grow by 109/99; 10 s maps to 2 + 9 × 109/99 = 11.909 s.
    expect(result.output).toContain('00:00:02,000 --> 00:00:04,202');
    expect(result.output).toContain('00:00:11,909 --> 00:00:14,662');
    expect(result.output).toContain('00:01:51,000 --> 00:01:53,202');
    expect(result.notice).toBe(s.stretched(3, (109 / 99) * 100));
    expect(result.notice).toContain('110.101%');
  });

  it('fixes a frame-rate drift (23.976 shown at 25)', () => {
    const drift = shiftSubtitles(SRT, {
      ...points,
      point1From: '0',
      point1To: '0',
      point2From: '1000',
      point2To: '1042.709',
    });
    expect(drift.output).toContain('00:01:44,271 --> 00:01:46,356');
  });

  it('asks for every point and explains a bad one', () => {
    expect(() => shiftSubtitles(SRT, { ...points, point2To: ' ' })).toThrow(s.enterPoints);
    expect(() => shiftSubtitles(SRT, { ...points, point1To: 'soon' })).toThrow(
      'It should be at: “soon” is not a time.',
    );
    expect(() => shiftSubtitles(SRT, { ...points, point2From: '1' })).toThrow('different times');
    expect(() => shiftSubtitles(SRT, { ...points, point2To: '1' })).toThrow('backwards');
  });
});
