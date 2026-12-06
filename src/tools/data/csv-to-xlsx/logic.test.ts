import { describe, expect, it } from 'vitest';
import { readWorkbook } from '@/engines/spreadsheet-workbook';
import { cellValue, csvRows, csvToWorkbooks, decodeCsv } from './logic';
import type { Options } from './options';

const defaults: Options = { layout: 'sheets', delimiter: 'auto', types: 'detect' };
const utf8 = (text: string) => new TextEncoder().encode(text);

describe('cellValue', () => {
  it('turns plain numbers into numbers', () => {
    expect(cellValue('42', 'detect')).toBe(42);
    expect(cellValue('-3.25', 'detect')).toBe(-3.25);
    expect(cellValue('0', 'detect')).toBe(0);
    expect(cellValue('0.5', 'detect')).toBe(0.5);
    expect(cellValue('6.02e23', 'detect')).toBe(6.02e23);
    expect(cellValue('123456789012345', 'detect')).toBe(123456789012345);
  });

  it('keeps codes and formatted values as text', () => {
    for (const text of [
      '007',
      '+44 20 7946 0958',
      '+5',
      '1,234',
      '$5',
      '12%',
      '1.',
      '.5',
      '-0',
      '1e999',
      '1234567890123456',
      '0.1234567890123456',
      'NaN',
      'Infinity',
      ' 42',
      '٤٢',
      '2024-03-14',
      'TRUE',
    ]) {
      expect(cellValue(text, 'detect'), text).toBe(text);
    }
  });

  it('keeps text whose number would underflow to zero', () => {
    expect(cellValue('1e-400', 'detect')).toBe('1e-400');
    expect(cellValue('-3e-999', 'detect')).toBe('-3e-999');
    expect(cellValue('0.000', 'detect')).toBe(0);
  });

  it('keeps everything as text when asked, and empty as no value', () => {
    expect(cellValue('42', 'text')).toBe('42');
    expect(cellValue('', 'detect')).toBeNull();
    expect(cellValue('', 'text')).toBeNull();
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8 and drops its byte order mark', () => {
    expect(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0xc3, 0xa9]))).toBe('aé');
  });

  it('reads UTF-16 in either byte order', () => {
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0xe9, 0x00]))).toBe('aé');
    expect(decodeCsv(new Uint8Array([0xfe, 0xff, 0x00, 0x61, 0x00, 0xe9]))).toBe('aé');
  });

  it('falls back to Windows-1252 for bytes that are not UTF-8', () => {
    expect(decodeCsv(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x80]))).toBe('café€');
  });

  it('reads an empty file as empty text', () => {
    expect(decodeCsv(new Uint8Array())).toBe('');
  });
});

describe('csvRows', () => {
  it('splits quoted fields and detects the delimiter', () => {
    expect(csvRows('name;note\n"Ada; Countess";"said ""hi"""\n', defaults)).toEqual([
      ['name', 'note'],
      ['Ada; Countess', 'said "hi"'],
    ]);
    expect(csvRows('a\tb\n1\t2', defaults)).toEqual([
      ['a', 'b'],
      [1, 2],
    ]);
  });

  it('uses a chosen delimiter', () => {
    expect(csvRows('a,b|c', { delimiter: 'pipe', types: 'detect' })).toEqual([['a,b', 'c']]);
  });

  it('keeps a multi-line quoted field and empty cells', () => {
    expect(csvRows('x,"two\nlines",\n', defaults)).toEqual([['x', 'two\nlines', null]]);
  });
});

describe('csvToWorkbooks', () => {
  it('makes one sheet per file in one workbook, read back exactly', async () => {
    const files = await csvToWorkbooks(
      [
        { name: 'sales.csv', bytes: utf8('region,total\nZürich 🇨🇭,1200.5\n') },
        { name: 'codes.tsv', bytes: utf8('zip\tphone\n02134\t+1 555 0100\n') },
        { name: 'Sales.csv', bytes: utf8('=1+1,x\n') },
      ],
      defaults,
    );
    expect(files.map((file) => file.name)).toEqual(['combined.xlsx']);
    const book = await readWorkbook(files[0]!.bytes, { values: 'raw' });
    expect(book.sheets.map((sheet) => sheet.name)).toEqual(['sales', 'codes', 'Sales (2)']);
    expect(book.sheets[0]?.rows).toEqual([
      ['region', 'total'],
      ['Zürich 🇨🇭', '1200.5'],
    ]);
    expect(book.sheets[1]?.rows).toEqual([
      ['zip', 'phone'],
      ['02134', '+1 555 0100'],
    ]);
    expect(book.sheets[2]?.rows).toEqual([['=1+1', 'x']]);
    expect(book.sheets[2]?.formulas).toBe(0);
  });

  it('makes a workbook per file when asked, with unique names', async () => {
    const files = await csvToWorkbooks(
      [
        { name: 'a.csv', bytes: utf8('1') },
        { name: 'a.tsv', bytes: utf8('2') },
      ],
      { ...defaults, layout: 'separate' },
    );
    expect(files.map((file) => file.name)).toEqual(['a.xlsx', 'a (2).xlsx']);
  });

  it('names a single file’s workbook after it', async () => {
    const files = await csvToWorkbooks([{ name: 'report.csv', bytes: utf8('') }], defaults);
    expect(files.map((file) => file.name)).toEqual(['report.xlsx']);
    const book = await readWorkbook(files[0]!.bytes);
    expect(book.sheets[0]?.rows).toEqual([]);
  });

  it('refuses a file wider than Excel allows', async () => {
    const wide = `${new Array(16_385).fill('a').join(',')}\n`;
    await expect(
      csvToWorkbooks([{ name: 'wide.csv', bytes: utf8(wide) }], defaults),
    ).rejects.toThrow('“wide” has 16,385 columns. An Excel sheet holds at most 16,384.');
  });

  it('keeps a column named __proto__ as an ordinary cell', async () => {
    const files = await csvToWorkbooks(
      [{ name: 'p.csv', bytes: utf8('__proto__,constructor\n1,2') }],
      defaults,
    );
    const book = await readWorkbook(files[0]!.bytes);
    expect(book.sheets[0]?.rows[0]).toEqual(['__proto__', 'constructor']);
  });
});
