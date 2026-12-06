import { describe, expect, it } from 'vitest';
import {
  pickFace,
  type Face,
  type FontMetrics,
  type LaidOutPage,
  type PlacedItem,
} from '@/engines/pdf-compose';
import {
  fitColumns,
  LINE,
  PAD_Y,
  planSheets,
  type SheetLayoutOptions,
  type Table,
  type TableRow,
} from './layout';

/**
 * A fixed-width fake: every character is half the type size wide, and the fonts cover
 * everything below U+3000 except the snowman.
 */
const covers = (_face: Face, character: string) =>
  (character.codePointAt(0) ?? 0) < 0x3000 && character !== '☃';
const metrics: FontMetrics = {
  faceFor: (character, style) => pickFace(character, style, covers),
  widthOf: (text, _face, size) => [...text].length * size * 0.5,
};

/** A page 300 × 400 points with 20-point margins: 260 wide and 360 tall inside them. */
const PAGE = { width: 300, height: 400, margins: { top: 20, right: 20, bottom: 20, left: 20 } };

function options(overrides: Partial<SheetLayoutOptions> = {}): SheetLayoutOptions {
  return {
    page: PAGE,
    orientation: 'portrait',
    fontSize: 10,
    headerRows: 1,
    labelColumns: 1,
    fit: 'shrink',
    grid: true,
    zebra: false,
    pageNumbers: true,
    sheetNames: false,
    maxPages: 2000,
    ...overrides,
  };
}

function table(rows: string[][], name = '', numeric?: number[]): Table {
  const columns = Math.max(...rows.map((row) => row.length));
  return {
    name,
    columnNames: Array.from({ length: columns }, (_, index) => String.fromCharCode(65 + index)),
    rows: rows.map((cells, index): TableRow => ({
      cells,
      source: index + 1,
      ...(numeric ? { numeric: new Set(numeric) } : {}),
    })),
  };
}

const people = (count: number): string[][] => [
  ['Name', 'Amount'],
  ...Array.from({ length: count }, (_, index) => [`Person ${index + 1}`, String(index * 10)]),
];

function texts(page: LaidOutPage): string[] {
  return page.items.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
}

function plan(tables: Table[], overrides: Partial<SheetLayoutOptions> = {}) {
  const { document, report } = planSheets(tables, options(overrides), metrics);
  return { pages: [...document.pages], document, report };
}

