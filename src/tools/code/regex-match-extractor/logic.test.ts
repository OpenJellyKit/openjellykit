import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { extract, formatRows, prepare } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults: Options = defaultValues(fields);
const run = (text: string, extra: Partial<Options>, limit?: number) =>
  extract(text, { ...defaults, ...extra }, limit);

describe('extracting', () => {
  it('pulls every email from the sample by default', () => {
    const result = run(s.sample, {});
    expect(result.output.split('\n')).toEqual([
      'ines.duarte@example.pt',
      'kwame@mensah.example.com',
      'billing@mensah.example.com',
      'support@shop.example',
      'ines.duarte@example.pt',
    ]);
    expect(result).toMatchObject({ count: 5, unique: 5, truncated: false });
  });

  it('removes duplicates when asked, keeping first-seen order', () => {
    const result = run(s.sample, { unique: true });
    expect(result.output.split('\n')).toEqual([
      'ines.duarte@example.pt',
      'kwame@mensah.example.com',
      'billing@mensah.example.com',
      'support@shop.example',
    ]);
    expect(result).toMatchObject({ count: 5, unique: 4 });
  });

  it('takes one group by number or by name', () => {
    expect(run(s.sample, { take: 'group', group: '1', unique: true }).output).toBe(
      'example.pt\nmensah.example.com\nshop.example',
    );
    expect(
      run('2026-03-14 and 1999-12-31', {
        pattern: String.raw`(?<year>\d{4})-(?<month>\d\d)-\d\d`,
        take: 'group',
        group: ' month ',
      }).output,
    ).toBe('03\n12');
  });

  it('takes all groups as tab-separated lines, CSV rows or JSON arrays', () => {
    const options = { pattern: String.raw`(\w+)=("[^"]*"|\S*)`, take: 'groups' } as const;
    const text = 'a=1 b="x, y" c=';
    expect(run(text, { ...options }).output).toBe('a\t1\nb\t"x, y"\nc\t');
    expect(run(text, { ...options, format: 'csv' }).output).toBe('a,1\nb,"""x, y"""\nc,');
    expect(JSON.parse(run(text, { ...options, format: 'json' }).output)).toEqual([
      ['a', '1'],
      ['b', '"x, y"'],
      ['c', ''],
    ]);
  });

  it('writes groups that did not take part as empty, or null in JSON', () => {
    const options = { pattern: String.raw`(a)|(b)`, take: 'groups' } as const;
    expect(run('ab', options).output).toBe('a\t\n\tb');
    expect(JSON.parse(run('ab', { ...options, format: 'json' }).output)).toEqual([
      ['a', null],
      [null, 'b'],
    ]);
    expect(
      JSON.parse(run('b', { ...options, take: 'group', group: '1', format: 'json' }).output),
    ).toEqual([null]);
  });

  it('writes a JSON array of strings for whole matches', () => {
    expect(JSON.parse(run('#one #two', { pattern: '#\\w+', format: 'json' }).output)).toEqual([
      '#one',
      '#two',
    ]);
  });

  it('applies the flags', () => {
    expect(run('Cat cat CAT', { pattern: 'cat' }).count).toBe(1);
    expect(run('Cat cat CAT', { pattern: 'cat', ignoreCase: true }).count).toBe(3);
    expect(run('a\nb', { pattern: '^\\w$' }).count).toBe(0);
    expect(run('a\nb', { pattern: '^\\w$', multiline: true }).count).toBe(2);
    expect(run('a\nb', { pattern: 'a.b' }).count).toBe(0);
    expect(run('a\nb', { pattern: 'a.b', dotAll: true }).count).toBe(1);
    expect(run('😀😀', { pattern: '^.$', unicode: false }).count).toBe(0);
    expect(run('😀', { pattern: '^.$', unicode: true }).output).toBe('😀');
  });

  it('handles Unicode text and quotes it properly in CSV', () => {
    expect(run('Zoë, Łukasz and 李雷', { pattern: '\\p{L}+', unicode: true }).output).toBe(
      'Zoë\nŁukasz\nand\n李雷',
    );
    expect(formatRows([['a\nb'], ['x']], 'csv', true)).toBe('"a\nb"\nx');
  });

  it('returns nothing when nothing matches, and for empty text', () => {
    expect(run('no digits', { pattern: '\\d' })).toEqual({
      output: '',
      count: 0,
      unique: 0,
      truncated: false,
    });
    expect(run('', { pattern: '\\d' }).count).toBe(0);
  });

  it('stops at the limit and says so', () => {
    const result = run('1 2 3 4 5', { pattern: '\\d' }, 3);
    expect(result).toMatchObject({ output: '1\n2\n3', count: 3, truncated: true });
  });

  it('copes with a large input', () => {
    const result = run('id-123 '.repeat(100_000), { pattern: '\\d+' });
    expect(result.count).toBe(100_000);
  });
});

describe('errors', () => {
  const message = (options: Partial<Options>) => {
    try {
      prepare({ ...defaults, ...options });
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      return (error as ToolError).message;
    }
    return undefined;
  };

  it('reports a missing or invalid pattern', () => {
    expect(message({ pattern: '' })).toBe('Enter a pattern.');
    expect(message({ pattern: '[a' })).toBe('That pattern is not a valid regular expression.');
  });

  it('reports group choices the pattern cannot satisfy', () => {
    expect(message({ pattern: 'abc', take: 'groups' })).toBe('This pattern has no capture groups.');
    expect(message({ pattern: '(a)', take: 'group', group: '' })).toBe(
      'Enter a group number or name.',
    );
    expect(message({ pattern: '(a)', take: 'group', group: '2' })).toBe(
      'There is no group 2: this pattern has 1 group.',
    );
    expect(message({ pattern: '(a)(b)', take: 'group', group: '0' })).toBe(
      'There is no group 0: this pattern has 2 groups.',
    );
    expect(message({ pattern: '(?<x>a)', take: 'group', group: 'y' })).toBe(
      'This pattern has no group named “y”.',
    );
    expect(message({ pattern: '(a)', take: 'group', group: '__proto__' })).toBe(
      'This pattern has no group named “__proto__”.',
    );
  });

  it('accepts a group named __proto__', () => {
    expect(
      run('xy', { pattern: '(?<__proto__>x)', take: 'group', group: '__proto__' }).output,
    ).toBe('x');
  });
});
