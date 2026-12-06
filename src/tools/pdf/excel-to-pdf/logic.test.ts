import { readFile } from 'node:fs/promises';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { defaultValues } from '@/lib/fields';
import {
  convertBook,
  parseSheetList,
  readBook,
  selectTables,
  summarizeBook,
  type BookSummary,
} from './logic';
import meta from './meta';
import { fields, type Options } from './options';
import { checkOdsCells, columnLetters, decodeText, MAX_ROWS, type Book } from './read';
import { fileReadout, pdfName, resultReadout } from './report';

const FONT_DIR = 'node_modules/pdfjs-dist/standard_fonts/';
const loadFont = async (name: string) => new Uint8Array(await readFile(`${FONT_DIR}${name}`));
const DEFAULTS: Options = defaultValues(fields);
const opts = (overrides: Partial<Options> = {}): Options => ({ ...DEFAULTS, ...overrides });
const utf8 = (text: string) => new TextEncoder().encode(text);

async function pdfText(bytes: Uint8Array): Promise<string[]> {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' '),
    );
  }
  return pages;
}

type Sheet = {
  name: string;
  rows: unknown[][];
  hidden?: boolean;
  setup?: (sheet: XLSX.WorkSheet) => void;
};

function workbook(sheets: Sheet[], bookType: 'xlsx' | 'ods' | 'xls' = 'xlsx'): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const made = XLSX.utils.aoa_to_sheet(sheet.rows);
    sheet.setup?.(made);
    XLSX.utils.book_append_sheet(book, made, sheet.name);
  }
  book.Workbook = { Sheets: sheets.map((sheet) => ({ Hidden: sheet.hidden ? 1 : 0 })) };
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType }) as ArrayBuffer);
}

const csvOf = (rows: string[][], delimiter = ',') =>
  rows.map((row) => row.join(delimiter)).join('\n');

const people = (count: number) => [
  ['Name', 'City', 'Amount'],
  ...Array.from({ length: count }, (_, index) => [
    `Person ${index + 1}`,
    'Zürich',
    String(index * 10),
  ]),
];

describe('readBook: text files', () => {
  it('reads a CSV, finding the delimiter and the numbers', async () => {
    const book = await readBook(utf8('Item;Cost\nTea;3,50\nCake;12\n'), 'menu.csv');
    expect(book.kind).toBe('csv');
    expect(book.delimiter).toBe('semicolon');
    expect(book.encoding).toBe('utf-8');
    const [sheet] = book.sheets;
    expect(sheet?.columns).toBe(2);
    expect(sheet?.rows.map((row) => row?.cells)).toEqual([
      ['Item', 'Cost'],
      ['Tea', '3,50'],
      ['Cake', '12'],
    ]);
    expect([...(sheet?.rows[1]?.numeric ?? [])]).toEqual([1]);
    expect(sheet?.rows[0]?.numeric).toBeUndefined();
  });

  it('reads a TSV by its extension, and takes the delimiter it is given', async () => {
    const tsv = await readBook(utf8('a,b\tc\n1,2\t3'), 'data.tsv');
    expect(tsv.kind).toBe('tsv');
    expect(tsv.sheets[0]?.rows[0]?.cells).toEqual(['a,b', 'c']);
    const piped = await readBook(utf8('a|b,c\n1|2'), 'data.csv', 'pipe');
    expect(piped.sheets[0]?.rows[0]?.cells).toEqual(['a', 'b,c']);
  });

  it('decodes UTF-8 with a byte order mark, UTF-16 and Windows-1252', () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('é,ü')]), 'a.csv')).toEqual({
      text: 'é,ü',
      encoding: 'utf-8',
    });
    const utf16 = new Uint8Array([
      0xff,
      0xfe,
      ...[...'Ω,1'].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]),
    ]);
    expect(decodeText(utf16, 'a.csv')).toEqual({ text: 'Ω,1', encoding: 'utf-16le' });
    const noMark = new Uint8Array([...'name,age\n'].flatMap((c) => [c.charCodeAt(0), 0]));
    expect(decodeText(noMark, 'a.csv').encoding).toBe('utf-16le');
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x80]), 'a.csv')).toEqual({
      text: 'café,€',
      encoding: 'windows-1252',
    });
  });

  it('refuses a "CSV" that is binary, or empty', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49]);
    await expect(readBook(png, 'photo.csv')).rejects.toThrow(
      'photo.csv does not look like a CSV or TSV file: it holds binary data, not text.',
    );
    const noisy = new Uint8Array(400).map((_, index) => (index % 7 === 0 ? 1 : 65));
    await expect(readBook(noisy, 'noise.csv')).rejects.toThrow('does not look like a CSV');
    await expect(readBook(new Uint8Array(), 'empty.csv')).rejects.toThrow('empty.csv is empty.');
    await expect(readBook(utf8(' \n\n '), 'blank.csv')).rejects.toThrow('blank.csv is empty.');
  });

  it('keeps cells beginning with = as text, and a __proto__ header as a header', async () => {
    const book = await readBook(utf8('__proto__,b\n=1+1,"=HYPERLINK(""x"")"'), 'f.csv');
    expect(book.sheets[0]?.rows.map((row) => row?.cells)).toEqual([
      ['__proto__', 'b'],
      ['=1+1', '=HYPERLINK("x")'],
    ]);
  });
});

