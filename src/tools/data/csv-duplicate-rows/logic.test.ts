import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { findDuplicates } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  output: 'unique',
  keyColumns: '',
  ignoreCase: false,
  trim: true,
  header: true,
  delimiter: 'auto',
};
const run = (input: string, options: Partial<Options> = {}) =>
  findDuplicates(input, { ...base, ...options });

const ORDERS = [
  'id,email,item',
  '1,a@x.com,pen',
  '2,B@x.com,ink',
  '1,a@x.com,pen',
  '3,b@x.com,ink',
  '1, a@x.com ,pen',
].join('\n');

describe('findDuplicates', () => {
  it('removes exact duplicate rows, keeping the first and the header', () => {
    const result = run(ORDERS);
    expect(result.output).toBe('id,email,item\n1,a@x.com,pen\n2,B@x.com,ink\n3,b@x.com,ink');
    expect(result.summary).toBe('2 of 5 rows repeat an earlier row, in 1 group. 3 rows kept.');
    expect(result.tone).toBe('ok');
  });

  it('compares spaces exactly when trimming is off', () => {
    expect(run(ORDERS, { trim: false }).summary).toBe(
      '1 of 5 rows repeats an earlier row, in 1 group. 4 rows kept.',
    );
  });

  it('compares only the key columns, by name or number, and can ignore case', () => {
    expect(run(ORDERS, { keyColumns: 'item' }).output).toBe(
      'id,email,item\n1,a@x.com,pen\n2,B@x.com,ink',
    );
    expect(run(ORDERS, { keyColumns: '2' }).summary).toBe(
      '2 of 5 rows repeat an earlier row, in 1 group. 3 rows kept.',
    );
    expect(run(ORDERS, { keyColumns: 'EMAIL', ignoreCase: true }).summary).toBe(
      '3 of 5 rows repeat an earlier row, in 2 groups. 2 rows kept.',
    );
  });

  it('lists each duplicated group with its count and lines', () => {
    const result = run(ORDERS, { output: 'report', keyColumns: 'email', ignoreCase: true });
    expect(result.output).toBe('count,lines,email\n3,2 4 6,a@x.com\n2,3 5,B@x.com');
    expect(result.summary).toBe(
      '3 of 5 rows repeat an earlier row, in 2 groups. Each group is listed once, with its count and lines.',
    );
    expect(run(ORDERS, { output: 'report' }).output).toBe(
      'count,lines,id,email,item\n3,2 4 6,1,a@x.com,pen',
    );
  });

  it('works without a header row, naming columns by number', () => {
    const input = 'x;1\ny;2\nx;3';
    expect(run(input, { header: false, keyColumns: '1' }).output).toBe('x;1\ny;2');
    expect(run(input, { header: false, keyColumns: '1', output: 'report' }).output).toBe(
      'count;lines;column 1\n2;1 3;x',
    );
    expect(() => run(input, { header: false, keyColumns: 'name' })).toThrow(/not a column number/);
  });

  it('says so when there are no duplicates', () => {
    const result = run('a\n1\n2');
    expect(result.output).toBe('a\n1\n2');
    expect(result.summary).toBe('No duplicates in 2 rows.');
    expect(result.tone).toBe('info');
    expect(run('a\n1\n2', { output: 'report' }).output).toBe('count,lines,a');
  });

  it('treats composed and decomposed accents as equal, and keeps the original text', () => {
    const result = run('name\nJosé\nJosé\n😀\n😀');
    expect(result.output).toBe('name\nJosé\n😀');
  });

  it('copes with hostile names and values', () => {
    expect(
      run('__proto__,constructor\n__proto__,1\n__proto__,1', { keyColumns: '__proto__' }).output,
    ).toBe('__proto__,constructor\n__proto__,1');
  });

  it('keeps quoted values quoted in the output', () => {
    expect(run('a,b\n"x, y","1\n2"\n"x, y","1\n2"').output).toBe('a,b\n"x, y","1\n2"');
  });

  it('refuses unknown columns, a header alone, blank input and unclosed quotes', () => {
    expect(() => run(ORDERS, { keyColumns: 'phone' })).toThrow(
      'There is no column called “phone”.',
    );
    expect(() => run('a,b')).toThrow(s.headerOnly);
    expect(() => run('\n')).toThrow(s.noRows);
    expect(() => run('a\n"b')).toThrow(ToolError);
  });

  it('handles a large file', () => {
    const rows = Array.from({ length: 100_000 }, (_, index) => `${index % 1000},v${index % 1000}`);
    const result = run(`k,v\n${rows.join('\n')}`);
    expect(result.summary).toBe(
      '99,000 of 100,000 rows repeat an earlier row, in 1,000 groups. 1,000 rows kept.',
    );
  });
});
