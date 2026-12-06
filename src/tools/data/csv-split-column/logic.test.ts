import { describe, expect, it } from 'vitest';
import {
  parseWidths,
  splitByWidths,
  splitBySeparator,
  splitColumn,
  type SplitOptions,
} from './logic';

const base: SplitOptions = {
  column: 'name',
  mode: 'separator',
  separator: ' ',
  maxParts: 2,
  widths: '3, 4',
  names: '',
  trim: true,
  keep: false,
  delimiter: 'auto',
  header: true,
};

const run = (csv: string, options: Partial<SplitOptions> = {}) =>
  splitColumn(csv, { ...base, ...options });

const people = 'id,name,city\n1,Ada Lovelace,London\n2,Lars Erik Berg,Oslo\n3,Plato,Athens';

describe('splitColumn', () => {
  it('splits a name into two columns in place (a known answer)', async () => {
    const result = await run(people);
    expect(result.output).toBe(
      'id,name_1,name_2,city\n1,Ada,Lovelace,London\n2,Lars,Erik Berg,Oslo\n3,Plato,,Athens',
    );
    expect(result.summary).toBe('3 rows split into 2 columns.');
  });

  it('splits on every separator with no limit, padding short rows', async () => {
    const result = await run(people, { maxParts: 0, names: 'first, middle, last' });
    expect(result.output.split('\n')[0]).toBe('id,first,middle,last,city');
    expect(result.output.split('\n')[1]).toBe('1,Ada,Lovelace,,London');
    expect(result.output.split('\n')[2]).toBe('2,Lars,Erik,Berg,Oslo');
  });

  it('keeps the original column when asked', async () => {
    const result = await run(people, { keep: true });
    expect(result.output.split('\n')[0]).toBe('id,name,name_1,name_2,city');
  });

  it('splits by fixed widths, keeping leftovers', async () => {
    const result = await run('code\nABC1234XY\nDEF56', {
      column: 'code',
      mode: 'widths',
      widths: '3 4',
    });
    expect(result.output).toBe('code_1,code_2,code_3\nABC,1234,XY\nDEF,56,');
  });

  it('uses a typed tab, and leaves spaces when trimming is off', async () => {
    const tabbed = await run('v\n"a\tb"', { column: 'v', separator: '\\t' });
    expect(tabbed.output).toBe('v_1,v_2\na,b');
    const spaced = await run('v\n"a , b"', { column: 'v', separator: ',', trim: false });
    expect(spaced.output).toBe('v_1,v_2\n"a "," b"');
  });

  it('works by position without a header, keeping the delimiter', async () => {
    const result = await run('1;x-y\n2;z', { header: false, column: '#2', separator: '-' });
    expect(result.output).toBe('1;x;y\n2;z;');
  });

  it('keeps emoji and accents whole', async () => {
    const result = await run('v\n😀é東京', { column: 'v', mode: 'widths', widths: '1,1' });
    expect(result.output).toBe('v_1,v_2,v_3\n😀,é,東京');
  });

  it('explains bad settings', async () => {
    await expect(run(people, { separator: '' })).rejects.toThrow('Enter a separator to split on.');
    await expect(run(people, { mode: 'widths', widths: ' ' })).rejects.toThrow(
      'Enter at least one width, such as 3, 4.',
    );
    await expect(run(people, { mode: 'widths', widths: '3, 0' })).rejects.toThrow(
      '“0” is not a width. Use whole numbers from 1 to 10000.',
    );
    await expect(run(people, { column: 'surname' })).rejects.toThrow(
      'There is no column called “surname”.',
    );
  });

  it('refuses a split that would make hundreds of columns', async () => {
    const csv = `v\n"${'a,'.repeat(600)}"`;
    await expect(run(csv, { column: 'v', separator: ',', maxParts: 0 })).rejects.toThrow(
      'That split makes 601 columns; this tool makes at most 500.',
    );
  });

  it('handles a large file', async () => {
    const csv = ['name', ...Array.from({ length: 80000 }, (_, i) => `a${i} b${i}`)].join('\n');
    const result = await run(csv);
    expect(result.summary).toBe('80,000 rows split into 2 columns.');
  });
});

describe('helpers', () => {
  it('splits with a limit', () => {
    expect(splitBySeparator('a-b-c-d', '-', 2)).toEqual(['a', 'b-c-d']);
    expect(splitBySeparator('a-b', '-', 5)).toEqual(['a', 'b']);
    expect(splitBySeparator('a::b', '::', 0)).toEqual(['a', 'b']);
  });

  it('cuts by widths and reads widths', () => {
    expect(splitByWidths('', [2])).toEqual(['']);
    expect(splitByWidths('abcdef', [2, 2])).toEqual(['ab', 'cd', 'ef']);
    expect(parseWidths('2, 3;4')).toEqual([2, 3, 4]);
  });

  it('never cuts an emoji or an accented letter in half', () => {
    expect(splitByWidths('👍🏽ab', [1, 1])).toEqual(['👍🏽', 'a', 'b']);
    expect(splitByWidths('état', [1])).toEqual(['é', 'tat']);
    expect(splitByWidths('👨‍👩‍👧x', [1])).toEqual(['👨‍👩‍👧', 'x']);
  });
});
