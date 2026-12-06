import { describe, expect, it } from 'vitest';
import { describeError, isAbortError, throwIfAborted, ToolError } from './errors';
import { byteLength, charCount, lineCount, textStats } from './text';

describe('text measurements', () => {
  it('counts UTF-8 bytes', () => {
    expect(byteLength('')).toBe(0);
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('é')).toBe(2);
    expect(byteLength('日本')).toBe(6);
    expect(byteLength('👋')).toBe(4);
  });

  it('counts characters as people see them', () => {
    expect(charCount('')).toBe(0);
    expect(charCount('héllo')).toBe(5);
    expect(charCount('👨‍👩‍👧')).toBe(1);
    expect(charCount('🇵🇹🇯🇵')).toBe(2);
    expect(charCount('e\u0301')).toBe(1);
  });

  it('counts the ASCII around other text the way a full segmentation does', () => {
    const full = (text: string) =>
      [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;
    const samples = [
      'a\r\nb',
      '\r\n\r\n',
      '\r\r\n\n',
      'ab\u0301c',
      '\r\u0301',
      '\n\u0301x',
      'x\u0301\u0302yz',
      'say \ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67 and \ud83c\uddf5\ud83c\uddf9\ud83c\uddef\ud83c\uddf5, then ok',
      '\u0600123 and 1\u0600',
      'na\u00efve caf\u00e9\r\nr\u00e9sum\u00e9 \ud83d\udc4b\ud83c\udffd!',
      '\ud55c\uad6d\uc5b4 text \u0e01\u0e47 ok',
      '\u00e9',
      'a\u200db',
    ];
    for (const sample of samples)
      expect(charCount(sample), JSON.stringify(sample)).toBe(full(sample));
  });

  it('counts megabytes of ASCII without segmenting them', () => {
    const text = 'YWFh'.repeat(1_500_000);
    expect(charCount(text)).toBe(6_000_000);
    expect(charCount('ab\r\n'.repeat(1_000_000))).toBe(3_000_000);
  });

  it('counts lines', () => {
    expect(lineCount('')).toBe(0);
    expect(lineCount('one')).toBe(1);
    expect(lineCount('one\ntwo')).toBe(2);
    expect(lineCount('one\n')).toBe(2);
  });

  it('bundles the three together', () => {
    expect(textStats('hé\n👋')).toEqual({ chars: 4, bytes: 8, lines: 2 });
  });
});

describe('errors', () => {
  it('shows ToolError messages as written', () => {
    const error = new ToolError('That is not valid.', {
      detail: 'Line 2',
      cause: new Error('inner'),
    });
    expect(describeError(error)).toEqual({
      message: 'That is not valid.',
      detail: 'Line 2',
      expected: true,
    });
    expect(error.cause).toBeInstanceOf(Error);
  });

  it('recognises a ToolError that crossed a worker boundary by name', () => {
    const revived = Object.assign(new Error('Enter a pattern.'), { name: 'ToolError' });
    expect(describeError(revived).expected).toBe(true);
    expect(describeError(revived).message).toBe('Enter a pattern.');
  });

  it('wraps unexpected errors in a generic lead-in', () => {
    expect(describeError(new TypeError('x is not a function'))).toEqual({
      message: 'Something went wrong while processing that.',
      detail: 'x is not a function',
      expected: false,
    });
    expect(describeError('plain string').detail).toBe('plain string');
    expect(describeError(undefined).detail).toBeUndefined();
  });

  it('detects cancellation', () => {
    const controller = new AbortController();
    expect(() => throwIfAborted(controller.signal)).not.toThrow();
    expect(() => throwIfAborted(undefined)).not.toThrow();
    controller.abort();
    try {
      throwIfAborted(controller.signal);
      throw new Error('should have thrown');
    } catch (error) {
      expect(isAbortError(error)).toBe(true);
    }
    expect(isAbortError(new Error('other'))).toBe(false);
  });
});
