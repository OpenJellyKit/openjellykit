import { describe, expect, it } from 'vitest';
import { MAX_OUTPUT_MB, repeatText } from './logic';
import type { Options } from './options';
import { s } from './strings';

const BASE: Options = { count: 3, separator: 'newline', custom: ' | ' };

const repeat = (text: string, options: Partial<Options> = {}) =>
  repeatText(text, { ...BASE, ...options });

describe('repeating text', () => {
  it('repeats with each separator', () => {
    expect(repeat('ab').output).toBe('ab\nab\nab');
    expect(repeat('ab', { separator: 'space' }).output).toBe('ab ab ab');
    expect(repeat('ab', { separator: 'none' }).output).toBe('ababab');
    expect(repeat('ab', { separator: 'comma' }).output).toBe('ab, ab, ab');
    expect(repeat('ab', { separator: 'custom' }).output).toBe('ab | ab | ab');
  });

  it('reads escapes in a custom separator', () => {
    expect(repeat('x', { separator: 'custom', custom: '\\t' }).output).toBe('x\tx\tx');
    expect(repeat('x', { separator: 'custom', custom: '\\\\' }).output).toBe('x\\x\\x');
    expect(repeat('x', { separator: 'custom', custom: '' }).output).toBe('xxx');
  });

  it('reports copies and characters as a reader counts them', () => {
    expect(repeat('😀é', { separator: 'none', count: 4 })).toEqual({
      output: '😀é😀é😀é😀é',
      count: 4,
      characters: 8,
    });
    expect(repeat('👩‍👩‍👧', { count: 2 }).characters).toBe(3);
  });

  it('repeats multi-line text and empty text', () => {
    expect(repeat('a\nb', { count: 2, separator: 'newline' }).output).toBe('a\nb\na\nb');
    expect(repeat('', { count: 3, separator: 'comma' }).output).toBe(', , ');
  });

  it('works at both ends of the count', () => {
    expect(repeat('solo', { count: 1 }).output).toBe('solo');
    const many = repeat('a', { count: 100_000, separator: 'none' });
    expect(many.output).toHaveLength(100_000);
  });

  it('rejects counts out of range', () => {
    for (const count of [0, -1, 1.5, 100_001, Number.NaN]) {
      expect(() => repeat('a', { count })).toThrow(s.badCount);
    }
  });

  it('refuses to build more than the output limit, before building it', () => {
    const big = 'x'.repeat(200);
    expect(() => repeat(big, { count: 100_000 })).toThrow(s.tooLong(MAX_OUTPUT_MB));
    expect(repeat('x'.repeat(100), { count: 100_000, separator: 'none' }).output).toHaveLength(
      10_000_000,
    );
  });

  it('counts multi-byte text against the limit in bytes', () => {
    expect(() => repeat('日'.repeat(40), { count: 100_000, separator: 'none' })).toThrow(
      s.tooLong(MAX_OUTPUT_MB),
    );
  });

  it('describes the result', () => {
    expect(s.repeated(1, 4)).toBe('1 copy, 4 characters in all.');
    expect(s.repeated(3, 12000)).toBe('3 copies, 12,000 characters in all.');
  });
});
