import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { CellObject } from 'xlsx';
import {
  cellName,
  columnName,
  detectWorkbookFormat,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_ENTRY_BYTES,
  MAX_ZIP_TOTAL_BYTES,
  readWorkbook,
  sheetName,
  writeWorkbook,
} from './index';

type Cells = Record<string, CellObject>;

/** A workbook written by SheetJS itself, from cells given by address. */
async function book(
  sheets: { name: string; cells: Cells; hidden?: 0 | 1 | 2 }[],
  bookType: 'xlsx' | 'ods' | 'biff8' = 'xlsx',
): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws: Record<string, unknown> = { ...sheet.cells };
    let end = { r: 0, c: 0 };
    for (const address of Object.keys(sheet.cells)) {
      const at = XLSX.utils.decode_cell(address);
      end = { r: Math.max(end.r, at.r), c: Math.max(end.c, at.c) };
    }
    ws['!ref'] = XLSX.utils.encode_range({ r: 0, c: 0 }, end);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  wb.Workbook = {
    Sheets: sheets.map((sheet) => ({ Hidden: sheet.hidden ?? 0 })),
  };
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType }) as ArrayBuffer);
}

describe('columnName and cellName', () => {
  it('counts in bijective base 26', () => {
    expect(columnName(0)).toBe('A');
    expect(columnName(25)).toBe('Z');
    expect(columnName(26)).toBe('AA');
    expect(columnName(701)).toBe('ZZ');
    expect(columnName(702)).toBe('AAA');
    expect(columnName(16_383)).toBe('XFD');
    expect(cellName(2, 1)).toBe('B3');
  });
});

describe('detectWorkbookFormat', () => {
  it('tells the three kinds apart by signature', async () => {
    expect(detectWorkbookFormat(await book([{ name: 'A', cells: {} }]))).toBe('xlsx');
    expect(detectWorkbookFormat(await book([{ name: 'A', cells: {} }], 'ods'))).toBe('ods');
    expect(detectWorkbookFormat(await book([{ name: 'A', cells: {} }], 'biff8'))).toBe('xls');
    expect(detectWorkbookFormat(new TextEncoder().encode('a,b\n1,2'))).toBeNull();
    expect(detectWorkbookFormat(new Uint8Array())).toBeNull();
  });
});

