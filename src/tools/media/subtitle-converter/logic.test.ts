import { describe, expect, it } from 'vitest';
import { convertSubtitles } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { from: 'subtitles', to: 'vtt', cueSeconds: 3 };

const SRT = '1\n00:00:01,200 --> 00:00:03,900\nÇa va? 👋\n<i>Très</i> bien.\n';

describe('convertSubtitles', () => {
  it('converts SubRip to WebVTT', () => {
    const result = convertSubtitles(SRT, base);
    expect(result.output).toBe(
      'WEBVTT\n\n00:00:01.200 --> 00:00:03.900\nÇa va? 👋\n<i>Très</i> bien.\n',
    );
    expect(result.notice).toBe('Converted 1 cue from SubRip (SRT) to WebVTT.');
    expect(result.tone).toBe('info');
  });

  it('converts to every output format', () => {
    expect(convertSubtitles(SRT, { ...base, to: 'srt' }).output).toBe(SRT);
    expect(convertSubtitles(SRT, { ...base, to: 'ass' }).output).toContain(
      'Dialogue: 0,0:00:01.20,0:00:03.90,Default,,0,0,0,,Ça va? 👋\\N{\\i1}Très{\\i0} bien.',
    );
    expect(convertSubtitles(SRT, { ...base, to: 'txt' }).output).toBe('Ça va? 👋 Très bien.\n');
  });

  it('warns that styling is dropped when it would be', () => {
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start\n<c.red>Hi</c>\n';
    const result = convertSubtitles(vtt, { ...base, to: 'srt' });
    expect(result.output).toBe('1\n00:00:01,000 --> 00:00:02,000\nHi\n');
    expect(result.notice).toBe(s.convertedLossy(1, 'WebVTT', 'SubRip (SRT)'));
    const font = '1\n00:00:01,000 --> 00:00:02,000\n<font color="red">Hi</font>\n';
    expect(convertSubtitles(font, base).notice).toBe(s.convertedLossy(1, 'SubRip (SRT)', 'WebVTT'));
    expect(convertSubtitles(vtt, { ...base, to: 'txt' }).notice).toBe(
      'Converted 1 cue from WebVTT to plain text.',
    );
  });

  it('claims nothing was dropped when there was no styling, and notices SubRip positions', () => {
    const plain = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<i>Hi</i> &amp; bye\n';
    expect(convertSubtitles(plain, { ...base, to: 'srt' }).notice).toBe(
      'Converted 1 cue from WebVTT to SubRip (SRT).',
    );
    const region = 'WEBVTT\n\nREGION\nid:a\n\n00:00:01.000 --> 00:00:02.000\nHi\n';
    expect(convertSubtitles(region, { ...base, to: 'srt' }).notice).toBe(
      s.convertedLossy(1, 'WebVTT', 'SubRip (SRT)'),
    );
    const voice = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Ana>Hi\n';
    expect(convertSubtitles(voice, { ...base, to: 'srt' }).notice).toBe(
      s.convertedLossy(1, 'WebVTT', 'SubRip (SRT)'),
    );
    const top = '1\n00:00:01,000 --> 00:00:02,000\n{\\an8}Hi\n';
    expect(convertSubtitles(top, base).notice).toBe(s.convertedLossy(1, 'SubRip (SRT)', 'WebVTT'));
  });

  it('reports skipped cues as a warning', () => {
    const input = `${SRT}\n2\n00:00:09,000 --> 00:00:08,000\nbackwards\n`;
    const result = convertSubtitles(input, base);
    expect(result.tone).toBe('warn');
    expect(result.notice).toBe(
      'Converted 1 cue from SubRip (SRT) to WebVTT. 1 cue had unreadable timings or ended before it started, and was left out.',
    );
  });

  it('turns plain text lines into timed cues', () => {
    const result = convertSubtitles('First line\n\nSecond — 二\n', {
      from: 'text',
      to: 'srt',
      cueSeconds: 2.5,
    });
    expect(result.output).toBe(
      '1\n00:00:00,000 --> 00:00:02,500\nFirst line\n\n2\n00:00:02,500 --> 00:00:05,000\nSecond — 二\n',
    );
    expect(result.notice).toBe('Made 2 cues in SubRip (SRT), one per line.');
  });

  it('says what is wrong with input that is not subtitles', () => {
    expect(() => convertSubtitles('just words', base)).toThrow('does not look like');
    expect(() => convertSubtitles('   ', { ...base, from: 'text' })).toThrow('no text');
  });

  it('converts a large file', () => {
    const blocks = Array.from(
      { length: 20_000 },
      (_, k) => `${k + 1}\n00:00:0${k % 10},000 --> 00:00:0${k % 10},500\nLine ${k}`,
    );
    const result = convertSubtitles(blocks.join('\n\n'), { ...base, to: 'ass' });
    expect(result.notice).toBe('Converted 20,000 cues from SubRip (SRT) to ASS/SSA.');
  });
});
