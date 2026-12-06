import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { combine, compile, fill, MAX_ROWS, mergeLetters, safeFileName } from './logic';
import type { Options } from './options';
import { s } from './strings';

const OPTIONS: Options = { delimiter: 'auto', separator: 'blank', fileName: 'letter-{{#}}' };

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('mergeLetters', () => {
  it('fills each placeholder from its column, one letter per row', async () => {
    const result = await mergeLetters(
      'Dear {{name}}, your order {{ order }} is ready.',
      'name,order\nAda,1042\nGrace,1043',
      OPTIONS,
    );
    expect(result.letters.map((letter) => letter.text)).toEqual([
      'Dear Ada, your order 1042 is ready.',
      'Dear Grace, your order 1043 is ready.',
    ]);
    expect(result.placeholders).toBe(2);
    expect(result.blanks).toBe(0);
    expect(result.letters.map((letter) => letter.name)).toEqual(['letter-1.txt', 'letter-2.txt']);
  });

  it('matches column names ignoring case and spaces, and by position', async () => {
    const result = await mergeLetters('{{NAME}} {{#2}} {{#}}', ' Name ,City\nAda,London', OPTIONS);
    expect(result.letters[0]?.text).toBe('Ada London 1');
  });

  it('uses the fallback for an empty cell and counts blanks without one', async () => {
    const result = await mergeLetters(
      'Hi {{name | there}}, see you in {{city}}.',
      'name,city\n,Paris\nAda,\n  ,Rome',
      OPTIONS,
    );
    expect(result.letters.map((letter) => letter.text)).toEqual([
      'Hi there, see you in Paris.',
      'Hi Ada, see you in .',
      'Hi there, see you in Rome.',
    ]);
    expect(result.blanks).toBe(1);
  });

  it('keeps quoted commas, line breaks and Unicode in cells', async () => {
    const result = await mergeLetters(
      '{{product}} for {{name}}',
      'name;product\nZoë 👋;"Lamp; brass"\n"Łukasz";"two\nlines"',
      { ...OPTIONS, delimiter: 'semicolon' },
    );
    expect(result.letters.map((letter) => letter.text)).toEqual([
      'Lamp; brass for Zoë 👋',
      'two\nlines for Łukasz',
    ]);
  });

  it('reads tab-separated data when detecting', async () => {
    const result = await mergeLetters('{{a}}-{{b}}', 'a\tb\n1\t2', OPTIONS);
    expect(result.letters[0]?.text).toBe('1-2');
  });

  it('names files from a pattern, safely and uniquely', async () => {
    const result = await mergeLetters('x', 'name\nAda Lovelace\n../etc/passwd\nAda Lovelace\n', {
      ...OPTIONS,
      fileName: '{{name}}',
    });
    expect(result.letters.map((letter) => letter.name)).toEqual([
      'Ada Lovelace.txt',
      '-etc-passwd.txt',
      'Ada Lovelace (2).txt',
    ]);
  });

  it('falls back to a numbered name when the pattern gives nothing', async () => {
    const result = await mergeLetters('x', 'name\n\n"   "', { ...OPTIONS, fileName: '{{name}}' });
    expect(result.letters.map((letter) => letter.name)).toEqual(['letter-1.txt']);
  });

  it('reports a template with no placeholders by count', async () => {
    const result = await mergeLetters('Same for all.', 'a\n1\n2', OPTIONS);
    expect(result.placeholders).toBe(0);
    expect(result.letters).toHaveLength(2);
  });

  it('keeps a column called __proto__', async () => {
    const result = await mergeLetters('{{__proto__}}!', '__proto__\nsafe', OPTIONS);
    expect(result.letters[0]?.text).toBe('safe!');
  });

  it('leaves unclosed braces as text', async () => {
    const result = await mergeLetters('{{name} and {name}} and {{name', 'name\nAda', OPTIONS);
    expect(result.letters[0]?.text).toBe('{{name} and {name}} and {{name');
  });

  it('explains every failure', async () => {
    expect((await failure(mergeLetters('', 'a\n1', OPTIONS))).message).toBe(s.needTemplate);
    expect((await failure(mergeLetters('x', '  ', OPTIONS))).message).toBe(s.needData);
    expect((await failure(mergeLetters('x', 'a,b', OPTIONS))).message).toBe(s.noRows);
    const unknown = await failure(mergeLetters('{{nmae}}', 'name,city\nAda,Paris', OPTIONS));
    expect(unknown.message).toBe('There is no column called “nmae”.');
    expect(unknown.detail).toBe('The columns are: name, city.');
    const empty = await failure(mergeLetters('Hello\n{{ }}', 'a\n1', OPTIONS));
    expect(empty.message).toBe(s.emptyPlaceholder);
    expect(empty.detail).toBe(s.emptyPlaceholderDetail(2));
    const badName = await failure(mergeLetters('x', 'a\n1', { ...OPTIONS, fileName: '{{b}}' }));
    expect(badName.message).toBe('There is no column called “b”.');
  });

  it('refuses more rows than it merges', async () => {
    const data = `n\n${'1\n'.repeat(MAX_ROWS + 1)}`;
    expect((await failure(mergeLetters('{{n}}', data, OPTIONS))).message).toBe(
      s.tooManyRows('10,000'),
    );
  });

  it('refuses output too large to hold', async () => {
    const template = `${'x'.repeat(4 * 1024 * 1024)}{{n}}`;
    const data = `n\n${'1\n'.repeat(9)}`;
    expect((await failure(mergeLetters(template, data, OPTIONS))).message).toBe(s.tooLarge);
  });

  it('merges ten thousand rows quickly', async () => {
    const rows = Array.from({ length: MAX_ROWS }, (_, index) => `Name ${index},${index}`);
    const started = performance.now();
    const result = await mergeLetters('Dear {{name}}, #{{id}}', `name,id\n${rows.join('\n')}`, {
      ...OPTIONS,
      fileName: '{{name}}',
    });
    expect(result.letters).toHaveLength(MAX_ROWS);
    expect(result.letters.at(-1)?.text).toBe('Dear Name 9999, #9999');
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('compile and fill', () => {
  it('splits text and placeholders', () => {
    const compiled = compile('a {{x|y}} b {{#}}', ['x']);
    expect(compiled).toEqual({
      parts: ['a ', { column: 0, fallback: 'y' }, ' b ', { column: 'row', fallback: null }],
      placeholders: 2,
    });
    expect(fill(compiled.parts, [''], 7)).toEqual({ text: 'a y b 7', blanks: 0 });
  });
});

describe('safeFileName', () => {
  it('replaces characters file systems refuse and trims dots', () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j', 1)).toBe('a-b-c-d-e-f-g-h-i-j.txt');
    expect(safeFileName('..hidden.', 1)).toBe('hidden.txt');
    expect(safeFileName('report.TXT', 1)).toBe('report.txt');
    expect(safeFileName('tab\there', 1)).toBe('tab-here.txt');
    expect(safeFileName('', 4)).toBe('letter-4.txt');
    expect(safeFileName('x'.repeat(300), 1)).toBe(`${'x'.repeat(100)}.txt`);
  });
});

describe('combine', () => {
  const letters = [
    { row: 1, name: 'a.txt', text: 'One' },
    { row: 2, name: 'b.txt', text: 'Two' },
  ];

  it('joins letters with the chosen separator', () => {
    expect(combine(letters, 'blank')).toBe('One\n\nTwo');
    expect(combine(letters, 'dashed')).toBe(`One\n\n${'-'.repeat(40)}\n\nTwo`);
    expect(combine(letters, 'page')).toBe('One\n\fTwo');
    expect(combine([], 'page')).toBe('');
  });
});