describe('readWorkbook', () => {
  it('reads values, sheet order and Unicode text', async () => {
    const bytes = await book([
      {
        name: 'Données',
        cells: {
          A1: { t: 's', v: 'Ville' },
          B1: { t: 's', v: 'Population' },
          A2: { t: 's', v: 'Zürich 🇨🇭' },
          B2: { t: 'n', v: 421878 },
          A3: { t: 's', v: '東京' },
          C3: { t: 'b', v: true },
        },
      },
      { name: 'Second', cells: { B2: { t: 's', v: 'x' } } },
    ]);
    const result = await readWorkbook(bytes);
    expect(result.format).toBe('xlsx');
    expect(result.sheets.map((sheet) => sheet.name)).toEqual(['Données', 'Second']);
    const [first, second] = result.sheets;
    expect(first?.rows).toEqual([
      ['Ville', 'Population', ''],
      ['Zürich 🇨🇭', '421878', ''],
      ['東京', '', 'TRUE'],
    ]);
    expect(first?.width).toBe(3);
    // The used range starts at A1 even when the first cell is further in.
    expect(second?.rows).toEqual([
      ['', ''],
      ['', 'x'],
    ]);
  });

  it('applies number formats when shown and gives exact values when raw', async () => {
    const bytes = await book([
      {
        name: 'Formats',
        cells: {
          A1: { t: 'n', v: 1234.5, z: '#,##0.00' },
          B1: { t: 'n', v: 0.125, z: '0%' },
          C1: { t: 'n', v: 45365, z: 'yyyy-mm-dd' },
          D1: { t: 'n', v: 45365.395833333336, z: 'm/d/yy h:mm' },
          E1: { t: 'n', v: 0.5, z: 'h:mm' },
          F1: { t: 'n', v: 0.1 + 0.2 },
        },
      },
    ]);
    const shown = await readWorkbook(bytes, { values: 'shown' });
    expect(shown.sheets[0]?.rows[0]).toEqual([
      '1,234.50',
      '13%',
      '2024-03-14',
      '3/14/24 9:30',
      '12:00',
      '0.3',
    ]);
    const raw = await readWorkbook(bytes, { values: 'raw' });
    expect(raw.sheets[0]?.rows[0]).toEqual([
      '1234.5',
      '0.125',
      '2024-03-14',
      '2024-03-14T09:30:00',
      '12:00:00',
      '0.30000000000000004',
    ]);
  });

  it('shows formulas as their saved values and counts them', async () => {
    const bytes = await book([
      {
        name: 'F',
        cells: {
          A1: { t: 'n', v: 3 },
          B1: { t: 'n', v: 6, f: 'A1*2' },
          C1: { t: 's', v: 'big', f: 'IF(A1>2,"big","small")' },
          D1: { t: 'e', v: 7, w: '#DIV/0!', f: 'A1/0' },
        },
      },
    ]);
    const sheet = (await readWorkbook(bytes)).sheets[0];
    expect(sheet?.rows).toEqual([['3', '6', 'big', '#DIV/0!']]);
    expect(sheet?.formulas).toBe(3);
    expect(sheet?.uncalculated).toBe(0);
  });

  it('reads OpenDocument and Excel 97-2003 files', async () => {
    const cells: Cells = { A1: { t: 's', v: 'name' }, B1: { t: 'n', v: 2.5 } };
    for (const type of ['ods', 'biff8'] as const) {
      const result = await readWorkbook(await book([{ name: 'S', cells }], type));
      expect(result.format).toBe(type === 'ods' ? 'ods' : 'xls');
      expect(result.sheets[0]?.rows).toEqual([['name', '2.5']]);
    }
  });

  it('marks hidden sheets', async () => {
    const bytes = await book([
      { name: 'Shown', cells: { A1: { t: 's', v: 'a' } } },
      { name: 'Hidden', cells: { A1: { t: 's', v: 'b' } }, hidden: 1 },
      { name: 'Very', cells: { A1: { t: 's', v: 'c' } }, hidden: 2 },
    ]);
    const hidden = (await readWorkbook(bytes)).sheets.map((sheet) => sheet.hidden);
    expect(hidden).toEqual([false, true, true]);
  });

  it('measures the used range from the cells, not from the declared dimension', async () => {
    // Written honestly, then given a dimension that claims the whole grid.
    const files = unzipSync(await book([{ name: 'Lies', cells: { A1: { t: 's', v: 'only' } } }]));
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']!);
    files['xl/worksheets/sheet1.xml'] = strToU8(
      xml.replace(/<dimension[^>]*>/, '<dimension ref="A1:XFD1048576"/>'),
    );
    const bytes = zipSync(files);
    const sheet = (await readWorkbook(bytes, { maxCells: 10 })).sheets[0];
    expect(sheet?.rows).toEqual([['only']]);
  });

  it('gives an empty sheet no rows', async () => {
    const sheet = (await readWorkbook(await book([{ name: 'Blank', cells: {} }]))).sheets[0];
    expect(sheet?.rows).toEqual([]);
    expect(sheet?.width).toBe(0);
  });

  it('refuses a sheet whose used range is over the cell limit, naming it', async () => {
    const bytes = await book([
      { name: 'Wide', cells: { A1: { t: 's', v: 'a' }, Z1000: { t: 's', v: 'z' } } },
    ]);
    await expect(readWorkbook(bytes, { maxCells: 25_999 })).rejects.toThrow(
      'The sheet “Wide” spans 26,000 cells, more than the 25,999 this tool can lay out.',
    );
    const ok = await readWorkbook(bytes, { maxCells: 26_000 });
    expect(ok.sheets[0]?.rows).toHaveLength(1000);
  });

  it('refuses empty bytes, text and other files', async () => {
    await expect(readWorkbook(new Uint8Array())).rejects.toThrow('This file is empty.');
    await expect(readWorkbook(new TextEncoder().encode('a,b\n1,2'))).rejects.toThrow(
      'This is not an Excel or OpenDocument spreadsheet.',
    );
    await expect(readWorkbook(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).rejects.toThrow(
      'This is not an Excel or OpenDocument spreadsheet.',
    );
  });

  it('refuses a zip that is not a workbook as unreadable', async () => {
    const zip = zipSync({ 'readme.txt': new TextEncoder().encode('hello') });
    await expect(readWorkbook(zip)).rejects.toThrow('This workbook could not be read.');
  });

  it('refuses a truncated workbook as unreadable', async () => {
    const bytes = await book([{ name: 'A', cells: { A1: { t: 's', v: 'a' } } }]);
    await expect(readWorkbook(bytes.slice(0, 200))).rejects.toThrow(
      'This workbook could not be read.',
    );
  });

  it('refuses ZIP bombs (oversized entry, oversized total, excessive entry count) before parsing', async () => {
    const rawZip = (entries: { name: string; uncompressedSize: number }[]): Uint8Array => {
      const locals: Uint8Array[] = [];
      const centrals: Uint8Array[] = [];
      let offset = 0;
      let cdSize = 0;
      for (const entry of entries) {
        const nameBytes = strToU8(entry.name);
        const local = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(26, nameBytes.length, true);
        local.set(nameBytes, 30);
        locals.push(local);

        const central = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint32(24, entry.uncompressedSize, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(42, offset, true);
        central.set(nameBytes, 46);
        centrals.push(central);

        offset += local.length;
        cdSize += central.length;
      }
      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, entries.length, true);
      ev.setUint16(10, entries.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, offset, true);
      const out = new Uint8Array(offset + cdSize + 22);
      let cursor = 0;
      for (const part of locals) {
        out.set(part, cursor);
        cursor += part.length;
      }
      for (const part of centrals) {
        out.set(part, cursor);
        cursor += part.length;
      }
      out.set(eocd, cursor);
      return out;
    };

    const hugeEntry = rawZip([
      { name: '[Content_Types].xml', uncompressedSize: MAX_ZIP_ENTRY_BYTES + 1 },
    ]);
    await expect(readWorkbook(hugeEntry)).rejects.toThrow('This workbook could not be read.');

    const hugeTotal = rawZip([
      { name: '[Content_Types].xml', uncompressedSize: MAX_ZIP_ENTRY_BYTES },
      { name: 'xl/worksheets/sheet1.xml', uncompressedSize: MAX_ZIP_ENTRY_BYTES },
      { name: 'xl/worksheets/sheet2.xml', uncompressedSize: MAX_ZIP_TOTAL_BYTES },
    ]);
    await expect(readWorkbook(hugeTotal)).rejects.toThrow('This workbook could not be read.');

    const manyEntries = rawZip(
      Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, i) => ({
        name: `f${i}`,
        uncompressedSize: 0,
      })),
    );
    await expect(readWorkbook(manyEntries)).rejects.toThrow('This workbook could not be read.');
  });

  it('refuses a Local File Header ZIP64 extra field bomb with small central directory sizes', async () => {
    const buildLfhZip64Bomb = (opts: {
      localSizeField: number;
      includeExtra: boolean;
      zip64Uncompressed?: bigint;
    }): Uint8Array => {
      const nameBytes = strToU8('[Content_Types].xml');
      const extra = opts.includeExtra ? new Uint8Array(20) : new Uint8Array(0);
      if (opts.includeExtra) {
        const ev = new DataView(extra.buffer);
        ev.setUint16(0, 0x0001, true);
        ev.setUint16(2, 16, true);
        ev.setBigUint64(4, opts.zip64Uncompressed ?? BigInt(MAX_ZIP_ENTRY_BYTES + 1024), true);
        ev.setBigUint64(12, 16n, true);
      }
      const local = new Uint8Array(30 + nameBytes.length + extra.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 45, true);
      lv.setUint32(18, opts.localSizeField, true);
      lv.setUint32(22, opts.localSizeField, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, extra.length, true);
      local.set(nameBytes, 30);
      local.set(extra, 30 + nameBytes.length);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 45, true);
      cv.setUint16(6, 45, true);
      cv.setUint32(20, 16, true);
      cv.setUint32(24, 16, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, 0, true);
      central.set(nameBytes, 46);

      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, 1, true);
      ev.setUint16(10, 1, true);
      ev.setUint32(12, central.length, true);
      ev.setUint32(16, local.length, true);

      const out = new Uint8Array(local.length + central.length + eocd.length);
      out.set(local, 0);
      out.set(central, local.length);
      out.set(eocd, local.length + central.length);
      return out;
    };

    // Small 32-bit CD sizes + 0xffffffff LFH sentinel with oversized ZIP64 extra field.
    await expect(
      readWorkbook(buildLfhZip64Bomb({ localSizeField: 0xffffffff, includeExtra: true })),
    ).rejects.toThrow('This workbook could not be read.');

    // Small 32-bit CD & LFH sizes with forged 0x0001 ZIP64 extra field (SheetJS trusts 0x0001!).
    await expect(
      readWorkbook(buildLfhZip64Bomb({ localSizeField: 16, includeExtra: true })),
    ).rejects.toThrow('This workbook could not be read.');

    // LFH 0xffffffff sentinel without any matching ZIP64 extra field.
    await expect(
      readWorkbook(buildLfhZip64Bomb({ localSizeField: 0xffffffff, includeExtra: false })),
    ).rejects.toThrow('This workbook could not be read.');
  });

  it('reads a valid workbook whose ZIP comment contains PK\\x05\\x06', async () => {
    const raw = await book([{ name: 'Commented', cells: { A1: { t: 's', v: 'hello' } } }]);
    // Append a ZIP archive comment containing a fake EOCD signature followed by trailing bytes.
    const comment = new Uint8Array([
      0x6e, 0x6f, 0x74, 0x65, 0x20, 0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff,
      0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x21,
    ]);
    const withComment = new Uint8Array(raw.length + comment.length);
    withComment.set(raw);
    // Original EOCD has commentLen 0 at raw.length - 2.
    new DataView(withComment.buffer).setUint16(raw.length - 2, comment.length, true);
    withComment.set(comment, raw.length);

    const parsed = await readWorkbook(withComment);
    expect(parsed.sheets[0]?.name).toBe('Commented');
    expect(parsed.sheets[0]?.rows).toEqual([['hello']]);
  });

  it('refuses corrupt CFB headers (bad sector shift, bogus FAT/DIFAT counts, truncated file)', async () => {
    const validXls = await book([{ name: 'S', cells: { A1: { t: 's', v: 'ok' } } }], 'biff8');
    // Sanity check valid CFB workbook still reads.
    expect((await readWorkbook(validXls)).sheets[0]?.rows).toEqual([['ok']]);

    // Truncated CFB (< 512 bytes)
    await expect(readWorkbook(validXls.slice(0, 64))).rejects.toThrow(
      'This workbook could not be read.',
    );

    // Invalid sector shift
    const badShift = validXls.slice();
    new DataView(badShift.buffer).setUint16(30, 15, true);
    await expect(readWorkbook(badShift)).rejects.toThrow('This workbook could not be read.');

    // Bogus DIFAT sector count (far beyond sectors in file)
    const badDifat = validXls.slice();
    new DataView(badDifat.buffer).setUint32(72, 1_000_000, true);
    await expect(readWorkbook(badDifat)).rejects.toThrow('This workbook could not be read.');

    // Bogus FAT sector count
    const badFat = validXls.slice();
    new DataView(badFat.buffer).setUint32(44, 1_000_000, true);
    await expect(readWorkbook(badFat)).rejects.toThrow('This workbook could not be read.');

    // Bogus mini-FAT sector count
    const badMiniFat = validXls.slice();
    new DataView(badMiniFat.buffer).setUint32(64, 1_000_000, true);
    await expect(readWorkbook(badMiniFat)).rejects.toThrow('This workbook could not be read.');
  });
});

