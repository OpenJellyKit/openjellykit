import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  findColumn,
  listColumns,
  readEscapes,
  readGrid,
  splitColumnList,
  writeGrid,
} from './index';

describe('readGrid', () => {
  it('reads a header and rows, keeping every cell as text', async () => {
    const grid = await readGrid('id,zip\n1,01234\n2,"a, b"', { delimiter: 'auto', header: true });
    expect(grid.headers).toEqual(['id', 'zip']);
    expect(grid.rows).toEqual([
      ['1', '01234'],
      ['2', 'a, b'],
    ]);
    expect(grid.delimiter).toBe(',');
    expect(grid.ragged).toBe(0);
  });

  it('detects semicolons and tabs, and honours a chosen delimiter', async () => {
    expect((await readGrid('a;b\n1;2', { delimiter: 'auto', header: true })).delimiter).toBe(';');
    expect((await readGrid('a\tb\n1\t2', { delimiter: 'auto', header: true })).delimiter).toBe(
      '\t',
    );
    const piped = await readGrid('a|b,c\n1|2,3', { delimiter: 'pipe', header: true });
    expect(piped.headers).toEqual(['a', 'b,c']);
  });

  it('pads short rows and gives extra fields columns of their own', async () => {
    const grid = await readGrid('a,b\n1\n1,2,3', { delimiter: 'comma', header: true });
    expect(grid.headers).toEqual(['a', 'b', 'column_3']);
    expect(grid.original).toEqual(['a', 'b', '']);
    expect(grid.rows).toEqual([
      ['1', '', ''],
      ['1', '2', '3'],
    ]);
    expect(grid.ragged).toBe(2);
  });

  it('numbers blank and repeated names, and names columns when there is no header', async () => {
    const grid = await readGrid('x,,x\n1,2,3', { delimiter: 'auto', header: true });
    expect(grid.headers).toEqual(['x', 'column_2', 'x_2']);
    const bare = await readGrid('1,2\n3,4,5', { delimiter: 'auto', header: false });
    expect(bare.headers).toEqual(['column_1', 'column_2', 'column_3']);
    expect(bare.original).toBeNull();
    expect(bare.rows).toHaveLength(2);
  });

  it('strips a byte order mark and keeps Unicode', async () => {
    const grid = await readGrid('﻿nom,ville\nZoë,東京 😀', { delimiter: 'auto', header: true });
    expect(grid.headers).toEqual(['nom', 'ville']);
    expect(grid.rows[0]).toEqual(['Zoë', '東京 😀']);
  });

  it('refuses empty input and broken quoting', async () => {
    await expect(readGrid('  \n ', { delimiter: 'auto', header: true })).rejects.toThrow(
      'There is no CSV to read.',
    );
    await expect(readGrid('a,b\n"open,2', { delimiter: 'auto', header: true })).rejects.toThrow(
      'This CSV has a quoting problem.',
    );
  });

  it('reads a large table', async () => {
    const text = ['a,b', ...Array.from({ length: 100000 }, (_, i) => `${i},v${i}`)].join('\n');
    const grid = await readGrid(text, { delimiter: 'auto', header: true });
    expect(grid.rows).toHaveLength(100000);
  });
});

describe('writeGrid', () => {
  it('round-trips quotes, delimiters and line breaks', async () => {
    const source = 'a,b\n"x, y","say ""hi"""\n"multi\nline",2';
    const grid = await readGrid(source, { delimiter: 'auto', header: true });
    expect(await writeGrid(grid.original, grid.rows, grid.delimiter)).toBe(source);
  });

  it('writes without a header and with another delimiter', async () => {
    expect(await writeGrid(null, [['1', '2']], ';')).toBe('1;2');
    expect(await writeGrid(null, [], ',')).toBe('');
  });
});

describe('findColumn', () => {
  const headers = ['Name', 'City', ' Zip ', '__proto__'];
  it('finds by exact name, loosely, and by position', () => {
    expect(findColumn('City', headers)).toBe(1);
    expect(findColumn('zip', headers)).toBe(2);
    expect(findColumn('#1', headers)).toBe(0);
    expect(findColumn('__proto__', headers)).toBe(3);
  });

  it('explains what is wrong', () => {
    expect(() => findColumn(' ', headers)).toThrow('Name a column.');
    expect(() => findColumn('#9', headers)).toThrow(
      'Column #9 does not exist; this table has 4 columns.',
    );
    try {
      findColumn('Country', headers);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe('There is no column called “Country”.');
      expect((error as ToolError).detail).toBe('The columns are: Name, City,  Zip , __proto__.');
    }
  });

  it('shortens a long list of columns', () => {
    const many = Array.from({ length: 25 }, (_, i) => `c${i}`);
    expect(listColumns(many).endsWith('c19, …')).toBe(true);
  });
});

describe('splitColumnList', () => {
  it('splits on commas and honours quotes', () => {
    expect(splitColumnList('first, last')).toEqual(['first', 'last']);
    expect(splitColumnList('"City, state", zip, "a ""b"""')).toEqual([
      'City, state',
      'zip',
      'a "b"',
    ]);
    expect(splitColumnList(' , ')).toEqual([]);
  });
});

describe('readEscapes', () => {
  it('reads tab, line break and backslash escapes and nothing else', () => {
    expect(readEscapes('\\t')).toBe('\t');
    expect(readEscapes('a\\nb')).toBe('a\nb');
    expect(readEscapes('\\\\t')).toBe('\\t');
    expect(readEscapes(' - \\x')).toBe(' - \\x');
  });
});
