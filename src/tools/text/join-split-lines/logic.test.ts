import { describe, expect, it } from 'vitest';
import { joinSplitLines } from './logic';
import type { Options } from './options';
import { s } from './strings';

const JOIN: Options = {
  mode: 'join',
  separator: ', ',
  delimiter: ',',
  trim: true,
  skipEmpty: true,
  escapes: true,
};
const SPLIT: Options = { ...JOIN, mode: 'split' };

const join = (text: string, options: Partial<Options> = {}) =>
  joinSplitLines(text, { ...JOIN, ...options });
const split = (text: string, options: Partial<Options> = {}) =>
  joinSplitLines(text, { ...SPLIT, ...options });

describe('joining', () => {
  it('joins lines with the separator, skipping blank ones', () => {
    expect(join('Lisbon\nPorto\n\nFaro\n')).toEqual({
      mode: 'join',
      output: 'Lisbon, Porto, Faro',
      count: 3,
    });
  });

  it('trims each line, or keeps its spaces', () => {
    expect(join('  a \n b').output).toBe('a, b');
    expect(join('  a \n b', { trim: false }).output).toBe('  a ,  b');
  });

  it('keeps empty lines as empty items when asked', () => {
    expect(join('a\n\nb', { skipEmpty: false, separator: '|' }).output).toBe('a||b');
    expect(join('a\n   \nb', { skipEmpty: true, trim: false, separator: '|' }).output).toBe('a|b');
  });

  it('joins with nothing, a tab, or the separator exactly as typed', () => {
    expect(join('a\nb', { separator: '' }).output).toBe('ab');
    expect(join('a\nb', { separator: '\\t' }).output).toBe('a\tb');
    expect(join('a\nb', { separator: '\\t', escapes: false }).output).toBe('a\\tb');
  });

  it('treats every kind of line break alike', () => {
    expect(join('a\r\nb\rc\nd').output).toBe('a, b, c, d');
  });

  it('handles Unicode and empty input', () => {
    expect(join('日本\n😀\ncafé', { separator: '・' }).output).toBe('日本・😀・café');
    expect(join('')).toEqual({ mode: 'join', output: '', count: 0 });
  });
});

describe('splitting', () => {
  it('puts each item on its own line', () => {
    expect(split('red, green,blue')).toEqual({
      mode: 'split',
      output: 'red\ngreen\nblue',
      count: 3,
    });
  });

  it('keeps spaces and empty items when asked', () => {
    expect(split('a, ,b', { trim: false, skipEmpty: false }).output).toBe('a\n \nb');
    expect(split('a,,b,', { skipEmpty: false }).output).toBe('a\n\nb\n');
    expect(split('a,,b,').output).toBe('a\nb');
  });

  it('splits at a word, a tab or a multi-character delimiter', () => {
    expect(split('one and two and three', { delimiter: ' and ' }).output).toBe('one\ntwo\nthree');
    expect(split('a\tb\tc', { delimiter: '\\t' }).output).toBe('a\nb\nc');
    expect(split('a.b.c', { delimiter: '.' }).output).toBe('a\nb\nc');
  });

  it('uses the delimiter literally, never as a pattern', () => {
    expect(split('a.*b.*c', { delimiter: '.*' }).output).toBe('a\nb\nc');
    expect(split('a|b', { delimiter: '|' }).output).toBe('a\nb');
  });

  it('splits Unicode text without breaking characters', () => {
    expect(split('😀、日本、é', { delimiter: '、' }).output).toBe('😀\n日本\né');
  });

  it('treats the existing line breaks of multi-line text as item boundaries too', () => {
    expect(split('red, green\nblue ,\n, teal\n')).toEqual({
      mode: 'split',
      output: 'red\ngreen\nblue\nteal',
      count: 4,
    });
    expect(split('a,b\r\nc,d\r\n', { skipEmpty: false })).toEqual({
      mode: 'split',
      output: 'a\nb\nc\nd',
      count: 4,
    });
  });

  it('asks for a delimiter', () => {
    expect(() => split('a,b', { delimiter: '' })).toThrow(s.noDelimiter);
  });

  it('handles empty input', () => {
    expect(split('')).toEqual({ mode: 'split', output: '', count: 0 });
  });

  it('round-trips with joining', () => {
    const lines = 'alpha\nbeta\ngamma';
    expect(split(join(lines).output, { delimiter: ', ' }).output).toBe(lines);
  });

  it('copes with a very large list', () => {
    const text = Array.from({ length: 300_000 }, (_, i) => String(i)).join(',');
    const result = split(text);
    expect(result.count).toBe(300_000);
    expect(join(result.output, { separator: ',' }).output).toBe(text);
  });
});

describe('messages', () => {
  it('reads naturally', () => {
    expect(s.joined(1)).toBe('Joined 1 line.');
    expect(s.splitInto(0)).toBe('There was nothing to split.');
    expect(s.splitInto(4)).toBe('Split into 4 lines.');
  });
});
