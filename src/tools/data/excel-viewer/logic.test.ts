import { describe, expect, it } from 'vitest';
import { writeWorkbook, type SheetTable } from '@/engines/spreadsheet-workbook';
import type { ReadoutSection } from '@/lib/readout';
import {
  cutText,
  PREVIEW_COLUMNS,
  PREVIEW_ROWS,
  previewSheet,
  previewWorkbook,
  sampleWorkbook,
  sheetReadout,
  type WorkbookPreview,
} from './logic';

function table(rows: string[][], extra: Partial<SheetTable> = {}): SheetTable {
  return {
    name: 'S',
    hidden: false,
    rows,
    width: rows[0]?.length ?? 0,
    formulas: 0,
    uncalculated: 0,
    merges: 0,
    ...extra,
  };
}

function grid(rows: number, columns: number): string[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => `${r}:${c}`),
  );
}

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
const tableOf = (sections: ReadoutSection[]) =>
  sections.find((section) => section.kind === 'table');

describe('cutText', () => {
  it('leaves short text alone and cuts long text without splitting a character', () => {
    expect(cutText('abc', 3)).toBe('abc');
    expect(cutText('abcd', 3)).toBe('abc…');
    expect(cutText('ab😀c', 3)).toBe('ab…');
    expect(cutText('', 3)).toBe('');
  });
});

describe('previewSheet', () => {
  it('keeps at most the preview rows and columns, with the real counts', () => {
    const preview = previewSheet(table(grid(PREVIEW_ROWS + 10, PREVIEW_COLUMNS + 3)));
    expect(preview.rows).toHaveLength(PREVIEW_ROWS);
    expect(preview.rows[0]).toHaveLength(PREVIEW_COLUMNS);
    expect(preview.rowCount).toBe(PREVIEW_ROWS + 10);
    expect(preview.columnCount).toBe(PREVIEW_COLUMNS + 3);
    expect(preview.cutCells).toBe(false);
  });

  it('cuts very long cells and says so', () => {
    const preview = previewSheet(table([['x'.repeat(1000)]]));
    expect(preview.rows[0]?.[0]).toBe(`${'x'.repeat(300)}…`);
    expect(preview.cutCells).toBe(true);
  });
});

describe('sheetReadout', () => {
  const book = (sheets: SheetTable[]): WorkbookPreview => ({
    format: 'xlsx',
    sheets: sheets.map(previewSheet),
  });

  it('labels columns with letters and rows with numbers', () => {
    const readout = sheetReadout(
      book([
        table([
          ['a', 'b'],
          ['c', 'd'],
        ]),
      ]),
      0,
    );
    expect(readout.summary?.text).toBe('“S”: 2 rows by 2 columns.');
    const cells = tableOf(readout.sections);
    expect(cells).toMatchObject({
      columns: ['#', 'A', 'B'],
      rows: [
        ['1', 'a', 'b'],
        ['2', 'c', 'd'],
      ],
    });
  });

  it('says when only part of a sheet is shown', () => {
    const readout = sheetReadout(book([table(grid(PREVIEW_ROWS + 1, 60))]), 0);
    expect(notes(readout.sections)).toContain(
      'Showing the first 500 of 501 rows and the first 52 of 60 columns. The Excel to CSV converter exports everything.',
    );
    const rowsOnly = sheetReadout(book([table(grid(PREVIEW_ROWS + 1, 2))]), 0);
    expect(notes(rowsOnly.sections)).toContain(
      'Showing the first 500 of 501 rows. The Excel to CSV converter exports every row.',
    );
  });

  it('notes hidden sheets, formulas, missing results and merges', () => {
    const readout = sheetReadout(
      book([table([['1']], { hidden: true, formulas: 3, uncalculated: 1, merges: 2 })]),
      0,
    );
    expect(notes(readout.sections)).toEqual([
      'This sheet is hidden in the workbook. It is shown here so nothing is missed.',
      '3 cells hold a formula. Each shows the value the file was last saved with; formulas are not recalculated here.',
      '1 formula was saved without a result and shows as empty.',
      '2 merged ranges: the value of each is shown in its top-left cell.',
    ]);
  });

  it('shows an empty sheet as empty, with no table', () => {
    const readout = sheetReadout(book([table([])]), 0);
    expect(readout.summary?.text).toBe('“S” is empty.');
    expect(tableOf(readout.sections)).toBeUndefined();
  });

  it('returns nothing for a sheet that does not exist', () => {
    expect(sheetReadout(book([]), 3)).toEqual({ sections: [] });
  });
});

describe('previewWorkbook', () => {
  it('reads every sheet of a real workbook', async () => {
    const bytes = await writeWorkbook([
      {
        name: 'Ventes',
        rows: [
          ['Ville', 'Total'],
          ['Zürich 🇨🇭', 1200.5],
        ],
      },
      { name: '東京', rows: [] },
    ]);
    const preview = await previewWorkbook(bytes, 'shown');
    expect(preview.format).toBe('xlsx');
    expect(preview.sheets.map((sheet) => sheet.name)).toEqual(['Ventes', '東京']);
    expect(preview.sheets[0]?.rows).toEqual([
      ['Ville', 'Total'],
      ['Zürich 🇨🇭', '1200.5'],
    ]);
  });

  it('refuses a file that is not a workbook', async () => {
    await expect(previewWorkbook(new TextEncoder().encode('hello'), 'shown')).rejects.toThrow(
      'This is not an Excel or OpenDocument spreadsheet.',
    );
  });

  it('builds a sample whose savings add up', async () => {
    const preview = await previewWorkbook(await sampleWorkbook(), 'raw');
    const [budget, notesSheet] = preview.sheets;
    expect(budget?.name).toBe('Budget');
    expect(notesSheet?.rowCount).toBe(3);
    for (const row of budget?.rows.slice(1) ?? []) {
      const [, income, rent, groceries, transport, saved] = row.map(Number);
      expect(income! - rent! - groceries! - transport!).toBeCloseTo(saved!, 6);
    }
  });
});
