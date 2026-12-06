import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { ToolError } from '@/lib/errors';
import { lineNumbers } from './logic';
import type { Options } from './options';
import { s } from './strings';

const ADD: Options = { mode: 'add', start: 1, separator: 'dot', padding: 'none', skipBlank: false };
const STRIP: Options = { ...ADD, mode: 'strip' };

const add = (text: string, options: Partial<Options> = {}) =>
  lineNumbers(text, { ...ADD, ...options }).output;

describe('adding numbers', () => {
  it('numbers every line from 1 with a full stop', () => {
    expect(add('a\nb\nc')).toBe('1. a\n2. b\n3. c');
    expect(lineNumbers('a\nb\nc', ADD)).toMatchObject({ mode: 'add', count: 3, first: 1, last: 3 });
  });

  it('uses each separator', () => {
    expect(add('x', { separator: 'colon' })).toBe('1: x');
    expect(add('x', { separator: 'paren' })).toBe('1) x');
    expect(add('x', { separator: 'pipe' })).toBe('1 | x');
    expect(add('x', { separator: 'tab' })).toBe('1\tx');
    expect(add('x', { separator: 'space' })).toBe('1 x');
  });

  it('starts where asked, including zero', () => {
    expect(add('a\nb', { start: 0 })).toBe('0. a\n1. b');
    expect(add('a\nb', { start: 99 })).toBe('99. a\n100. b');
  });

  it('pads to the width of the last number', () => {
    const ten = Array.from({ length: 10 }, (_, i) => String.fromCharCode(97 + i)).join('\n');
    expect(add(ten, { padding: 'zeros' }).split('\n').slice(0, 1)).toEqual(['01. a']);
    expect(add(ten, { padding: 'spaces' }).split('\n')[9]).toBe('10. j');
    expect(add(ten, { padding: 'spaces' }).split('\n')[0]).toBe(' 1. a');
    expect(add('a\nb', { padding: 'zeros', start: 9 })).toBe('09. a\n10. b');
  });

  it('can skip blank lines without counting them', () => {
    expect(add('a\n\n  \nb', { skipBlank: true })).toBe('1. a\n\n  \n2. b');
    expect(add('a\n\nb')).toBe('1. a\n2. \n3. b');
  });

  it('keeps line endings, a final newline and Unicode', () => {
    expect(add('añ\r\n日本\r\n👋\r\n')).toBe('1. añ\r\n2. 日本\r\n3. 👋\r\n');
  });

  it('gives nothing for empty input', () => {
    expect(add('')).toBe('');
    expect(lineNumbers('', ADD)).toMatchObject({ count: 0 });
  });

  it('rejects a start out of range', () => {
    expect(() => add('a', { start: -1 })).toThrow(new ToolError(s.tooLarge));
    expect(() => add('a', { start: Number.NaN })).toThrow(ToolError);
  });

  it('numbers a large text', () => {
    const text = 'row\n'.repeat(250_000);
    const lines = add(text).split('\n');
    expect(lines[249_999]).toBe('250000. row');
  });
});

describe('removing numbers', () => {
  it('strips numbering in each style this tool writes', () => {
    for (const separator of ['dot', 'colon', 'paren', 'pipe', 'tab', 'space'] as const) {
      for (const padding of ['none', 'zeros', 'spaces'] as const) {
        const original = Array.from({ length: 12 }, (_, i) => `  item ${i}`).join('\n');
        const numbered = add(original, { separator, padding });
        expect(lineNumbers(numbered, STRIP).output).toBe(original);
      }
    }
  });

  it('keeps blank lines and counts the stripped ones', () => {
    expect(lineNumbers('1. a\n\n2. b\n', STRIP)).toEqual({
      mode: 'strip',
      output: 'a\n\nb\n',
      count: 2,
    });
  });

  it('strips common hand-written styles', () => {
    expect(lineNumbers('1) one\n2] two\n3 three\n4', STRIP).output).toBe('one\ntwo\nthree\n');
  });

  it('leaves the text alone when a line is not numbered', () => {
    const text = '1. a\n3.14 is pi\n3. c';
    expect(lineNumbers(text, STRIP)).toEqual({
      mode: 'unchanged',
      output: text,
      firstUnnumbered: 2,
    });
    expect(lineNumbers('intro\n1. a', STRIP)).toMatchObject({ firstUnnumbered: 1 });
  });

  it(
    'takes time in proportion to a hostile line',
    () => {
      const hostile = (size: number) => `1${' '.repeat(size)}x\n`.repeat(20);
      expect(lineNumbers(hostile(100_000), STRIP)).toMatchObject({ mode: 'strip', count: 20 });
      const growth = measureGrowth(hostile, (text) => lineNumbers(text, STRIP), {
        start: 50,
        max: 100_000,
      });
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('review probes', () => {
  it('round-trips every separator and padding', () => {
    const text = 'alpha\n  indented\n\n3.14 pi\n' + 'x\n'.repeat(12);
    for (const separator of ['dot', 'colon', 'paren', 'pipe', 'tab', 'space'] as const) {
      for (const padding of ['none', 'zeros', 'spaces'] as const) {
        const numbered = add(text, { separator, padding });
        expect(lineNumbers(numbered, STRIP).output).toBe(text);
      }
    }
  });
  it('rejects a NaN start, keeps CRLF and handles empty text', () => {
    expect(() => add('a', { start: Number.NaN })).toThrow(ToolError);
    expect(add('a\r\nb\r\n')).toBe('1. a\r\n2. b\r\n');
    expect(add('')).toBe('');
  });
});