describe('sheetName', () => {
  it('replaces forbidden characters and trims apostrophes', () => {
    expect(sheetName('Q1/Q2: [sales]?*', new Set())).toBe('Q1 Q2 sales');
    expect(sheetName("'quoted'", new Set())).toBe('quoted');
  });

  it('cuts to 31 characters without splitting an emoji', () => {
    const name = sheetName(`${'a'.repeat(30)}😀😀`, new Set());
    expect(name).toBe('a'.repeat(30));
    expect(sheetName('b'.repeat(40), new Set())).toHaveLength(31);
  });

  it('numbers repeats, ignoring case, within the limit', () => {
    const taken = new Set<string>();
    expect(sheetName('Data', taken)).toBe('Data');
    expect(sheetName('data', taken)).toBe('data (2)');
    expect(sheetName('DATA', taken)).toBe('DATA (3)');
    const long = 'x'.repeat(31);
    expect(sheetName(long, taken)).toBe(long);
    expect(sheetName(long, taken)).toBe(`${'x'.repeat(27)} (2)`);
  });

  it('names an empty or reserved name by its position', () => {
    const taken = new Set<string>(['a']);
    expect(sheetName('  ', taken)).toBe('Sheet2');
    expect(sheetName('History', taken)).toBe('Sheet3');
  });
});

