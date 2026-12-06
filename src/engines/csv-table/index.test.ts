import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  detectDelimiter,
  mostCommon,
  needsQuotes,
  parseTable,
  resolveColumns,
  writeTable,
} from './index';

const cells = (text: string, delimiter: Parameters<typeof parseTable>[1] = 'comma') =>
  parseTable(text, delimiter).rows.map((row) => row.cells);

describe('parseTable', () => {
  it('reads plain and quoted fields (RFC 4180 examples)', () => {
    expect(cells('aaa,bbb,ccc\nzzz,yyy,xxx')).toEqual([
      ['aaa', 'bbb', 'ccc'],
      ['zzz', 'yyy', 'xxx'],
    ]);
    expect(cells('"aaa","b,bb","c""cc"')).toEqual([['aaa', 'b,bb', 'c"cc']]);
    expect(cells('"aaa","b\r\nbb","ccc"\r\nzzz,yyy,xxx')).toEqual([
      ['aaa', 'b\r\nbb', 'ccc'],
      ['zzz', 'yyy', 'xxx'],
    ]);
  });

  it('keeps empty fields and rows of empty fields', () => {
    expect(cells(',,\na,,b,')).toEqual([
      ['', '', ''],
      ['a', '', 'b', ''],
    ]);
    expect(cells('""')).toEqual([['']]);
  });

  it('skips blank lines and reports where they were', () => {
    const table = parseTable('a\n\nb\n\n', 'comma');
    expect(table.rows.map((row) => [row.cells[0], row.line])).toEqual([
      ['a', 1],
      ['b', 3],
    ]);
    expect(table.blankLines).toEqual([2, 4]);
  });

  it('gives the starting line of rows after multi-line fields', () => {
    const table = parseTable('a,"x\ny\nz"\nb,c\r\nd,e\rf,g', 'comma');
    expect(table.rows.map((row) => row.line)).toEqual([1, 4, 5, 6]);
    expect(table.lineEndings).toEqual({ lf: 1, crlf: 1, cr: 1 });
  });

  it('removes a byte order mark from the first cell', () => {
    const table = parseTable('﻿name,age\nAda,36', 'auto');
    expect(table.bom).toBe(true);
    expect(table.rows[0]?.cells).toEqual(['name', 'age']);
  });

  it('keeps Unicode intact and counts columns by character', () => {
    const table = parseTable('😀é,"日本"x', 'comma');
    expect(table.rows[0]?.cells).toEqual(['😀é', '"日本"x']);
    expect(table.issues).toEqual([{ kind: 'stray', line: 1, column: 8 }]);
  });

  it('reports a bare quote inside an unquoted field and keeps it', () => {
    const table = parseTable('id,size\n1,5" pipe', 'comma');
    expect(table.rows[1]?.cells).toEqual(['1', '5" pipe']);
    expect(table.issues).toEqual([{ kind: 'bare', line: 2, column: 4 }]);
  });

  it('keeps the quotes of a field that has text after its closing quote', () => {
    expect(cells('"Hello" world\tx', 'tab')).toEqual([['"Hello" world', 'x']]);
    expect(cells('"a""b"c,d')).toEqual([['"a""b"c', 'd']]);
    const loose = parseTable(' "x" y,z', 'comma', { looseSpaces: true });
    expect(loose.rows[0]?.cells).toEqual(['"x" y', 'z']);
  });

  it('reports an unclosed quote at the place it opened', () => {
    const table = parseTable('a,b\nc,"never\nends', 'comma');
    expect(table.rows[1]?.cells).toEqual(['c', 'never\nends']);
    expect(table.issues).toEqual([{ kind: 'unclosed', line: 2, column: 3 }]);
  });

  it('accepts spaces around quoted fields only when asked', () => {
    const text = 'a, "b, c" ,d\n  "e"  ';
    const strict = parseTable(text, 'comma');
    expect(strict.rows[0]?.cells).toEqual(['a', ' "b', ' c" ', 'd']);
    expect(strict.issues.map((issue) => issue.kind)).toEqual(['bare', 'bare', 'bare', 'bare']);
    const loose = parseTable(text, 'comma', { looseSpaces: true });
    expect(loose.rows.map((row) => row.cells)).toEqual([['a', 'b, c', 'd'], ['e']]);
    expect(loose.issues).toEqual([]);
    expect(parseTable('"x" y', 'comma', { looseSpaces: true }).issues).toEqual([
      { kind: 'stray', line: 1, column: 4 },
    ]);
    expect(parseTable(' a , b ', 'comma', { looseSpaces: true }).rows[0]?.cells).toEqual([
      ' a ',
      ' b ',
    ]);
  });

  it('uses the delimiter it is given', () => {
    expect(cells('a;b,c|d\te', 'semicolon')).toEqual([['a', 'b,c|d\te']]);
    expect(cells('a;b,c|d\te', 'tab')).toEqual([['a;b,c|d', 'e']]);
    expect(cells('a;b,c|d\te', 'pipe')).toEqual([['a;b,c', 'd\te']]);
  });

  it('returns no rows for empty or blank-only text', () => {
    expect(parseTable('', 'auto').rows).toEqual([]);
    expect(parseTable('\n\n', 'auto').blankLines).toEqual([1, 2]);
  });

  it('reads a large table in reasonable time', () => {
    const line = 'alpha,"beta, gamma",12345.678,"say ""hi"""\n';
    const text = line.repeat(100_000);
    const started = Date.now();
    const table = parseTable(text, 'auto');
    expect(table.rows).toHaveLength(100_000);
    expect(table.rows[99_999]?.cells).toEqual(['alpha', 'beta, gamma', '12345.678', 'say "hi"']);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('detectDelimiter', () => {
  it('finds each supported delimiter', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe('comma');
    expect(detectDelimiter('a;b;c\n1,5;2,5;3')).toBe('semicolon');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('tab');
    expect(detectDelimiter('a|b\n1|2')).toBe('pipe');
  });

  it('ignores delimiters inside quotes', () => {
    expect(detectDelimiter('"a;b";"c,d"\n"1,2";"3;4"')).toBe('semicolon');
  });

  it('falls back to comma when nothing splits', () => {
    expect(detectDelimiter('one\ntwo')).toBe('comma');
    expect(detectDelimiter('')).toBe('comma');
  });
});

describe('writeTable', () => {
  it('quotes only what needs it, doubling quotes', () => {
    expect(
      writeTable(
        [
          ['a', 'b,c', 'say "x"'],
          ['line\nbreak', '', 'z'],
        ],
        { delimiter: 'comma' },
      ),
    ).toBe('a,"b,c","say ""x"""\n"line\nbreak",,z');
  });

  it('quotes everything on request and uses the newline asked for', () => {
    expect(
      writeTable(
        [
          ['a', ''],
          ['b', 'c'],
        ],
        { delimiter: 'tab', quoteAll: true, newline: '\r\n' },
      ),
    ).toBe('"a"\t""\r\n"b"\t"c"');
  });

  it('keeps a single empty cell from turning into a blank line', () => {
    expect(writeTable([['x'], [''], ['y']], { delimiter: 'comma' })).toBe('x\n""\ny');
  });

  it('round-trips through parseTable for every delimiter', () => {
    const rows = [
      ['名前', 'note', '😀'],
      ['a,b;c|d\te', 'q"uote', 'multi\r\nline'],
      ['', ' spaced ', '__proto__'],
    ];
    for (const delimiter of ['comma', 'semicolon', 'tab', 'pipe'] as const) {
      expect(cells(writeTable(rows, { delimiter }), delimiter)).toEqual(rows);
    }
  });

  it('knows which cells need quotes', () => {
    expect(needsQuotes('a;b', 'semicolon')).toBe(true);
    expect(needsQuotes('a;b', 'comma')).toBe(false);
    expect(needsQuotes('cr\r', 'comma')).toBe(true);
  });
});

describe('resolveColumns', () => {
  const headers = ['Name', 'Email', 'City'];

  it('accepts names, names in another case and numbers, without repeats', () => {
    expect(resolveColumns('email, 1, City, name', headers, 3)).toEqual([1, 0, 2]);
    expect(resolveColumns(' , ', headers, 3)).toEqual([]);
  });

  it('refuses unknown names and numbers out of range', () => {
    expect(() => resolveColumns('Phone', headers, 3)).toThrow('There is no column called “Phone”.');
    expect(() => resolveColumns('4', headers, 3)).toThrow(
      'Column 4 does not exist: the data has 3 columns.',
    );
    expect(() => resolveColumns('0', headers, 1)).toThrow(
      'Column 0 does not exist: the data has 1 column.',
    );
  });

  it('needs numbers when there is no header row', () => {
    expect(resolveColumns('2', null, 2)).toEqual([1]);
    expect(() => resolveColumns('Email', null, 2)).toThrow(ToolError);
    expect(() => resolveColumns('Email', null, 2)).toThrow(/not a column number/);
  });
});

describe('mostCommon', () => {
  it('returns the most frequent value, larger on a tie', () => {
    expect(mostCommon([3, 3, 2, 4, 4])).toEqual({ value: 4, count: 2 });
    expect(mostCommon([])).toEqual({ value: 0, count: 0 });
  });
});