describe('readBook: workbooks', () => {
  it('reads formatted numbers, dates and the saved results of formulas', async () => {
    const bytes = workbook([
      {
        name: 'Sales',
        rows: [
          ['Item', 'Amount', 'Date', 'Double'],
          ['Tea', 1234.5, new Date(Date.UTC(2024, 0, 5)), { t: 'n', v: 2469, f: 'B2*2' }],
        ],
        setup: (sheet) => {
          (sheet.B2 as XLSX.CellObject).z = '#,##0.00';
        },
      },
    ]);
    const book = await readBook(bytes, 'sales.xlsx');
    expect(book.kind).toBe('xlsx');
    const row = book.sheets[0]?.rows[1];
    expect(row?.cells).toEqual(['Tea', '1,234.50', expect.stringMatching(/2024|1\/5\/24/), '2469']);
    expect([...(row?.numeric ?? [])].sort()).toEqual([1, 2, 3]);
    expect(book.sheets[0]?.formulasWithoutValue).toBe(0);
  });

  it('prints a number the library cannot format, such as a negative date, instead of dropping it', async () => {
    const bytes = workbook([
      {
        name: 'Old',
        rows: [['x', 1, -18202]],
        setup: (sheet) => {
          (sheet.C1 as XLSX.CellObject).z = 'yyyy-mm-dd';
        },
      },
    ]);
    const book = await readBook(bytes, 'old.xlsx');
    expect(book.sheets[0]?.rows[0]?.cells).toEqual(['x', '1', '-18202']);
  });

  it('keeps a number its own format hides hidden, and prints a negative date', async () => {
    for (const bookType of ['xlsx', 'xls'] as const) {
      const bytes = workbook(
        [
          {
            name: 'Hidden',
            rows: [['x', 42, 0, -18202, 5]],
            setup: (sheet) => {
              (sheet.B1 as XLSX.CellObject).z = ';;;';
              (sheet.C1 as XLSX.CellObject).z = '0;-0;;@';
              (sheet.D1 as XLSX.CellObject).z = 'yyyy-mm-dd';
              (sheet.E1 as XLSX.CellObject).z = '0.0';
            },
          },
        ],
        bookType,
      );
      const cells = (await readBook(bytes, `hidden.${bookType}`)).sheets[0]?.rows[0]?.cells;
      expect([0, 1, 2, 3, 4].map((column) => cells?.[column] ?? '')).toEqual([
        'x',
        '',
        '',
        '-18202',
        '5.0',
      ]);
    }
  });

  it('counts formulas saved without a result', async () => {
    const bytes = workbook([{ name: 'S', rows: [['a', { t: 'z', f: 'A1&A1' }]] }]);
    const book = await readBook(bytes, 'f.xlsx');
    expect(book.sheets[0]?.formulasWithoutValue).toBe(1);
    expect(book.sheets[0]?.rows[0]?.cells[1]).toBeUndefined();
  });

  it('knows hidden sheets, rows and columns, and merged cells', async () => {
    const bytes = workbook([
      {
        name: 'Main',
        rows: [
          ['A', 'B', 'C'],
          ['1', 'secret', '3'],
          ['x', 'y', 'z'],
        ],
        setup: (sheet) => {
          sheet['!rows'] = [{}, { hidden: true }];
          sheet['!cols'] = [{}, { hidden: true }];
          sheet['!merges'] = [{ s: { r: 2, c: 0 }, e: { r: 2, c: 1 } }];
        },
      },
      { name: 'Secret', rows: [['hidden sheet']], hidden: true },
    ]);
    const book = await readBook(bytes, 'h.xlsx');
    const [main, secret] = book.sheets;
    expect([...(main?.hiddenRows ?? [])]).toEqual([1]);
    expect([...(main?.hiddenColumns ?? [])]).toEqual([1]);
    expect(main?.merges).toBe(1);
    expect(secret?.hidden).toBe(true);
    const summary = summarizeBook(book);
    expect(summary.sheets[0]).toMatchObject({
      rows: 3,
      columns: 3,
      hiddenRows: 1,
      hiddenColumns: 1,
    });
  });

  it('reads OpenDocument and Excel 97–2003 workbooks', async () => {
    const rows = [
      ['Name', 'Score'],
      ['Ana', 7],
    ];
    for (const bookType of ['ods', 'xls'] as const) {
      const book = await readBook(workbook([{ name: 'Scores', rows }], bookType), `s.${bookType}`);
      expect(book.kind).toBe(bookType);
      expect(book.sheets[0]?.name).toBe('Scores');
      expect(book.sheets[0]?.rows[1]?.cells).toEqual(['Ana', '7']);
    }
  });

  it('notices charts, pictures, comments and shapes in a workbook', async () => {
    const files = unzipSync(workbook([{ name: 'S', rows: [['a']] }]));
    files['xl/charts/chart1.xml'] = strToU8('<c/>');
    files['xl/charts/chart2.xml'] = strToU8('<c/>');
    files['xl/media/image1.png'] = new Uint8Array([1]);
    files['xl/comments1.xml'] = strToU8('<c/>');
    files['xl/drawings/drawing1.xml'] = strToU8('<d/>');
    const book = await readBook(zipSync(files), 'charts.xlsx');
    expect(book.extras).toEqual({ charts: 2, pictures: 1, comments: 1, shapes: true });
    const readout = fileReadout(summarizeBook(book));
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toEqual(
      expect.arrayContaining([
        '2 charts in this workbook will not be drawn: the PDF holds the cells only.',
        '1 picture in this workbook will not be drawn: the PDF holds the cells only.',
        'Comments and notes on cells are not printed.',
      ]),
    );
    // The PDF's report carries them too, whether or not the page has its summary yet.
    const converted = await convertBook(book, 'charts.xlsx', opts(), { loadFont });
    expect(converted.extras).toEqual(book.extras);
  });

  it('says plainly when a workbook has a password', async () => {
    const name = [...'EncryptionInfo'].flatMap((c) => [c.charCodeAt(0), 0]);
    const bytes = new Uint8Array([
      0xd0,
      0xcf,
      0x11,
      0xe0,
      0xa1,
      0xb1,
      0x1a,
      0xe1,
      ...new Array(600).fill(0),
      ...name,
    ]);
    await expect(readBook(bytes, 'locked.xlsx')).rejects.toThrow(
      'locked.xlsx is protected with a password. Open it in your spreadsheet program, remove the password, save it and try again.',
    );
  });

  it('refuses files that are not workbooks', async () => {
    const docx = zipSync({ 'word/document.xml': strToU8('<w/>') });
    await expect(readBook(docx, 'letter.xlsx')).rejects.toThrow(
      'letter.xlsx is not a spreadsheet this tool can read. It takes XLSX, XLS, ODS, CSV and TSV files.',
    );
    await expect(readBook(utf8('just text'), 'fake.xlsx')).rejects.toThrow(
      'fake.xlsx is not a spreadsheet',
    );
    await expect(
      readBook(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9]), 'broken.xlsx'),
    ).rejects.toThrow(
      'broken.xlsx could not be read. It may be damaged, or saved in a format this tool does not read.',
    );
  });

  it('reads a web page saved with an .xls name', async () => {
    const html =
      '<table><tr><td>Name</td><td>Qty</td></tr><tr><td>Bolt</td><td>4</td></tr></table>';
    const book = await readBook(utf8(html), 'export.xls');
    expect(book.sheets[0]?.rows.map((row) => row?.cells.filter(Boolean))).toEqual([
      ['Name', 'Qty'],
      ['Bolt', '4'],
    ]);
  });

  it('reads tab- or comma-separated text saved with an .xls name, and refuses binary junk', async () => {
    for (const text of ['Name\tQty\nBolt\t4\n', 'Name,Qty\nBolt,4\n']) {
      const book = await readBook(utf8(text), 'report.xls');
      expect(book.sheets[0]?.rows.map((row) => row?.cells)).toEqual([
        ['Name', 'Qty'],
        ['Bolt', '4'],
      ]);
    }
    const junk = new Uint8Array(Array.from({ length: 4000 }, (_, index) => (index * 7919) % 256));
    await expect(readBook(junk, 'junk.xls')).rejects.toThrow(
      'junk.xls is not a spreadsheet this tool can read.',
    );
  });

  it('refuses a web archive or UTF-16 markup with an .xls name instead of printing it as a CSV', async () => {
    const mhtml = utf8(
      'MIME-Version: 1.0\r\nX-Document-Type: Workbook\r\nContent-Type: multipart/related; boundary="b"\r\n\r\n--b\r\n',
    );
    await expect(readBook(mhtml, 'archive.xls')).rejects.toThrow(
      'archive.xls is not a spreadsheet this tool can read.',
    );
    const html = '<html><body><table><tr><td>Name</td><td>Qty</td></tr></table></body></html>';
    const utf16 = new Uint8Array([
      0xff,
      0xfe,
      ...[...html].flatMap((character) => [character.charCodeAt(0), 0]),
    ]);
    await expect(readBook(utf16, 'page.xls')).rejects.toThrow(
      'page.xls is not a spreadsheet this tool can read.',
    );
  });

  it('tells real markup and web archives from text tables that start like them', async () => {
    const le = (text: string) => [...text].flatMap((character) => [character.charCodeAt(0), 0]);
    const be = (text: string) => [...text].flatMap((character) => [0, character.charCodeAt(0)]);
    const html = '<html><body><table><tr><td>Name</td><td>Qty</td></tr></table></body></html>';
    const archive = (end: string) =>
      `MIME-Version: 1.0${end}X-Document-Type: Workbook${end}Content-Type: multipart/related${end}${end}--b${end}`;
    const refused = [
      utf8(archive('\n')),
      utf8(archive('\r\n')),
      new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(archive('\r\n'))]),
      new Uint8Array([0xff, 0xfe, ...le(html)]),
      new Uint8Array([0xfe, 0xff, ...be(html)]),
      new Uint8Array(le(html)),
    ];
    for (const bytes of refused) {
      await expect(readBook(bytes, 'odd.xls')).rejects.toThrow(
        'odd.xls is not a spreadsheet this tool can read.',
      );
    }
    const tables = [
      new Uint8Array([0xff, 0xfe, ...le('<5 mm\tSize\n6 mm\tLarge\n')]),
      utf8('MIME-Version:\tHeader\nvalue\tother\n'),
    ];
    for (const bytes of tables) {
      const book = await readBook(bytes, 'table.xls');
      expect(book.sheets[0]?.rows).toHaveLength(2);
      expect(book.sheets[0]?.columns).toBe(2);
    }
  });

  it('refuses a zip that declares more than it may unpack to, without unpacking it', async () => {
    const bytes = zipSync({ 'xl/workbook.xml': strToU8('<workbook/>') }, { level: 0 });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 0; at < bytes.length - 4; at += 1) {
      // The central directory's record of the file: its uncompressed size is 24 bytes in.
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, 0x7fff_ffff, true);
    }
    await expect(readBook(bytes, 'bomb.xlsx')).rejects.toThrow(
      'bomb.xlsx unpacks to more than 200 MB, too much to read in a browser tab.',
    );
  });

  it('refuses a zip that unpacks to more than it declares', async () => {
    const files = unzipSync(workbook([{ name: 'S', rows: [['a']] }]));
    const xml = files['xl/worksheets/sheet1.xml'] as Uint8Array;
    const padding = 210 * 1024 * 1024;
    const big = new Uint8Array(xml.length + padding).fill(32);
    big.set(xml, padding);
    const bytes = zipSync({ ...files, 'xl/worksheets/sheet1.xml': [big, { level: 9 }] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 0; at < bytes.length - 30; at += 1) {
      const signature = view.getUint32(at, true);
      // The uncompressed size, in the central directory (24 bytes in) and the local header (22).
      const field = signature === 0x02014b50 ? 24 : signature === 0x04034b50 ? 22 : 0;
      if (field && view.getUint32(at + field, true) === big.length) {
        view.setUint32(at + field, 5000, true);
      }
    }
    await expect(readBook(bytes, 'liar.xlsx')).rejects.toThrow(
      'liar.xlsx unpacks to more than 200 MB, too much to read in a browser tab.',
    );
  }, 30_000);

  it('refuses an OpenDocument sheet that repeats a filled cell billions of times', () => {
    const row = (rows: number, columns: number) =>
      `<table:table-row table:number-rows-repeated="${rows}"><table:table-cell table:number-columns-repeated="${columns}" office:value-type="string"><text:p>x</text:p></table:table-cell></table:table-row>`;
    expect(() => checkOdsCells(row(1_048_576, 16_384), 'bomb.ods')).toThrow(
      'bomb.ods declares millions of filled cells, far more than this tool prints. It was not read.',
    );
    // Empty repeats are how real files pad their sheets.
    const padding =
      '<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1024"/></table:table-row>';
    expect(() => checkOdsCells(row(10, 10) + padding, 'real.ods')).not.toThrow();
  });

  it('never drops a filled cell that lies past the row limit, after a gap', async () => {
    for (const bookType of ['xlsx', 'ods', 'xls'] as const) {
      const bytes = workbook(
        [
          {
            name: 'Ledger',
            rows: [['Item'], ['Tea']],
            setup: (sheet) => {
              sheet.B60000 = { t: 's', v: 'Total' };
              sheet['!ref'] = 'A1:B60000';
            },
          },
        ],
        bookType,
      );
      const book = await readBook(bytes, `far.${bookType}`);
      expect(summarizeBook(book).sheets[0]?.tooManyRows).toBe(true);
      expect(() => selectTables(book, opts(), `far.${bookType}`)).toThrow(
        'Ledger has more than 50,000 rows; this tool prints up to 50,000 rows at once.',
      );
    }
  });

  it('reads only a dense sheet’s real cells when its size is declared as the whole grid', async () => {
    const files = unzipSync(workbook([{ name: 'A', rows: [['only']] }]));
    const sheet = new TextDecoder().decode(files['xl/worksheets/sheet1.xml']);
    files['xl/worksheets/sheet1.xml'] = strToU8(
      sheet.replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:XFD1048576"/>'),
    );
    const book = await readBook(zipSync(files), 'claims.xlsx');
    expect(summarizeBook(book).sheets[0]).toMatchObject({ rows: 1, columns: 1 });
  });
});

