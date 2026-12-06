import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { splitText } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults: Options = defaultValues(fields);
const split = (text: string, extra: Partial<Options> = {}) =>
  splitText(text, { ...defaults, ...extra });

describe('splitting', () => {
  it('splits the sample into clean ingredients', () => {
    const result = split(s.sample);
    expect(result.output.split('\n')).toEqual([
      'Ingredients: flour',
      'sugar',
      'butter',
      'eggs',
      'vanilla extract',
      'baking powder',
      'a pinch of salt',
    ]);
    expect(result).toMatchObject({ pieces: 7, dropped: 2, matched: true });
  });

  it('keeps empty pieces and surrounding space when asked', () => {
    expect(split('a, ,b,', { pattern: ',', trim: false, dropEmpty: false }).output).toBe(
      'a\n \nb\n',
    );
    expect(split('a, ,b,', { pattern: ',', trim: true, dropEmpty: false }).output).toBe('a\n\nb\n');
    expect(split('a, ,b,', { pattern: ',', trim: false, dropEmpty: true }).output).toBe('a\n \nb');
  });

  it('lists delimiters between pieces when asked', () => {
    expect(split('1+2-3', { pattern: '[+-]', keepDelimiters: true, format: 'json' }).output).toBe(
      JSON.stringify(['1', '+', '2', '-', '3'], null, 2),
    );
  });

  it('writes a JSON array, which keeps pieces that contain line breaks intact', () => {
    const result = split('first line\nsecond|third', { pattern: '\\|', format: 'json' });
    expect(JSON.parse(result.output)).toEqual(['first line\nsecond', 'third']);
  });

  it('agrees with String.prototype.split when trimming and dropping are off', () => {
    const plain = { trim: false, dropEmpty: false, format: 'json' } as const;
    const cases: [string, string][] = [
      ['a1b22c333', '\\d+'],
      ['', ','],
      ['😀a😀', 'a'],
    ];
    for (const [text, pattern] of cases) {
      expect(JSON.parse(split(text, { ...plain, pattern }).output)).toEqual(
        text.split(new RegExp(pattern)),
      );
    }
  });

  it('applies the flags', () => {
    expect(split('aXbxc', { pattern: 'x' }).pieces).toBe(2);
    expect(split('aXbxc', { pattern: 'x', ignoreCase: true }).pieces).toBe(3);
    expect(split('one\ntwo', { pattern: '^', multiline: true }).output).toBe('one\ntwo');
    expect(split('1\n2', { pattern: '1.' }).matched).toBe(false);
    expect(split('1\n2', { pattern: '1.', dotAll: true }).output).toBe('2');
    expect(split('😀x😀', { pattern: '(?:)', unicode: true, format: 'json' }).output).toBe(
      JSON.stringify(['😀', 'x', '😀'], null, 2),
    );
  });

  it('reports a text the pattern never matched', () => {
    expect(split('no separators here', { pattern: ',' })).toEqual({
      output: 'no separators here',
      pieces: 1,
      dropped: 0,
      matched: false,
    });
  });

  it('gives nothing for empty text', () => {
    expect(split('')).toMatchObject({ output: '', pieces: 0, dropped: 1, matched: false });
    expect(split('', { format: 'json' }).output).toBe('[]');
  });

  it('splits a large text', () => {
    const result = split('item; '.repeat(200_000));
    expect(result.pieces).toBe(200_000);
  });
});

describe('errors', () => {
  it('asks for a pattern and rejects an invalid one', () => {
    expect(() => split('a', { pattern: '' })).toThrow('Enter a pattern.');
    expect(() => split('a', { pattern: '(' })).toThrow(ToolError);
    expect(() => split('a', { pattern: '(' })).toThrow(
      'That pattern is not a valid regular expression.',
    );
  });
});