describe('fitColumns', () => {
  it('keeps natural widths when they fit: longest line plus padding', () => {
    const fit = fitColumns(
      [
        { min: 3, max: 5 },
        { min: 2, max: 4 },
      ],
      200,
      10,
      'shrink',
      1,
    );
    expect(fit.mode).toBe('natural');
    expect(fit.size).toBe(10);
    expect(fit.bands).toHaveLength(1);
    // (5 + 2 × 0.35) × 10 and (4 + 0.7) × 10.
    expect(fit.bands[0]?.widths.map((width) => Math.round(width * 100) / 100)).toEqual([57, 47]);
    expect(fit.labelColumns).toBe(0);
  });

  it('gives an empty column a narrow width and caps a long one at 24 em', () => {
    const fit = fitColumns(
      [
        { min: 0, max: 0 },
        { min: 2, max: 100 },
      ],
      1000,
      10,
      'shrink',
      0,
    );
    expect(fit.bands[0]?.widths.map((width) => Math.round(width * 100) / 100)).toEqual([22, 247]);
  });

  it('wraps text columns down to 8 em before shrinking anything', () => {
    const fit = fitColumns(
      [
        { min: 5, max: 30 },
        { min: 2, max: 4 },
      ],
      200,
      10,
      'shrink',
      1,
    );
    expect(fit.mode).toBe('wrapped');
    expect(fit.size).toBe(10);
    // Minimums 87 and 47, maximums 247 and 47: the 66 points to spare go to the first column.
    expect(fit.bands[0]?.widths.map((width) => Math.round(width * 100) / 100)).toEqual([153, 47]);
  });

  it('shrinks the type to fit the page width, down to 6 pt', () => {
    const ten = Array.from({ length: 10 }, () => ({ min: 10, max: 10 }));
    const fit = fitColumns(ten, 700, 10, 'shrink', 1);
    expect(fit.mode).toBe('shrunk');
    expect(fit.size).toBeCloseTo(700 / 107, 6);
    expect(fit.bands).toHaveLength(1);
    expect(fit.bands[0]?.widths.reduce((total, width) => total + width, 0)).toBeCloseTo(700, 6);
  });

  it('splits the columns into parts below 6 pt, repeating the label column in each', () => {
    const ten = Array.from({ length: 10 }, () => ({ min: 10, max: 10 }));
    const fit = fitColumns(ten, 500, 10, 'shrink', 1);
    expect(fit.mode).toBe('split');
    expect(fit.size).toBe(6);
    // Each column is 10.7 em × 6 = 64.2 pt; after the label column, 435.8 pt holds six.
    expect(fit.bands.map((band) => band.columns)).toEqual([
      [0, 1, 2, 3, 4, 5, 6],
      [0, 7, 8, 9],
    ]);
    expect(fit.labelColumns).toBe(1);
    for (const band of fit.bands) {
      expect(band.widths.reduce((total, width) => total + width, 0)).toBeLessThanOrEqual(500);
    }
  });

  it('keeps the type size and splits when told not to shrink', () => {
    const ten = Array.from({ length: 10 }, () => ({ min: 10, max: 10 }));
    const fit = fitColumns(ten, 700, 10, 'split', 0);
    expect(fit.mode).toBe('split');
    expect(fit.size).toBe(10);
    // 107 pt a column: six to a 700-point page.
    expect(fit.bands.map((band) => band.columns.length)).toEqual([6, 4]);
    expect(fit.labelColumns).toBe(0);
  });

  it('repeats fewer label columns when they would take over 40% of the width', () => {
    const wide = Array.from({ length: 8 }, () => ({ min: 20, max: 20 }));
    const fit = fitColumns(wide, 400, 6, 'shrink', 3);
    // A 20-em column at 6 pt is 124.2 pt: one is 31% of 400, two would be 62%.
    expect(fit.labelColumns).toBe(1);
    expect(fit.labelsReduced).toBe(true);
    expect(fit.bands.every((band) => band.columns[0] === 0)).toBe(true);
  });

  it('never repeats every column as a label', () => {
    const fit = fitColumns([{ min: 30, max: 30 }], 100, 10, 'split', 3);
    expect(fit.labelColumns).toBe(0);
    expect(fit.bands).toEqual([{ columns: [0], widths: [100] }]);
  });
});