describe('choosing what is printed', () => {
  const book = async (): Promise<Book> =>
    readBook(
      workbook([
        { name: 'Notes', rows: [] },
        {
          name: 'Sales',
          rows: [
            ['', ''],
            ['', 'Item', 'Qty'],
            ['', 'Tea', 4],
          ],
        },
        { name: 'Archive', rows: [['old']], hidden: true },
        { name: 'Costs', rows: [['Rent', 900]] },
      ]),
      'book.xlsx',
    );

  it('prints every visible sheet, trimmed to its text, and says what it skipped', async () => {
    const selection = selectTables(await book(), opts(), 'book.xlsx');
    expect(selection.tables.map((table) => table.name)).toEqual(['Sales', 'Costs']);
    expect(selection.skippedEmpty).toEqual(['Notes']);
    expect(selection.hiddenSheetsLeftOut).toBe(1);
    const sales = selection.tables[0];
    expect(sales?.columnNames).toEqual(['B', 'C']);
    expect(sales?.rows.map((row) => [row.source, ...row.cells])).toEqual([
      [2, 'Item', 'Qty'],
      [3, 'Tea', '4'],
    ]);
  });

  it('includes hidden sheets, rows and columns when asked', async () => {
    const selection = selectTables(await book(), opts({ includeHidden: true }), 'book.xlsx');
    expect(selection.tables.map((table) => table.name)).toEqual(['Sales', 'Archive', 'Costs']);
  });

  it('leaves hidden rows and columns out by default and counts them', async () => {
    const bytes = workbook([
      {
        name: 'S',
        rows: [
          ['a', 'b', 'c'],
          ['d', 'e', 'f'],
        ],
        setup: (sheet) => {
          sheet['!rows'] = [{ hidden: true }];
          sheet['!cols'] = [{}, {}, { hidden: true }];
        },
      },
    ]);
    const selection = selectTables(await readBook(bytes, 'h.xlsx'), opts(), 'h.xlsx');
    expect(selection.tables[0]?.rows.map((row) => row.cells)).toEqual([['d', 'e']]);
    expect(selection.hiddenRowsLeftOut).toBe(1);
    expect(selection.hiddenColumnsLeftOut).toBe(1);
  });

  it('prints the first sheet, or the sheets listed', async () => {
    const two = await readBook(
      workbook([
        { name: 'Hidden', rows: [['h']], hidden: true },
        { name: 'Sales', rows: [['s']] },
        { name: 'Costs', rows: [['c']] },
      ]),
      'two.xlsx',
    );
    // The first sheet that is not hidden.
    expect(selectTables(two, opts({ sheets: 'first' }), 'b').tables.map((t) => t.name)).toEqual([
      'Sales',
    ]);
    const listed = selectTables(
      await book(),
      opts({ sheets: 'chosen', sheetList: 'costs, 2' }),
      'b',
    );
    expect(listed.tables.map((table) => table.name)).toEqual(['Costs', 'Sales']);
    // A hidden sheet named on purpose is printed.
    const hidden = selectTables(
      await book(),
      opts({ sheets: 'chosen', sheetList: 'Archive' }),
      'b',
    );
    expect(hidden.tables.map((table) => table.name)).toEqual(['Archive']);
  });

  it('parses sheet lists: positions, ranges and names', () => {
    const names = ['One', 'Two', 'Three', '2024'];
    expect(parseSheetList('2-3, one', names)).toEqual([1, 2, 0]);
    expect(parseSheetList('2024; 1', names)).toEqual([3, 0]);
    expect(parseSheetList(' three ,3', names)).toEqual([2]);
    expect(() => parseSheetList('Five', names)).toThrow(
      'This workbook has no sheet called “Five”.',
    );
    expect(() => parseSheetList('9', names)).toThrow('no sheet called “9”');
    expect(() => parseSheetList(' , ', names)).toThrow(
      'List the sheets to print, by number or by name.',
    );
  });

  it('says when there is nothing to print', async () => {
    const hiddenOnly = await readBook(
      workbook([{ name: 'H', rows: [['x']], hidden: true }]),
      'h.xlsx',
    );
    expect(() => selectTables(hiddenOnly, opts(), 'h.xlsx')).toThrow(
      'Every sheet in this workbook is hidden.',
    );
    const empty = await readBook(workbook([{ name: 'E', rows: [] }]), 'e.xlsx');
    expect(() => selectTables(empty, opts(), 'e.xlsx')).toThrow(
      'e.xlsx has no cells with anything in them to print.',
    );
    const emptyFirst = await readBook(
      workbook([
        { name: 'Blank', rows: [] },
        { name: 'X', rows: [['x']] },
      ]),
      'f.xlsx',
    );
    // "First sheet" means the first one in the workbook, even if empty.
    expect(() => selectTables(emptyFirst, opts({ sheets: 'first' }), 'f.xlsx')).toThrow(
      'The first sheet, Blank, is empty.',
    );
  });

  it('refuses more rows or columns than it prints, with the numbers', async () => {
    const rows = Array.from({ length: MAX_ROWS + 2 }, (_, index) => String(index)).join('\n');
    const big = await readBook(utf8(rows), 'big.csv');
    expect(() => selectTables(big, opts(), 'big.csv')).toThrow(
      'big.csv has more than 50,000 rows; this tool prints up to 50,000 rows at once.',
    );
    const wide = await readBook(
      utf8(Array.from({ length: 201 }, (_, i) => `c${i}`).join(',')),
      'w.csv',
    );
    expect(() => selectTables(wide, opts(), 'w.csv')).toThrow(
      'w.csv has 201 columns; this tool prints up to 200.',
    );
  });

  it('names spreadsheet columns as the program does', () => {
    expect([0, 25, 26, 51, 701, 702, 16_383].map(columnLetters)).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'ZZ',
      'AAA',
      'XFD',
    ]);
  });
});

