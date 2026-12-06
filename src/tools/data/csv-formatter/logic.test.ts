import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatCsv } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  delimiter: 'auto',
  quoting: 'minimal',
  trim: true,
  rowLength: 'pad',
  lineEnding: 'lf',
};
const format = (input: string, options: Partial<Options> = {}) =>
  formatCsv(input, { ...base, ...options });

describe('formatCsv', () => {
  it('normalises quoting, trims values and unifies line endings', () => {
    const result = format('"a" , b ,"c"\r\n 1,"2"  ,3\r4, "x, y" ,"z""q"');
    expect(result.output).toBe('a,b,c\n1,2,3\n4,"x, y","z""q"');
    expect(result.tone).toBe('ok');
    expect(result.summary).toBe('3 rows of up to 3 fields tidied. 2 values trimmed.');
  });

  it('pads short rows to the longest row by default', () => {
    const result = format('a,b,c\n1\n2,3,4,5');
    expect(result.output).toBe('a,b,c,\n1,,,\n2,3,4,5');
    expect(result.summary).toBe(
      '3 rows of up to 4 fields tidied. 2 short rows padded with empty fields.',
    );
  });

  it('fits rows to the first row, warning when values are lost', () => {
    const result = format('a,b\n1\n2,3,4,\n5,6,,', { rowLength: 'fit' });
    expect(result.output).toBe('a,b\n1,\n2,3\n5,6');
    expect(result.tone).toBe('warn');
    expect(result.summary).toBe(
      "4 rows of up to 2 fields tidied. 1 short row padded with empty fields. 2 long rows cut to the first row's length, removing 1 non-empty value.",
    );
    expect(format('a,b\n1,2,,', { rowLength: 'fit' }).summary).toContain(
      'only empty fields were removed',
    );
  });

  it('leaves uneven rows alone when asked', () => {
    expect(format('a,b\n1', { rowLength: 'keep' }).output).toBe('a,b\n1');
  });

  it('quotes every field and writes CRLF on request, keeping the delimiter', () => {
    expect(format('a;b\n1;', { quoting: 'all', lineEnding: 'crlf' }).output).toBe(
      '"a";"b"\r\n"1";""',
    );
    expect(format('a\tb\n"1"\t2').output).toBe('a\tb\n1\t2');
  });

  it('keeps spaces when trimming is off, and then reads quotes strictly', () => {
    const result = format(' a , "b"', { trim: false });
    expect(result.output).toBe(' a ," ""b"""');
    expect(result.tone).toBe('warn');
  });

  it('removes blank lines and a byte order mark, and says so', () => {
    const result = format('﻿a,b\n\n\n1,2\n');
    expect(result.output).toBe('a,b\n1,2');
    expect(result.summary).toBe('2 rows of up to 2 fields tidied. 2 blank lines removed.');
  });

  it('keeps Unicode and multi-line values intact', () => {
    expect(format('名前,メモ\n"Zoë 😀","line 1\nline 2"').output).toBe(
      '名前,メモ\nZoë 😀,"line 1\nline 2"',
    );
  });

  it('reports misplaced quotes and keeps them', () => {
    const result = format('size,item\n5" pipe,elbow');
    expect(result.output).toBe('size,item\n"5"" pipe",elbow');
    expect(result.tone).toBe('warn');
    expect(result.summary).toContain(s.quoteFaults(1, 2));
  });

  it('refuses an unclosed quote', () => {
    expect(() => format('a\n"b')).toThrow(ToolError);
    expect(() => format('a\n"b')).toThrow(s.unclosedQuote);
  });

  it('refuses blank input', () => {
    expect(() => format('\n\n')).toThrow(s.noRows);
  });

  it('formats a large file', () => {
    const input = 'id, name ,note\n' + '1, Ada ,"hi, there"\n'.repeat(60_000);
    const result = format(input);
    expect(result.output.split('\n')).toHaveLength(60_001);
    expect(result.summary).toContain('60,001 rows');
  });
});
