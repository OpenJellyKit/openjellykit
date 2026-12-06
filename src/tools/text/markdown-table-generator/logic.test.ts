import { describe, expect, it } from 'vitest';
import { displayWidth, escapeCell, markdownTable } from './logic';
import type { Options } from './options';
import { s } from './strings';

const BASE: Options = { delimiter: 'auto', header: true, align: 'none', pretty: true };

const table = (text: string, options: Partial<Options> = {}) =>
  markdownTable(text, { ...BASE, ...options });

describe('making a table', () => {
  it('lines up a CSV table with a header row', () => {
    expect(table('Name,Age\nAda,36\nAlan,41')).toEqual({
      output: '| Name | Age |\n| ---- | --- |\n| Ada  | 36  |\n| Alan | 41  |\n',
      rows: 2,
      columns: 2,
      padded: 0,
    });
  });

  it('reads cells pasted from a spreadsheet (tabs) and other delimiters', () => {
    expect(table('a\tb\n1\t2').output).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |\n');
    expect(table('a;b\n1;2', { delimiter: 'semicolon', pretty: false }).output).toBe(
      '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
    );
  });

  it('writes a compact table when asked', () => {
    expect(table('x,y\nlong value,1', { pretty: false }).output).toBe(
      '| x | y |\n| --- | --- |\n| long value | 1 |\n',
    );
  });

  it('aligns every column', () => {
    expect(table('h\nabcde', { align: 'left' }).output).toBe('| h     |\n| :---- |\n| abcde |\n');
    expect(table('h\nabcde', { align: 'right' }).output).toBe('|     h |\n| ----: |\n| abcde |\n');
    expect(table('h\nabcde', { align: 'center' }).output).toBe('|   h   |\n| :---: |\n| abcde |\n');
    expect(table('h\nab', { align: 'center', pretty: false }).output).toBe(
      '| h |\n| :-: |\n| ab |\n',
    );
    expect(table('h\nab', { align: 'right', pretty: false }).output).toBe(
      '| h |\n| --: |\n| ab |\n',
    );
  });

  it('names the columns when the first row is data', () => {
    expect(table('1,2', { header: false, pretty: false }).output).toBe(
      '| Column 1 | Column 2 |\n| --- | --- |\n| 1 | 2 |\n',
    );
  });

  it('makes a header-only table from a single row', () => {
    expect(table('only,header')).toMatchObject({ rows: 0, columns: 2 });
  });

  it('escapes bars and turns line breaks inside quoted cells into <br>', () => {
    expect(escapeCell(' a | b ')).toBe('a \\| b');
    expect(table('h\n"two\nlines"', { pretty: false }).output).toBe(
      '| h |\n| --- |\n| two<br>lines |\n',
    );
    expect(table('h,i\n"a, b",c', { pretty: false }).output).toContain('| a, b | c |');
  });

  it('refuses a quote that never closes instead of swallowing the rest into one cell', () => {
    expect(() => table('name,note\nAda,"unfinished\nAlan,done\n')).toThrow(s.unclosedQuote);
  });

  it('fills out short rows and says how many', () => {
    const result = table('a,b,c\n1\n1,2,3', { pretty: false });
    expect(result.output).toBe('| a | b | c |\n| --- | --- | --- |\n| 1 |  |  |\n| 1 | 2 | 3 |\n');
    expect(result.padded).toBe(1);
    expect(s.padded(1, 3)).toBe(
      '1 row had fewer cells than the widest row and was filled out with empty cells to 3 columns.',
    );
  });

  it('skips blank lines and trims cells', () => {
    expect(table('a , b\n\n 1, 2 \n', { pretty: false }).output).toBe(
      '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
    );
  });

  it('measures wide characters so columns line up in a monospaced font', () => {
    expect(displayWidth('abc')).toBe(3);
    expect(displayWidth('日本')).toBe(4);
    expect(displayWidth('café')).toBe(4);
    expect(displayWidth('é')).toBe(1);
    expect(displayWidth('😀')).toBe(2);
    expect(displayWidth('👩‍👩‍👧')).toBe(2);
    expect(displayWidth('🚀')).toBe(2);
    expect(displayWidth('🫠')).toBe(2);
    expect(displayWidth('🇵🇹')).toBe(2);
    expect(displayWidth('🌍🚗🥑')).toBe(6);
    expect(table('名前,x\n日本語,1').output).toBe(
      '| 名前   | x   |\n| ------ | --- |\n| 日本語 | 1   |\n',
    );
  });

  it('keeps header names such as __proto__ as plain text', () => {
    expect(table('__proto__,constructor\n1,2', { pretty: false }).output).toBe(
      '| __proto__ | constructor |\n| --- | --- |\n| 1 | 2 |\n',
    );
  });

  it('refuses text with no rows', () => {
    expect(() => table('\n\n  \n')).toThrow(s.noRows);
  });

  it('handles a large table', () => {
    const rows = Array.from({ length: 50_000 }, (_, i) => `${i},value ${i},${i * 2}`);
    const result = table(['n,label,double', ...rows].join('\n'));
    expect(result.rows).toBe(50_000);
    expect(result.output.split('\n')).toHaveLength(50_003);
  });
});