describe('convertBook', () => {
  it('prints a 60-row CSV on pages with the header row repeated, as real text', async () => {
    const book = await readBook(utf8(csvOf(people(60))), 'people.csv');
    const fractions: number[] = [];
    const result = await convertBook(book, 'people.csv', opts(), {
      loadFont,
      onProgress: (fraction) => fractions.push(fraction),
    });
    expect(result.pages).toBeGreaterThan(1);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(result.pages);
    expect(pdf.getTitle()).toBe('people');
    const pages = await pdfText(result.bytes);
    expect(pages[0]).toMatch(/^Name City Amount Person 1 Zürich 0 /);
    expect(pages[1]).toMatch(/^Name City Amount Person \d+ Zürich/);
    expect(pages.join(' ')).toContain('Person 60 Zürich 590');
    expect(pages.at(-1)).toContain(`Page ${result.pages} of ${result.pages}`);
    expect(result.report.orientation).toBe('portrait');
    expect(fractions.at(-1)).toBe(1);
    const readout = resultReadout(result, book.extras);
    expect(readout.summary?.text).toMatch(new RegExp(`^${result.pages} pages, .+, A4 portrait$`));
  });

  it('prints every sheet of a workbook from a new page, named, with bookmarks', async () => {
    const bytes = workbook([
      {
        name: 'Sales',
        rows: [
          ['Item', 'Qty'],
          ['Tea', 4],
        ],
      },
      { name: 'Costs', rows: [['Rent', 900]] },
    ]);
    const book = await readBook(bytes, 'year.xlsx');
    const result = await convertBook(book, 'year.xlsx', opts({ headerRows: '0' }), { loadFont });
    expect(result.pages).toBe(2);
    const pages = await pdfText(result.bytes);
    expect(pages[0]).toContain('Sales');
    expect(pages[0]).toContain('Tea');
    expect(pages[1]).toContain('Costs');
    expect(pages[1]).toContain('Rent 900');
    expect(result.report.sheets.map((sheet) => sheet.name)).toEqual(['Sales', 'Costs']);
  });

  it('turns a wide sheet sideways and splits what still does not fit', async () => {
    const header = Array.from({ length: 30 }, (_, index) => `Measurement ${index + 1}`);
    const rows = [
      header,
      ...Array.from({ length: 5 }, (_, r) => header.map((_, c) => `v${r}.${c}`)),
    ];
    const book = await readBook(utf8(csvOf(rows)), 'wide.csv');
    const result = await convertBook(book, 'wide.csv', opts(), { loadFont });
    expect(result.report.orientation).toBe('landscape');
    const sheet = result.report.sheets[0];
    expect(sheet?.mode).toBe('split');
    expect(sheet?.size).toBe(6);
    expect(result.pages).toBe(sheet?.parts.length);
    const pages = await pdfText(result.bytes);
    // The second part starts with the label column, then carries on where the first stopped.
    expect(pages[1]).toMatch(/^Measurement 1 Measurement \d+/);
    expect(pages[1]).toMatch(/Columns \d+–\d+/);
    const [width, height] = [result.report.width, result.report.height];
    expect(width).toBeGreaterThan(height);
  });

  it('leaves out characters the font lacks, and says which', async () => {
    const book = await readBook(utf8('Task,Status\nShip,done ✅\nTest,日本\n'), 'tasks.csv');
    const result = await convertBook(book, 'tasks.csv', opts(), { loadFont });
    expect(result.report.missing).toEqual(['✅', '日', '本']);
    expect(result.report.missingCells).toBe(2);
    const pages = await pdfText(result.bytes);
    expect(pages[0]).toContain('Ship done');
    const readout = resultReadout(result, book.extras);
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: 'The PDF’s font has no glyph for these characters, so they were left out of 2 cells: ✅ 日 本',
    });
  });

  it('refuses right-to-left text with the cell it is in', async () => {
    const book = await readBook(utf8('Name\nשרה\n'), 'names.csv');
    await expect(convertBook(book, 'names.csv', opts(), { loadFont })).rejects.toThrow(
      'Row 2, column 1, has Hebrew text, which this tool cannot lay out correctly.',
    );
  });

  it('says where characters were left out when only a sheet name lacks them', async () => {
    const bytes = workbook([
      { name: '売上', rows: [['Tea', 4]] },
      { name: 'Costs', rows: [['Rent', 900]] },
    ]);
    const book = await readBook(bytes, 'names.xlsx');
    const result = await convertBook(book, 'names.xlsx', opts({ headerRows: '0' }), { loadFont });
    expect(result.report.missing).toEqual(['売', '上']);
    expect(result.report.missingCells).toBe(0);
    expect(resultReadout(result, book.extras).sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: 'The PDF’s font has no glyph for these characters, so they were left out of the sheet names printed on the pages: 売 上',
    });
  });

  it('prints Greek, Cyrillic and accented Latin, and bold header rows', async () => {
    const book = await readBook(utf8('Πόλη,Город\nΑθήνα,Москва\nÅrhus,Kraków\n'), 'c.csv');
    const result = await convertBook(book, 'c.csv', opts({ pageNumbers: false }), { loadFont });
    expect(result.report.missing).toEqual([]);
    expect((await pdfText(result.bytes))[0]).toBe('Πόλη Город Αθήνα Москва Århus Kraków');
  });
});