describe('planSheets', () => {
  it('repeats the header row at the top of every page', () => {
    const { pages, report } = plan([table(people(60))]);
    expect(pages.length).toBeGreaterThan(1);
    expect(report.pages).toBe(pages.length);
    for (const page of pages) expect(texts(page).slice(0, 2)).toEqual(['Name', 'Amount']);
    // Every row is printed once.
    const all = pages.flatMap(texts).filter((text) => text.startsWith('Person '));
    expect(all).toHaveLength(60);
    expect(all.at(-1)).toBe('Person 60');
    expect(report.sheets[0]?.headerRepeated).toBe(true);
  });

  it('fits as many rows on a page as the height allows', () => {
    const { pages } = plan([table(people(60))], { pageNumbers: false });
    // Rows are 10 × 1.2 + 2 × 2 = 16 points; 360 points of room hold the header and 21 rows.
    const rowHeight = 10 * LINE + 2 * PAD_Y * 10;
    expect(rowHeight).toBe(16);
    expect(texts(pages[0] as LaidOutPage).filter((text) => text.startsWith('Person'))).toHaveLength(
      21,
    );
  });

  it('prints several header rows, or none', () => {
    const rows = [['Region', 'Q1'], ['', 'units'], ...people(30).slice(1)];
    const two = plan([table(rows)], { headerRows: 2 });
    expect(texts(two.pages[1] as LaidOutPage).slice(0, 3)).toEqual(['Region', 'Q1', 'units']);
    const none = plan([table(rows)], { headerRows: 0 });
    expect(texts(none.pages[1] as LaidOutPage)[0]).toMatch(/^Person/);
    expect(none.report.sheets[0]?.headerRows).toBe(0);
  });

  it('draws header rows in bold and body rows in the regular face', () => {
    const { pages } = plan([table(people(2))]);
    const faces = (pages[0] as LaidOutPage).items.flatMap((item) =>
      item.kind === 'text' && item.text !== 'Page 1 of 1' ? [[item.text, item.face]] : [],
    );
    expect(faces.slice(0, 3)).toEqual([
      ['Name', 'sans-bold'],
      ['Amount', 'sans-bold'],
      ['Person 1', 'sans'],
    ]);
  });

  it('aligns numbers to the right of their column', () => {
    const { pages } = plan([
      table(
        [
          ['Item', 'Cost'],
          ['Tea', '5'],
          ['Coffee', '125'],
        ],
        '',
        [1],
      ),
    ]);
    const xs = (pages[0] as LaidOutPage).items.flatMap((item) =>
      item.kind === 'text' && /^\d+$/.test(item.text) ? [item.x + item.text.length * 5] : [],
    );
    // The right edges of "5" and "125" line up.
    expect(xs).toHaveLength(2);
    expect(xs[0]).toBeCloseTo(xs[1] as number, 6);
  });

  it('wraps long text in its cell and makes the row taller', () => {
    const long = 'word '.repeat(60).trim();
    const { pages } = plan([table([['Note'], [long]])], { pageNumbers: false });
    const words = texts(pages[0] as LaidOutPage).filter((text) => text.includes('word'));
    expect(words.length).toBeGreaterThan(1);
    const ys = (pages[0] as LaidOutPage).items.flatMap((item) =>
      item.kind === 'text' && item.text.includes('word') ? [item.y] : [],
    );
    expect(new Set(ys).size).toBe(words.length);
  });

  it('splits a row taller than a page between lines and says so', () => {
    const lines = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n');
    const { pages, report } = plan([table([['Log'], [lines], ['after']])]);
    expect(report.sheets[0]?.splitRows).toBe(1);
    const all = pages.flatMap(texts).filter((text) => text.startsWith('line '));
    expect(all).toHaveLength(60);
    expect(all[0]).toBe('line 1');
    expect(all.at(-1)).toBe('line 60');
    // The header comes back on the page where the row continues.
    expect(texts(pages[1] as LaidOutPage)[0]).toBe('Log');
  });

  it('prints header rows taller than half a page once', () => {
    const tall = Array.from({ length: 15 }, (_, index) => `h${index}`).join('\n');
    const { pages, report } = plan([
      table([
        [tall],
        ...people(40)
          .slice(1)
          .map((row) => [row[0] as string]),
      ]),
    ]);
    expect(report.sheets[0]?.headerRepeated).toBe(false);
    expect(texts(pages[1] as LaidOutPage)[0]).toMatch(/^Person/);
  });

  it('turns the page sideways in auto mode only for a wide table', () => {
    const wide = table([Array.from({ length: 8 }, (_, index) => `Column heading ${index}`)]);
    const landscape = plan([wide], { orientation: 'auto' });
    expect(landscape.report.orientation).toBe('landscape');
    expect(landscape.document.size).toEqual({ width: 400, height: 300 });
    const narrow = plan([table(people(3))], { orientation: 'auto' });
    expect(narrow.report.orientation).toBe('portrait');
    expect(narrow.document.size).toEqual({ width: 300, height: 400 });
    const forced = plan([table(people(3))], { orientation: 'landscape' });
    expect(forced.report.orientation).toBe('landscape');
  });

  it('splits a table too wide for the page into parts that follow each other', () => {
    const header = Array.from({ length: 12 }, (_, index) => `Heading${index}xx`);
    const rows = [
      header,
      ...Array.from({ length: 30 }, (_, row) => header.map((_, c) => `r${row}c${c}`)),
    ];
    const { pages, report } = plan([table(rows)], { fit: 'split', labelColumns: 1 });
    const sheet = report.sheets[0];
    expect(sheet?.mode).toBe('split');
    const parts = sheet?.parts.length ?? 0;
    expect(parts).toBeGreaterThan(1);
    expect(pages.length % parts).toBe(0);
    // The second page holds the same rows as the first, further right, with the label column.
    const first = texts(pages[0] as LaidOutPage);
    const second = texts(pages[1] as LaidOutPage);
    expect(second[0]).toBe('Heading0xx');
    expect(first).toContain('r0c1');
    expect(second).not.toContain('r0c1');
    expect(second).toContain('r0c0');
    expect(second.find((text) => text.startsWith('Columns'))).toMatch(/^Columns [B-L]–[B-L]$/);
    // Every cell is printed once, the label column once per part.
    const cells = pages.flatMap(texts).filter((text) => /^r\d+c\d+$/.test(text));
    expect(cells).toHaveLength(30 * 11 + 30 * parts);
  });

  it('shades alternate body rows when asked', () => {
    const fills = (zebra: boolean) =>
      plan([table(people(6))], { zebra }).pages[0]?.back.filter(
        (item: PlacedItem) => item.kind === 'rect' && item.fill === 'codeBackground',
      ).length;
    expect(fills(true)).toBe(3);
    expect(fills(false)).toBe(0);
  });

  it('draws grid lines, or only a rule under the header without them', () => {
    const lines = (grid: boolean) =>
      plan([table(people(4))], { grid }).pages[0]?.items.filter((item) => item.kind === 'line')
        .length;
    // Six horizontal lines (top, under each of five rows) and three vertical ones.
    expect(lines(true)).toBe(9);
    expect(lines(false)).toBe(1);
  });

  it('numbers the pages, or not', () => {
    const numbered = plan([table(people(60))]);
    const last = numbered.pages.length;
    expect(texts(numbered.pages[1] as LaidOutPage)).toContain(`Page 2 of ${last}`);
    const plain = plan([table(people(60))], { pageNumbers: false });
    expect(plain.pages.flatMap(texts).some((text) => text.startsWith('Page '))).toBe(false);
  });

  it('starts each sheet on a new page, named in the margin and in the bookmarks', () => {
    const { pages, document } = plan([table(people(2), 'Sales'), table(people(2), 'Costs')], {
      sheetNames: true,
    });
    expect(pages).toHaveLength(2);
    expect(texts(pages[0] as LaidOutPage)).toContain('Sales');
    expect(texts(pages[1] as LaidOutPage)).toContain('Costs');
    expect(document.outline?.map((entry) => [entry.title, entry.page])).toEqual([
      ['Sales', 0],
      ['Costs', 1],
    ]);
  });

  it('collects characters the fonts lack and counts the cells they were in', () => {
    const { report, document, pages } = plan([table([['Status'], ['done ☃'], ['☃'], ['ok']])]);
    expect(pages.length).toBe(1);
    expect(report.missing).toEqual(['☃']);
    expect(report.missingCells).toBe(2);
    expect(document.missing()).toEqual(['☃']);
  });

  it('refuses right-to-left text, naming the cell', () => {
    expect(() => plan([table([['Name'], ['שלום']], 'Clients')])).toThrow(
      'Cell A2 of Clients has Hebrew text, which this tool cannot lay out correctly.',
    );
    expect(() =>
      plan([
        table([
          ['Name', 'City'],
          ['Ali', 'القاهرة'],
        ]),
      ]),
    ).toThrow('Row 2, column B, has Arabic text');
  });

  it('keeps emoji, control characters and long unbroken strings inside their column', () => {
    const long = 'x'.repeat(500);
    const { pages } = plan(
      [
        table([
          ['A', 'B'],
          [long, 'tab\there\u0007bell'],
        ]),
      ],
      {
        pageNumbers: false,
      },
    );
    const page = pages[0] as LaidOutPage;
    const right = PAGE.width - PAGE.margins.right;
    for (const item of page.items) {
      if (item.kind === 'text') {
        expect(item.x + [...item.text].length * item.size * 0.5).toBeLessThanOrEqual(right + 1e-6);
        expect(item.text).not.toMatch(/[\u0000-\u001f]/);
      }
    }
    expect(texts(page).join('')).toContain('tab    herebell');
  });

  it('prints a cell beginning with = as the text it is', () => {
    const { pages } = plan([table([['Formula'], ['=SUM(A1:A3)'], ['=cmd|calc']])]);
    expect(texts(pages[0] as LaidOutPage)).toEqual(
      expect.arrayContaining(['=SUM(A1:A3)', '=cmd|calc']),
    );
  });

  it('refuses more pages than allowed, with the count', () => {
    expect(() => plan([table(people(500))], { maxPages: 5 })).toThrow(
      /^This would make \d+ pages; this tool makes PDFs of up to 5 pages\.$/,
    );
  });

  it('lays out a table of header rows only', () => {
    const { pages } = plan([table([['Only', 'Header']])]);
    expect(pages).toHaveLength(1);
    expect(texts(pages[0] as LaidOutPage).slice(0, 2)).toEqual(['Only', 'Header']);
  });

  it('handles 20,000 rows in bounded time', () => {
    const started = Date.now();
    const { report } = plan([table(people(20_000))], { pageNumbers: false });
    expect(report.sheets[0]?.rows).toBe(20_001);
    expect(report.pages).toBeGreaterThan(900);
    expect(Date.now() - started).toBeLessThan(20_000);
  });

  it('draws a cell that runs over many pages in time that grows with its length, not its square', () => {
    const measured = (words: number) => {
      let calls = 0;
      const counting: FontMetrics = {
        faceFor: metrics.faceFor,
        widthOf: (text, face, size) => {
          calls += 1;
          return metrics.widthOf(text, face, size);
        },
      };
      const { document, report } = planSheets(
        [table([['Notes'], ['word '.repeat(words)]])],
        options({ pageNumbers: false }),
        counting,
      );
      calls = 0;
      const pages = [...document.pages];
      expect(pages.length).toBe(report.pages);
      return { calls, pages: pages.length };
    };
    const short = measured(3_000);
    const long = measured(12_000);
    expect(long.pages).toBeGreaterThan(3 * short.pages);
    // Four times the text on four times the pages: about four times the work, not sixteen.
    expect(long.calls).toBeLessThan(6 * short.calls);
  });

  it('keeps every line inside its row and every row and column exactly once, whatever the fit', () => {
    const cells = [
      'W',
      'aa',
      'wide words here',
      'a b c d e f g h i j k l m n',
      'x\ny',
      'a\n',
      '\nb',
      'a\n\nb',
      'W'.repeat(60),
      '',
    ];
    for (const columns of [2, 12, 40]) {
      for (const fit of ['shrink', 'split'] as const) {
        for (const headerRows of [0, 1, 2]) {
          const rows = Array.from({ length: 120 }, (_, row) =>
            Array.from({ length: columns }, (_, column) =>
              column === 0 ? `R${row}` : (cells[(row * 7 + column * 3) % cells.length] as string),
            ),
          );
          const { pages, report } = plan([table(rows)], { fit, headerRows, pageNumbers: false });
          const sheet = report.sheets[0] as NonNullable<(typeof report.sheets)[number]>;
          for (const page of pages) {
            const rules = [
              ...new Set(
                page.items.flatMap((item) =>
                  item.kind === 'line' && item.y1 === item.y2 ? [item.y1] : [],
                ),
              ),
            ].sort((a, b) => a - b);
            for (const item of page.items) {
              if (item.kind !== 'text') continue;
              const top = item.y - item.size * 0.8 - (item.size * LINE - item.size) / 2;
              const bottom = top + item.size * LINE;
              if (bottom <= (rules[0] ?? 0)) continue; // the margin label
              const inside = rules.some(
                (rule, index) => rule <= top + 1e-6 && (rules[index + 1] ?? -1) >= bottom - 1e-6,
              );
              expect(inside, `${item.text} on ${columns} columns, ${fit}, ${headerRows}`).toBe(
                true,
              );
            }
          }
          const labels = pages.flatMap(texts).filter((text) => /^R\d+$/.test(text));
          const body = labels.filter((text) => Number(text.slice(1)) >= headerRows);
          const parts = sheet.parts.length;
          expect(body).toHaveLength((120 - headerRows) * parts);
          expect(new Set(body).size).toBe(120 - headerRows);
          // The parts cover the columns after the label columns once each, left to right.
          let next = sheet.mode === 'split' ? sheet.labelColumns : 0;
          for (const part of sheet.parts) {
            expect(part.first).toBe(String.fromCharCode(65 + next));
            next = (part.last.codePointAt(0) ?? 0) - 64;
          }
          expect(next).toBe(columns);
        }
      }
    }
  });
});