describe('writeWorkbook', () => {
  it('round-trips values through a real .xlsx', async () => {
    const bytes = await writeWorkbook([
      {
        name: 'People',
        rows: [
          ['name', 'age', 'member'],
          ['Ada 🧮', 36, true],
          ['=1+1', null, false],
          ['__proto__', -0.5, null],
        ],
      },
      { name: 'people', rows: [['second']] },
    ]);
    expect(detectWorkbookFormat(bytes)).toBe('xlsx');
    const result = await readWorkbook(bytes, { values: 'raw' });
    expect(result.sheets.map((sheet) => sheet.name)).toEqual(['People', 'people (2)']);
    const sheet = result.sheets[0];
    expect(sheet?.rows).toEqual([
      ['name', 'age', 'member'],
      ['Ada 🧮', '36', 'TRUE'],
      ['=1+1', '', 'FALSE'],
      ['__proto__', '-0.5', ''],
    ]);
    // A string that looks like a formula stays text.
    expect(sheet?.formulas).toBe(0);
  });

  it('writes numbers as numbers', async () => {
    const XLSX = await import('xlsx');
    const bytes = await writeWorkbook([{ name: 'N', rows: [[42, '42']] }]);
    const wb = XLSX.read(bytes, { type: 'array' });
    expect(wb.Sheets.N?.A1?.t).toBe('n');
    expect(wb.Sheets.N?.B1?.t).toBe('s');
  });

  it('refuses what Excel cannot hold', async () => {
    await expect(writeWorkbook([])).rejects.toThrow('There is nothing to put in the workbook.');
    await expect(writeWorkbook([{ name: 'T', rows: [['x'.repeat(32_768)]] }])).rejects.toThrow(
      'Cell A1 of “T” holds more than 32,767 characters, the most an Excel cell can hold.',
    );
    await expect(
      writeWorkbook([{ name: 'W', rows: [new Array<string>(16_385).fill('a')] }]),
    ).rejects.toThrow('“W” has 16,385 columns. An Excel sheet holds at most 16,384.');
    const tall = { length: 1_048_577 } as unknown as string[][];
    await expect(writeWorkbook([{ name: 'H', rows: tall }])).rejects.toThrow(
      '“H” has 1,048,577 rows. An Excel sheet holds at most 1,048,576.',
    );
  });

  it('accepts a cell of exactly 32,767 characters', async () => {
    const text = 'y'.repeat(32_767);
    const bytes = await writeWorkbook([{ name: 'T', rows: [[text]] }]);
    expect((await readWorkbook(bytes)).sheets[0]?.rows[0]?.[0]).toBe(text);
  });
});