describe('what the page says', () => {
  it('describes a CSV: rows, columns, encoding and delimiter', async () => {
    const book = await readBook(
      new Uint8Array([0x61, 0x3b, 0x62, 0x0a, 0xe9, 0x3b, 0x31]),
      'x.csv',
    );
    const readout = fileReadout(summarizeBook(book));
    expect(readout.summary?.text).toBe('CSV file: 2 rows');
    expect(readout.sections[0]).toEqual({
      kind: 'rows',
      rows: [
        { label: 'Rows', value: '2' },
        { label: 'Columns', value: '2' },
        {
          label: 'Read as',
          value: 'Windows-1252 (Western European), because the file is not valid UTF-8',
        },
        { label: 'Delimiter', value: 'Semicolon' },
      ],
    });
  });

  it('lists a workbook’s sheets with what is hidden, merged or missing', () => {
    const summary: BookSummary = {
      kind: 'xlsx',
      extras: { charts: 0, pictures: 0, comments: 0, shapes: false },
      sheets: [
        {
          name: 'A',
          hidden: false,
          rows: 10,
          columns: 3,
          hiddenRows: 2,
          hiddenColumns: 0,
          merges: 1,
          formulasWithoutValue: 3,
          tooManyRows: false,
        },
        {
          name: 'B',
          hidden: true,
          rows: 0,
          columns: 0,
          hiddenRows: 0,
          hiddenColumns: 0,
          merges: 0,
          formulasWithoutValue: 0,
          tooManyRows: false,
        },
      ],
    };
    const readout = fileReadout(summary);
    expect(readout.summary?.text).toBe('Excel workbook: 2 sheets, 10 rows in all');
    expect(readout.sections[0]).toMatchObject({
      kind: 'table',
      rows: [
        ['1', 'A', '10', '3', '2 hidden rows, 1 merged range'],
        ['2', 'B', '0', '0', 'hidden, empty'],
      ],
    });
    expect(readout.sections).toContainEqual(
      expect.objectContaining({
        text: expect.stringMatching(/^3 formulas were saved without a result/),
      }),
    );
  });

  it('writes counts of one in the singular', async () => {
    const book = await readBook(utf8('Only\n'), 'one.csv');
    expect(fileReadout(summarizeBook(book)).summary?.text).toBe('CSV file: 1 row');
    const result = await convertBook(book, 'one.csv', opts({ headerRows: '0' }), { loadFont });
    const readout = resultReadout(result, book.extras);
    expect(readout.sections[0]).toMatchObject({
      rows: [{ value: '1 row × 1 column on 1 page' }],
    });
    const formulas = workbook([{ name: 'S', rows: [['a', { t: 'z', f: 'A1&A1' }]] }]);
    const notes = fileReadout(summarizeBook(await readBook(formulas, 'f.xlsx'))).sections;
    expect(notes).toContainEqual(
      expect.objectContaining({ text: expect.stringMatching(/^1 formula was saved without/) }),
    );
    expect(fileReadout(summarizeBook(await readBook(formulas, 'f.xlsx'))).summary?.text).toBe(
      'Excel workbook: 1 sheet, 1 row in all',
    );
  });

  it('names the PDF after the file', () => {
    expect(pdfName('Budget 2024.xlsx')).toBe('Budget 2024.pdf');
    expect(pdfName('data')).toBe('data.pdf');
  });

  it('states every limit in the FAQ, and what to do about text it cannot shape', async () => {
    const preset = await readFile('src/tools/pdf/csv-to-pdf/meta.ts', 'utf8');
    for (const copy of [meta.faq.map((item) => item.a).join(' '), preset]) {
      expect(copy).toContain('25 MB');
      expect(copy).toContain('50,000 rows');
      expect(copy).toContain('200 columns');
      expect(copy).toContain('a million cells');
      expect(copy).toContain('three million characters');
      expect(copy).toContain('2,000 pages');
      expect(copy).toMatch(/Arabic, Hebrew/);
      expect(copy).toMatch(/Chinese/);
    }
    const book = await readBook(utf8('Name\nمريم\n'), 'names.csv');
    const error = await convertBook(book, 'names.csv', opts(), { loadFont }).then(
      (): { detail?: string } => ({}),
      (caught: unknown) => caught as { detail?: string },
    );
    expect(error.detail).toMatch(/delete or replace that text/);
  });
});

