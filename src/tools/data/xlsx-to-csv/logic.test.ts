import { describe, expect, it } from 'vitest';
import { writeWorkbook, type SheetTable } from '@/engines/spreadsheet-workbook';
import { csvName, encodeText, selectSheets, sheetToCsv, workbookToCsv } from './logic';
import type { Options } from './options';

const defaults: Options = {
  sheets: 'all',
  sheet: '',
  includeHidden: false,
  delimiter: 'comma',
  values: 'shown',
  encoding: 'utf8',
  lineEnding: 'lf',
};

function table(name: string, rows: string[][], hidden = false): SheetTable {
  return {
    name,
    hidden,
    rows,
    width: rows[0]?.length ?? 0,
    formulas: 0,
    uncalculated: 0,
    merges: 0,
  };
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('selectSheets', () => {
  const sheets = [table('Sales', []), table('Hidden', [], true), table('Notes', [])];
  const names = (list: SheetTable[]) => list.map((sheet) => sheet.name);

  it('takes every visible sheet, or every sheet with hidden ones', () => {
    expect(names(selectSheets(sheets, defaults))).toEqual(['Sales', 'Notes']);
    expect(names(selectSheets(sheets, { ...defaults, includeHidden: true }))).toEqual([
      'Sales',
      'Hidden',
      'Notes',
    ]);
  });

  it('takes the first sheet', () => {
    expect(names(selectSheets(sheets, { ...defaults, sheets: 'first' }))).toEqual(['Sales']);
  });

  it('finds a sheet by exact name, then ignoring case, then by number', () => {
    const pick = (sheet: string) =>
      names(selectSheets(sheets, { ...defaults, sheets: 'named', sheet }));
    expect(pick('Notes')).toEqual(['Notes']);
    expect(pick('  notes ')).toEqual(['Notes']);
    expect(pick('2')).toEqual(['Hidden']);
    expect(pick('3')).toEqual(['Notes']);
  });

  it('prefers a sheet named with digits over the position', () => {
    const numbered = [table('2', []), table('Other', [])];
    expect(names(selectSheets(numbered, { ...defaults, sheets: 'named', sheet: '2' }))).toEqual([
      '2',
    ]);
  });

  it('explains a sheet it cannot find', () => {
    const named = { ...defaults, sheets: 'named' as const };
    expect(() => selectSheets(sheets, { ...named, sheet: 'Totals' })).toThrow(
      'This workbook has no sheet called “Totals”.',
    );
    expect(() => selectSheets(sheets, { ...named, sheet: '4' })).toThrow(
      'There is no sheet 4: this workbook has 3 sheets.',
    );
    expect(() => selectSheets([table('A', [])], { ...named, sheet: '0' })).toThrow(
      'There is no sheet 0: this workbook has 1 sheet.',
    );
    expect(() => selectSheets(sheets, { ...named, sheet: '   ' })).toThrow(
      'Type the name or number of the sheet to convert.',
    );
    try {
      selectSheets(sheets, { ...named, sheet: 'x' });
    } catch (error) {
      expect((error as { detail?: string }).detail).toBe(
        'Its sheets are: “Sales”, “Hidden”, “Notes”.',
      );
    }
  });

  it('says so when every sheet is hidden', () => {
    expect(() => selectSheets([table('H', [], true)], defaults)).toThrow(
      'Every sheet in this workbook is hidden.',
    );
  });
});

describe('sheetToCsv', () => {
  const sheet = table('S', [
    ['name', 'note'],
    ['Ada, Countess', 'said "hi"'],
    ['two\nlines', ''],
  ]);

  it('quotes per RFC 4180 and ends with a line break', () => {
    expect(sheetToCsv(sheet, { delimiter: 'comma', lineEnding: 'lf' })).toBe(
      'name,note\n"Ada, Countess","said ""hi"""\n"two\nlines",\n',
    );
  });

  it('uses the chosen delimiter and line ending', () => {
    expect(sheetToCsv(sheet, { delimiter: 'semicolon', lineEnding: 'crlf' })).toBe(
      'name;note\r\nAda, Countess;"said ""hi"""\r\n"two\nlines";\r\n',
    );
    expect(sheetToCsv(table('T', [['a', 'b|c']]), { delimiter: 'pipe', lineEnding: 'lf' })).toBe(
      'a|"b|c"\n',
    );
    expect(sheetToCsv(table('T', [['a', 'b c']]), { delimiter: 'tab', lineEnding: 'lf' })).toBe(
      'a\tb c\n',
    );
  });

  it('writes an empty sheet as an empty file', () => {
    expect(sheetToCsv(table('E', []), { delimiter: 'comma', lineEnding: 'lf' })).toBe('');
  });
});

describe('encodeText', () => {
  it('writes UTF-8, with or without a byte order mark', () => {
    expect([...encodeText('é', 'utf8')]).toEqual([0xc3, 0xa9]);
    expect([...encodeText('é', 'utf8bom')]).toEqual([0xef, 0xbb, 0xbf, 0xc3, 0xa9]);
    expect([...encodeText('', 'utf8bom')]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('writes UTF-16 LE with its byte order mark, surrogate pairs intact', () => {
    expect([...encodeText('A😀', 'utf16le')]).toEqual([
      0xff, 0xfe, 0x41, 0x00, 0x3d, 0xd8, 0x00, 0xde,
    ]);
    expect(new TextDecoder('utf-16le').decode(encodeText('Zürich 東京 😀', 'utf16le'))).toBe(
      'Zürich 東京 😀',
    );
  });
});

describe('csvName', () => {
  it('names a single-sheet workbook after the file, otherwise after the sheet too', () => {
    expect(csvName('report.xlsx', 'Sheet1', true)).toBe('report.csv');
    expect(csvName('report.final.xlsx', 'Q1 "est" <x>', false)).toBe(
      'report.final - Q1 _est_ _x_.csv',
    );
  });
});

describe('workbookToCsv', () => {
  it('converts every sheet of a real workbook', async () => {
    const bytes = await writeWorkbook([
      {
        name: 'People',
        rows: [
          ['name', 'age'],
          ['Zoë 😀', 36],
        ],
      },
      { name: 'Empty', rows: [] },
    ]);
    const files = await workbookToCsv(bytes, 'book.xlsx', defaults);
    expect(files.map((file) => file.name)).toEqual(['book - People.csv', 'book - Empty.csv']);
    expect(text(files[0]!.bytes)).toBe('name,age\nZoë 😀,36\n');
    expect(text(files[1]!.bytes)).toBe('');
  });

  it('names the only sheet of a workbook after the file', async () => {
    const bytes = await writeWorkbook([{ name: 'Data', rows: [[1, 2]] }]);
    const files = await workbookToCsv(bytes, 'one.xlsx', { ...defaults, encoding: 'utf8bom' });
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe('one.csv');
    expect([...files[0]!.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('writes raw values when asked', async () => {
    const bytes = await writeWorkbook([{ name: 'N', rows: [[0.1 + 0.2, true]] }]);
    const shown = await workbookToCsv(bytes, 'n.xlsx', defaults);
    const raw = await workbookToCsv(bytes, 'n.xlsx', { ...defaults, values: 'raw' });
    expect(text(shown[0]!.bytes)).toBe('0.3,TRUE\n');
    expect(text(raw[0]!.bytes)).toBe('0.30000000000000004,TRUE\n');
  });

  it('refuses a file that is not a workbook', async () => {
    await expect(workbookToCsv(new TextEncoder().encode('a,b'), 'a.csv', defaults)).rejects.toThrow(
      'This is not an Excel or OpenDocument spreadsheet.',
    );
  });
});
