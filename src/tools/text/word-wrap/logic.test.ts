import { describe, expect, it } from 'vitest';
import { columns, wordWrap } from './logic';
import type { Options } from './options';
import { s } from './strings';

const WRAP: Options = { mode: 'wrap', width: 10, breakLongWords: false, keepIndent: true };

const wrap = (text: string, options: Partial<Options> = {}) =>
  wordWrap(text, { ...WRAP, ...options }).output;
const unwrap = (text: string) => wordWrap(text, { ...WRAP, mode: 'unwrap' }).output;

describe('wrapping', () => {
  it('breaks at the last space that fits', () => {
    expect(wrap('the quick brown fox jumps')).toBe('the quick\nbrown fox\njumps');
    expect(wrap('aaaa bbbbb', { width: 10 })).toBe('aaaa bbbbb');
    expect(wrap('aaaa bbbbbb', { width: 10 })).toBe('aaaa\nbbbbbb');
  });

  it('reports what it did', () => {
    expect(wordWrap('the quick brown fox jumps\nok', WRAP)).toEqual({
      mode: 'wrap',
      output: 'the quick\nbrown fox\njumps\nok',
      changed: 1,
      longest: 9,
      overflow: 0,
    });
  });

  it('never produces a line longer than the width when every word fits', () => {
    const text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.';
    for (const width of [12, 13, 20, 33, 79]) {
      const out = wrap(text, { width }).split('\n');
      for (const line of out) expect(columns(line)).toBeLessThanOrEqual(width);
      expect(out.join(' ')).toBe(text);
    }
  });

  it('leaves lines that already fit exactly as they were, trailing spaces included', () => {
    expect(wrap('short  \n\nalso short')).toBe('short  \n\nalso short');
  });

  it('keeps existing line breaks, their style and a final newline', () => {
    expect(wrap('one two three four\r\nfive\r\n')).toBe('one two\r\nthree four\r\nfive\r\n');
  });

  it('keeps the spacing between words that stay on one line', () => {
    expect(wrap('a.  b.  c.  d.  e.', { width: 8 })).toBe('a.  b.\nc.  d.\ne.');
  });

  it('indents continuation lines like the first, or not', () => {
    expect(wrap('    alpha beta gamma', { width: 14 })).toBe('    alpha beta\n    gamma');
    expect(wrap('    alpha beta gamma', { width: 14, keepIndent: false })).toBe(
      '    alpha beta\ngamma',
    );
  });

  it('drops an indent that would leave no room on continuation lines', () => {
    expect(wrap('          aa bb', { width: 10 })).toBe('          aa\nbb');
  });

  it('counts a tab as four columns', () => {
    expect(columns('\tab')).toBe(6);
    expect(wrap('\tone two', { width: 8 })).toBe('\tone\n\ttwo');
  });

  it('leaves a word longer than the line whole, and says so', () => {
    const result = wordWrap('see https://example.com/long/path now', { ...WRAP, width: 10 });
    expect(result.output).toBe('see\nhttps://example.com/long/path\nnow');
    expect(result.mode === 'wrap' && result.overflow).toBe(1);
  });

  it('breaks long words when asked', () => {
    expect(wrap('abcdefghijklmnopqrstuvwxyz', { breakLongWords: true })).toBe(
      'abcdefghij\nklmnopqrst\nuvwxyz',
    );
    expect(wrap('hi abcdefghijkl', { breakLongWords: true })).toBe('hi\nabcdefghij\nkl');
  });

  it('measures and breaks by visible characters, not code units', () => {
    expect(wrap('café naïve 😀😀 日本語', { width: 10 })).toBe('café naïve\n😀😀 日本語');
    const family = '👩‍👩‍👧‍👦';
    expect(columns(family.repeat(3))).toBe(3);
    expect(wrap(family.repeat(5), { width: 2, breakLongWords: true })).toBe(
      `${family.repeat(2)}\n${family.repeat(2)}\n${family}`,
    );
    expect(wrap('ééé', { width: 2, breakLongWords: true })).toBe('éé\né');
  });

  it('handles empty and blank input', () => {
    expect(wrap('')).toBe('');
    expect(wrap('\n\n')).toBe('\n\n');
    expect(wrap('                      ')).toBe('                      ');
  });

  it('works at the narrowest width', () => {
    expect(wrap('a b c', { width: 1 })).toBe('a\nb\nc');
    expect(wrap('abc', { width: 1, breakLongWords: true })).toBe('a\nb\nc');
  });

  it('rejects a width out of range', () => {
    expect(() => wrap('a', { width: 0 })).toThrow(s.badWidth);
    expect(() => wrap('a', { width: 1001 })).toThrow(s.badWidth);
    expect(() => wrap('a', { width: Number.NaN })).toThrow(s.badWidth);
  });

  it('wraps a large text quickly', () => {
    const text = 'word '.repeat(200_000);
    const started = Date.now();
    const out = wrap(text, { width: 80 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(out.split('\n').length).toBe(Math.ceil(200_000 / 16));
  });

  it('breaks one huge unbroken word into pieces', () => {
    const out = wrap('x'.repeat(100_000), { width: 100, breakLongWords: true }).split('\n');
    expect(out).toHaveLength(1000);
    expect(out.every((line) => line.length === 100)).toBe(true);
  });

  it('breaks a huge non-ASCII word without freezing the page', () => {
    const text = 'é'.repeat(2_500_000);
    const started = Date.now();
    const out = wrap(text, { width: 80, breakLongWords: true }).split('\n');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(out).toHaveLength(Math.ceil(2_500_000 / 80));
    expect(out[0]).toBe('é'.repeat(80));
  });
});

describe('unwrapping', () => {
  it('joins the lines of each paragraph with a space', () => {
    expect(unwrap('the quick\nbrown fox\njumps\n\nnext\n  para')).toBe(
      'the quick brown fox jumps\n\nnext para',
    );
    expect(wordWrap('a\nb\nc', { ...WRAP, mode: 'unwrap' })).toMatchObject({ joined: 2 });
  });

  it('undoes wrapping', () => {
    const text = 'The quick brown fox jumps over the lazy dog, then naps in the sun.';
    expect(unwrap(wrap(text, { width: 12 }))).toBe(text);
  });

  it('keeps list items on their own lines', () => {
    expect(unwrap('Shopping:\n- eggs\n- flour and\n  sugar\n1. one\n2) two')).toBe(
      'Shopping:\n- eggs\n- flour and sugar\n1. one\n2) two',
    );
  });

  it('joins Chinese and Japanese lines without a space', () => {
    expect(unwrap('日本語の\n文章です')).toBe('日本語の文章です');
    expect(unwrap('Ünïcödé\ntëxt 😀')).toBe('Ünïcödé tëxt 😀');
  });

  it('keeps line endings and the first indentation', () => {
    expect(unwrap('  a\r\nb\r\n\r\nc\r\n')).toBe('  a b\r\n\r\nc\r\n');
  });

  it('handles empty input and text with nothing to join', () => {
    expect(wordWrap('', { ...WRAP, mode: 'unwrap' })).toEqual({
      mode: 'unwrap',
      output: '',
      joined: 0,
    });
    expect(unwrap('one\n\ntwo')).toBe('one\n\ntwo');
  });
});

describe('messages', () => {
  it('reads naturally', () => {
    expect(s.wrapped(0, 12)).toBe('Every line already fits. The longest is 12 columns.');
    expect(s.wrapped(3, 1)).toBe('Wrapped 3 lines. The longest line is now 1 column.');
    expect(s.unwrapped(1)).toBe('Joined 1 line break inside paragraphs.');
    expect(s.overflow(2, 40)).toContain('2 lines still run past 40 columns');
  });
});