describe('values and rows, read back from the PDF', () => {
  it('prints values as the workbook formats them', async () => {
    const bytes = workbook([
      {
        name: 'Formats',
        rows: [[45000.5, 45000, 0.125, -1234.5, 1234567.891, 0.000012345, '00123', true]],
        setup: (sheet) => {
          const format = (ref: string, z: string) => ((sheet[ref] as XLSX.CellObject).z = z);
          format('A1', 'yyyy-mm-dd hh:mm');
          format('B1', 'dd/mm/yyyy');
          format('C1', '0.0%');
          format('D1', '#,##0.00;(#,##0.00)');
          format('E1', '"$"#,##0.00');
          format('F1', '0.00E+00');
          sheet.I1 = { t: 'e', v: 7, w: '#DIV/0!' };
          sheet['!ref'] = 'A1:I1';
        },
      },
    ]);
    const book = await readBook(bytes, 'formats.xlsx');
    expect(book.sheets[0]?.rows[0]?.cells).toEqual([
      '2023-03-15 12:00',
      '15/03/2023',
      '12.5%',
      '(1,234.50)',
      '$1,234,567.89',
      '1.23E-05',
      '00123',
      'TRUE',
      '#DIV/0!',
    ]);
    // The 1904 date system moves the same serial number four years on.
    const book1904 = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([[45000]]);
    (sheet.A1 as XLSX.CellObject).z = 'yyyy-mm-dd';
    XLSX.utils.book_append_sheet(book1904, sheet, 'S');
    book1904.Workbook = { WBProps: { date1904: true } };
    const mac = new Uint8Array(
      XLSX.write(book1904, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer,
    );
    expect((await readBook(mac, 'mac.xlsx')).sheets[0]?.rows[0]?.cells).toEqual(['2027-03-16']);
  });

  it('prints every row once, in order, with the header rows on every page, at page breaks', async () => {
    const csv = (rows: number, headerRows: number) =>
      [
        ...Array.from({ length: headerRows }, (_, index) => `Head${index},City,Amount`),
        ...Array.from({ length: rows }, (_, index) => `P${index + 1},Zürich,${index * 10}`),
      ].join('\n');
    const printed = async (rows: number, headerRows: number) => {
      const book = await readBook(utf8(csv(rows, headerRows)), 'p.csv');
      const options = opts({ headerRows: String(headerRows) as Options['headerRows'] });
      const result = await convertBook(book, 'p.csv', options, { loadFont });
      return (await pdfText(result.bytes)).map((text) => text.split(' '));
    };
    for (const headerRows of [0, 1, 2]) {
      const perPage = (await printed(120, headerRows))[0]?.filter((word) => /^P\d+$/.test(word))
        .length as number;
      for (const rows of [1, perPage, perPage + 1, 2 * perPage + 1]) {
        const pages = await printed(rows, headerRows);
        expect(pages).toHaveLength(Math.ceil(rows / perPage));
        const labels = pages.flat().filter((word) => /^P\d+$/.test(word));
        expect(labels).toEqual(Array.from({ length: rows }, (_, index) => `P${index + 1}`));
        for (const page of pages) {
          expect(page.slice(0, 3 * headerRows)).toEqual(
            Array.from({ length: headerRows }, (_, index) => [
              `Head${index}`,
              'City',
              'Amount',
            ]).flat(),
          );
        }
      }
    }
  }, 60_000);
});
