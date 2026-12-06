import { describe, expect, it } from 'vitest';
import { mergeColumns, type MergeOptions } from './logic';

const base: MergeOptions = {
  columns: 'first, last',
  separator: ' ',
  name: 'full_name',
  skipEmpty: true,
  trim: true,
  keep: true,
  position: 'end',
  delimiter: 'auto',
  header: true,
};

const run = async (csv: string, options: Partial<MergeOptions> = {}) =>
  mergeColumns(csv, { ...base, ...options });

const people = 'first,last,city\nAda,Lovelace,London\nZoë, Martín ,"Madrid, ES"';

describe('mergeColumns', () => {
  it('adds the merged column at the end (a known answer)', async () => {
    const result = await run(people);
    expect(result.output).toBe(
      'first,last,city,full_name\nAda,Lovelace,London,Ada Lovelace\nZoë," Martín ","Madrid, ES",Zoë Martín',
    );
    expect(result.summary).toBe('2 columns merged in 2 rows.');
  });

  it('replaces the merged columns where the first one was', async () => {
    const result = await run(people, { keep: false, position: 'start' });
    expect(result.output.split('\n')[0]).toBe('full_name,city');
    expect(result.output.split('\n')[1]).toBe('Ada Lovelace,London');
  });

  it('puts the new column before the first chosen one when keeping originals', async () => {
    const result = await run(people, {
      columns: 'city, first',
      position: 'start',
      separator: ' / ',
    });
    expect(result.output.split('\n')[0]).toBe('full_name,first,last,city');
    expect(result.output.split('\n')[1]).toBe('London / Ada,Ada,Lovelace,London');
  });

  it('skips empty values or keeps them, and can leave spaces alone', async () => {
    const csv = 'a,b,c\nx,,z';
    expect((await run(csv, { columns: 'a,b,c', separator: '-' })).output).toContain('x,,z,x-z');
    expect(
      (await run(csv, { columns: 'a,b,c', separator: '-', skipEmpty: false })).output,
    ).toContain('x,,z,x--z');
    expect((await run('a,b\n x , y ', { columns: 'a,b', trim: false })).output).toContain(
      '" x "," y "," x   y "',
    );
  });

  it('takes columns by position and works without a header', async () => {
    const result = await run('1,2,3\n4,5,6', { header: false, columns: '#3, #1', separator: '|' });
    expect(result.output).toBe('1,2,3,3|1\n4,5,6,6|4');
  });

  it('keeps the delimiter it read, and tabs in the separator', async () => {
    const result = await run('a;b\nx;y', { columns: 'a,b', separator: '\\t' });
    expect(result.output).toBe('a;b;full_name\nx;y;x\ty');
  });

  it('gives the new column a free name', async () => {
    const result = await run('merged,b\n1,2', { columns: 'merged, b', name: 'merged' });
    expect(result.output.split('\n')[0]).toBe('merged,b,merged_2');
    expect((await run('a,b\n1,2', { columns: 'a,b', name: ' ' })).output).toContain('a,b,merged');
  });

  it('quotes merged values that need it', async () => {
    const result = await run('a,b\n"x","y"', { columns: 'a,b', separator: ', ' });
    expect(result.output).toBe('a,b,full_name\nx,y,"x, y"');
  });

  it('explains a missing or unknown column', async () => {
    await expect(run(people, { columns: 'first' })).rejects.toThrow(
      'Choose at least two columns to merge.',
    );
    await expect(run(people, { columns: 'first, surname' })).rejects.toThrow(
      'There is no column called “surname”.',
    );
  });

  it('handles a large file', async () => {
    const csv = ['a,b', ...Array.from({ length: 50000 }, (_, i) => `${i},${i * 2}`)].join('\n');
    const result = await run(csv, { columns: 'a,b' });
    expect(result.summary).toBe('2 columns merged in 50,000 rows.');
  });
});
