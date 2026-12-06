import { describe, expect, it } from 'vitest';
import { parseTable } from '@/engines/csv-table';
import { placeRuns, type PageLayout, type PlacedRun, type Rule } from '@/engines/pdf-text';
import {
  addColumn,
  analysePage,
  baseNameOf,
  cellsOf,
  cellText,
  checkHasText,
  choosePages,
  detectTables,
  groupRows,
  isNumeric,
  joinRows,
  manualTable,
  MAX_COLUMNS,
  MAX_PAGES,
  MAX_RUNS,
  moveColumn,
  numberValue,
  protectFormula,
  readText,
  removeColumn,
  setEdge,
  sheetNames,
  splitRow,
  tableFileName,
  tableRows,
  toCsv,
  toXlsx,
  whitespaceColumns,
  type Grid,
} from './logic';
import { s } from './strings';

const SIZE = 10;
const CHAR = SIZE * 0.5;

/** A string drawn at x with its baseline at y (display space), 5 points per character. */
function run(text: string, x: number, y: number, extra: Partial<PlacedRun> = {}): PlacedRun {
  const size = extra.size ?? SIZE;
  return {
    text,
    x0: x,
    x1: x + text.length * size * 0.5,
    top: y - size * 0.8,
    bottom: y + size * 0.2,
    baseline: y,
    size,
    horizontal: true,
    rtl: false,
    ...extra,
  };
}

/** A string whose right end is at x, as numbers in a right-aligned column are drawn. */
function right(text: string, x: number, y: number): PlacedRun {
  return run(text, x - text.length * CHAR, y);
}

function page(runs: PlacedRun[], rules: Rule[] = [], extra: Partial<PageLayout> = {}): PageLayout {
  return {
    number: 1,
    width: 612,
    height: 792,
    rotation: 0,
    runs,
    rules,
    images: 0,
    truncated: false,
    ...extra,
  };
}

/** Every table's cells, as detection leaves them. */
function tablesOf(layout: PageLayout): string[][][] {
  const { tables, text } = detectTables(layout);
  return tables.map((table) => cellsOf(text.lines, table.grid).cells);
}

function h(at: number, from: number, to: number): Rule {
  return { axis: 'h', at, from, to, thickness: 0.5 };
}

function v(at: number, from: number, to: number): Rule {
  return { axis: 'v', at, from, to, thickness: 0.5 };
}

/** A price list: a left-aligned text column and two right-aligned number columns. */
function priceList(top = 100): PlacedRun[] {
  const rows: [string, string, string][] = [
    ['Item', 'Qty', 'Price'],
    ['Apples', '12', '1,234.50'],
    ['Pears', '7', '3.25'],
    ['Plums', '140', '0.99'],
  ];
  return rows.flatMap(([item, qty, price], index) => {
    const y = top + index * 14;
    return [run(item, 72, y), right(qty, 300, y), right(price, 400, y)];
  });
}

const PRICE_CELLS = [
  ['Item', 'Qty', 'Price'],
  ['Apples', '12', '1,234.50'],
  ['Pears', '7', '3.25'],
  ['Plums', '140', '0.99'],
];

/** Deterministic shuffle, so a failure can be reproduced. */
function shuffled<T>(items: readonly T[], seed = 7): T[] {
  const list = [...items];
  let state = seed;
  for (let i = list.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

describe('whitespace tables', () => {
  it('finds columns aligned by whitespace, right-aligned numbers included', () => {
    const { tables } = detectTables(page(priceList()));
    expect(tables).toHaveLength(1);
    expect(tables[0]?.ruled).toBe(false);
    expect(tablesOf(page(priceList()))).toEqual([PRICE_CELLS]);
  });

  it('recognises the header row', () => {
    expect(detectTables(page(priceList())).tables[0]?.header).toBe(true);
    // Without a numeric column below, the first row is just another row.
    const words = [
      run('Name', 72, 100),
      run('City', 200, 100),
      run('Ada', 72, 114),
      run('London', 200, 114),
      run('Grace', 72, 128),
      run('Arlington', 200, 128),
    ];
    expect(detectTables(page(words)).tables[0]?.header).toBe(false);
  });

  it('keeps a cell that wraps onto a second line in its row', () => {
    const runs = [
      run('Part', 72, 100),
      run('Description', 150, 100),
      right('Cost', 400, 100),
      run('Bolt', 72, 114),
      run('Hex bolt, zinc', 150, 114),
      right('0.40', 400, 114),
      run('plated', 150, 126),
      run('Nut', 72, 140),
      run('Hex nut', 150, 140),
      right('0.10', 400, 140),
    ];
    const [cells] = tablesOf(page(runs));
    expect(cells).toEqual([
      ['Part', 'Description', 'Cost'],
      ['Bolt', 'Hex bolt, zinc\nplated', '0.40'],
      ['Nut', 'Hex nut', '0.10'],
    ]);
    expect(tableRows(cells!, { wrap: 'space', formulas: 'keep' })[1]).toEqual([
      'Bolt',
      'Hex bolt, zinc plated',
      '0.40',
    ]);
  });

  it('joins a header that wraps', () => {
    const runs = [
      run('Region', 72, 100),
      right('Units', 300, 100),
      right('Unit', 400, 100),
      right('price', 400, 112),
      run('North', 72, 128),
      right('10', 300, 128),
      right('2.50', 400, 128),
      run('South', 72, 142),
      right('12', 300, 142),
      right('2.75', 400, 142),
    ];
    const [cells] = tablesOf(page(runs));
    expect(cells?.[0]).toEqual(['Region', 'Units', 'Unit\nprice']);
    expect(cells).toHaveLength(3);
  });

  it('keeps empty cells empty, and a row with an empty first cell as a row', () => {
    const runs = [
      run('Name', 72, 100),
      right('Q1', 300, 100),
      right('Q2', 400, 100),
      run('Alpha', 72, 114),
      right('5', 400, 114),
      right('3', 300, 128),
      right('4', 400, 128),
      run('Gamma', 72, 142),
      right('8', 300, 142),
      right('9', 400, 142),
    ];
    expect(tablesOf(page(runs))).toEqual([
      [
        ['Name', 'Q1', 'Q2'],
        ['Alpha', '', '5'],
        ['', '3', '4'],
        ['Gamma', '8', '9'],
      ],
    ]);
  });

  it('splits a string that aligns its columns with runs of spaces', () => {
    const runs = [
      run('Name      Age      City', 72, 100),
      run('Ada       36       London', 72, 114),
      run('Grace     85       Arlington', 72, 128),
    ];
    expect(tablesOf(page(runs))).toEqual([
      [
        ['Name', 'Age', 'City'],
        ['Ada', '36', 'London'],
        ['Grace', '85', 'Arlington'],
      ],
    ]);
  });

  it('leaves a title above and a note below out of the table', () => {
    const runs = [
      run('Price list', 72, 86),
      ...priceList(),
      run('Prices include tax.', 72, 100 + 4 * 14),
    ];
    expect(tablesOf(page(runs))).toEqual([PRICE_CELLS]);
  });

  it('uses a rule drawn under the headings as a row break and a header sign', () => {
    const runs = [
      run('Code', 72, 100),
      run('Meaning', 200, 100),
      run('A', 72, 116),
      run('Accepted', 200, 116),
      run('R', 72, 130),
      run('Rejected', 200, 130),
    ];
    const { tables } = detectTables(page(runs, [h(105, 70, 300), h(89, 70, 300), h(135, 70, 300)]));
    expect(tables).toHaveLength(1);
    expect(tables[0]?.header).toBe(true);
  });
});

describe('ruled tables', () => {
  // Three columns (72-150-250-400) by three rows (90-110-140-160).
  const rules = [
    h(90, 72, 400),
    h(110, 72, 400),
    h(140, 72, 400),
    h(160, 72, 400),
    v(72, 90, 160),
    v(150, 90, 160),
    v(250, 90, 160),
    v(400, 90, 160),
  ];

  it('reads a grid of ruled cells, a cell wrapping onto two lines included', () => {
    const runs = [
      run('Code', 76, 104),
      run('Name', 154, 104),
      run('Total', 254, 104),
      run('A1', 76, 122),
      run('Long first', 154, 122),
      run('name', 154, 134),
      run('10', 254, 122),
      run('B2', 76, 154),
      run('Short', 154, 154),
      run('20', 254, 154),
    ];
    const { tables } = detectTables(page(runs, rules));
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({ ruled: true, header: true });
    expect(tables[0]?.grid).toMatchObject({ left: 72, right: 400, top: 90, bottom: 160 });
    expect(tablesOf(page(runs, rules))).toEqual([
      [
        ['Code', 'Name', 'Total'],
        ['A1', 'Long first\nname', '10'],
        ['B2', 'Short', '20'],
      ],
    ]);
  });

  it('keeps a ruled table with an empty row and empty cells', () => {
    const runs = [
      run('Code', 76, 104),
      run('Name', 154, 104),
      run('Total', 254, 104),
      run('7', 254, 154),
    ];
    expect(tablesOf(page(runs, rules))).toEqual([
      [
        ['Code', 'Name', 'Total'],
        ['', '', ''],
        ['', '', '7'],
      ],
    ]);
  });

  it('merges rules drawn in pieces and treats a double rule as one line', () => {
    const pieces = [
      h(90, 72, 200),
      h(90, 200, 400),
      h(110, 72, 400),
      h(111.5, 72, 400),
      h(140, 72, 400),
      v(72, 90, 140),
      v(150, 90, 140),
      v(400, 90, 140),
    ];
    const runs = [run('a', 76, 104), run('b', 154, 104), run('c', 76, 130), run('d', 154, 130)];
    expect(tablesOf(page(runs, pieces))).toEqual([
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    ]);
  });

  it('splits a box with no inner verticals into columns by whitespace', () => {
    const box = [h(90, 60, 420), h(160, 60, 420), v(60, 90, 160), v(420, 90, 160)];
    const runs = priceList(104);
    const { tables } = detectTables(page(runs, box));
    expect(tables).toHaveLength(1);
    expect(tables[0]?.ruled).toBe(true);
    expect(tablesOf(page(runs, box))).toEqual([PRICE_CELLS]);
  });

  it('does not take a boxed paragraph for a table', () => {
    const box = [h(90, 60, 420), h(130, 60, 420), v(60, 90, 130), v(420, 90, 130)];
    const runs = [
      run('Note: all figures are provisional.', 72, 104),
      run('See the appendix.', 72, 118),
    ];
    expect(detectTables(page(runs, box)).tables).toEqual([]);
  });
});

describe('pages', () => {
  it('finds two tables on one page', () => {
    const second = [
      run('Table 2', 72, 220),
      run('Country', 72, 240),
      run('Capital', 250, 240),
      run('France', 72, 254),
      run('Paris', 250, 254),
      run('Japan', 72, 268),
      run('Tokyo', 250, 268),
    ];
    expect(tablesOf(page([...priceList(), ...second]))).toEqual([
      PRICE_CELLS,
      [
        ['Country', 'Capital'],
        ['France', 'Paris'],
        ['Japan', 'Tokyo'],
      ],
    ]);
  });

  it('finds a ruled and a whitespace table on the same page', () => {
    const rules = [
      h(300, 72, 300),
      h(320, 72, 300),
      h(340, 72, 300),
      v(72, 300, 340),
      v(150, 300, 340),
      v(300, 300, 340),
    ];
    const runs = [
      ...priceList(),
      run('x', 76, 314),
      run('y', 154, 314),
      run('z', 76, 334),
      run('w', 154, 334),
    ];
    const found = tablesOf(page(runs, rules));
    expect(found).toHaveLength(2);
    expect(found[0]).toEqual(PRICE_CELLS);
    expect(found[1]).toEqual([
      ['x', 'y'],
      ['z', 'w'],
    ]);
  });

  it('finds nothing on a page of prose, and says so', () => {
    const prose = [
      run('Annual report', 72, 80, { size: 18 }),
      run('The year brought steady growth across every region we serve.', 72, 110),
      run('Costs fell while revenue rose, and the board thanks our staff.', 72, 124),
      run('We expect the coming year to continue in the same direction.', 72, 138),
    ];
    const result = analysePage(page(prose));
    expect(result.detected).toEqual([]);
    expect(result.status).toBe('none');
  });

  it('does not take two columns of running text for a table', () => {
    const left = [
      'The committee met on Tuesday to review',
      'the budget proposals submitted by each',
      'department and agreed to defer a vote',
    ];
    const rightText = [
      'until the auditors have published their',
      'findings on the previous financial year',
      'and the board has had a chance to read',
    ];
    const runs = left.flatMap((text, i) => [
      run(text, 40, 100 + i * 12),
      run(rightText[i]!, 320, 100 + i * 12),
    ]);
    expect(detectTables(page(runs)).tables).toEqual([]);
  });

  it('reads a rotated page as it is shown', () => {
    // /Rotate 90 shows user y as display x and user x as display y; text is drawn going up.
    const turned = [0, 1, 1, 0, 0, 0] as const;
    const items = priceList().map((r) => ({
      str: r.text,
      transform: [0, SIZE, -SIZE, 0, r.baseline, r.x0],
      width: r.x1 - r.x0,
    }));
    const runs = placeRuns(items, turned);
    expect(runs.every((r) => r.horizontal)).toBe(true);
    expect(tablesOf(page(runs, [], { width: 792, height: 612, rotation: 90 }))).toEqual([
      PRICE_CELLS,
    ]);
  });

  it('gives the same tables whatever order the file draws its text in', () => {
    const runs = [
      ...priceList(),
      run('Table 2', 72, 220),
      run('a', 72, 240),
      run('b', 250, 240),
      run('c', 72, 254),
      run('d', 250, 254),
    ];
    const expected = tablesOf(page(runs));
    expect(expected).toHaveLength(2);
    for (const seed of [1, 2, 3, 99])
      expect(tablesOf(page(shuffled(runs, seed)))).toEqual(expected);
    expect(tablesOf(page([...runs].reverse()))).toEqual(expected);
  });

  it('leaves out text set at an angle, and counts it', () => {
    const runs = [...priceList(), run('DRAFT', 300, 300, { horizontal: false })];
    const result = analysePage(page(runs));
    expect(result.turned).toBe(1);
    expect(tablesOf(page(runs))).toEqual([PRICE_CELLS]);
  });

  it('calls a page with images and no text a probable scan', () => {
    expect(analysePage(page([], [], { images: 1 })).status).toBe('scanned');
    expect(analysePage(page([])).status).toBe('blank');
    expect(analysePage(page(priceList())).status).toBe('tables');
  });
});

describe('hostile and large input', () => {
  it('drops strings with unusable positions and gives a zero-width string a width', () => {
    const runs = [
      ...priceList(),
      run('nan', Number.NaN, 300),
      run('inf', 72, Number.POSITIVE_INFINITY),
      run('big', 72, 300, { size: Number.POSITIVE_INFINITY }),
      run('zero', 72, 300, { size: 0 }),
      run('neg', 72, 300, { size: -4 }),
      run('   ', 72, 300),
      run('', 72, 300),
    ];
    expect(readText(runs).dropped).toBe(5);
    expect(tablesOf(page(runs))).toEqual([PRICE_CELLS]);
    const narrow = readText([run('Width', 72, 100, { x1: 72 })]);
    expect(narrow.lines[0]?.fragments[0]?.x1).toBe(72 + 5 * CHAR);
  });

  it('drops fake bold drawn twice', () => {
    const runs = [...priceList(), run('Apples', 72.3, 114)];
    expect(tablesOf(page(runs))).toEqual([PRICE_CELLS]);
  });

  it('reads ten thousand strings in bounded time', () => {
    const runs: PlacedRun[] = [];
    for (let row = 0; row < 2000; row += 1) {
      const y = 40 + row * 12;
      runs.push(run(`Item ${row}`, 40, y), right(String(row), 200, y), right(`${row}.50`, 300, y));
      runs.push(run('x', 340, y), right(String(row * 3), 500, y));
    }
    const started = performance.now();
    const [cells] = tablesOf(page(shuffled(runs), [], { height: 40 + 2000 * 12 }));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(cells).toHaveLength(2000);
    expect(cells?.[1999]).toEqual(['Item 1999', '1999', '1999.50', 'x', '5997']);
  });

  it('reads at most MAX_RUNS strings of a page', () => {
    const runs = Array.from({ length: MAX_RUNS + 25 }, (_, i) =>
      run(`w${i}`, 72 + (i % 5) * 80, 20 + Math.floor(i / 5) * 12),
    );
    const started = performance.now();
    const result = analysePage(page(runs, [], { height: 200_000 }));
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.dropped).toBe(25);
  });

  it('copes with thousands of rules quickly, and gives up on ruled grids past the limit', () => {
    const rules: Rule[] = [];
    for (let i = 0; i < 1500; i += 1) rules.push(h(10 + i * 0.5, 0, 600), v(i * 0.4, 0, 760));
    let started = performance.now();
    detectTables(page(priceList(), rules));
    expect(performance.now() - started).toBeLessThan(3000);
    const many: Rule[] = [];
    for (let i = 0; i < 3500; i += 1) many.push(h(i * 4, 0, 600), v(i * 4, 0, 760));
    started = performance.now();
    const { tables } = detectTables(page(priceList(), many));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(tables.every((table) => !table.ruled)).toBe(true);
  });

  it('ignores rules with impossible positions', () => {
    const rules = [h(Number.NaN, 0, 100), v(50, Number.NEGATIVE_INFINITY, 10)];
    expect(tablesOf(page(priceList(), rules))).toEqual([PRICE_CELLS]);
  });
});

describe('whitespaceColumns and groupRows', () => {
  const frag = (x0: number, x1: number) => ({ text: 'x', x0, x1, parts: [] });

  it('puts a boundary in the widest uncovered stretch of each gap', () => {
    expect(whitespaceColumns([frag(0, 10), frag(0, 20), frag(40, 50)], 0, 2)).toEqual([30]);
    // One fragment reaching into the gap is tolerated, and the boundary avoids it.
    expect(
      whitespaceColumns([frag(0, 10), frag(0, 35), frag(40, 50), frag(41, 50), frag(0, 9)], 1, 2),
    ).toEqual([37.5]);
    expect(whitespaceColumns([], 0, 2)).toEqual([]);
    expect(whitespaceColumns([frag(0, 10), frag(11, 20)], 0, 2)).toEqual([]);
  });

  it('starts a new row at every line that is not wrapped text', () => {
    const { lines } = readText(priceList());
    expect(groupRows(lines, [200, 350])).toHaveLength(3);
    // A rule between two lines always separates them.
    const wrapped = readText([run('A', 72, 100), run('first', 150, 100), run('second', 150, 112)]);
    expect(groupRows(wrapped.lines, [120])).toEqual([]);
    expect(groupRows(wrapped.lines, [120], [104])).toHaveLength(1);
  });

  it('reads numbers as numbers', () => {
    for (const text of ['12', '-3.5', '1,234.50', '(42)', '$5', '12%', '1 000', '−7']) {
      expect(isNumeric(text)).toBe(true);
    }
    for (const text of ['Apples', 'A1', '', 'twelve', '12 apples']) {
      expect(isNumeric(text)).toBe(false);
    }
  });
});

describe('cells and correction', () => {
  const grid = (): Grid => detectTables(page(priceList())).tables[0]!.grid;
  const PAGE = { width: 612, height: 792 };

  it('moves, adds and removes column guides, keeping them in order and inside the table', () => {
    const start = grid();
    expect(start.columns).toHaveLength(2);
    expect(moveColumn(start, 1, 10_000).columns[1]).toBe(start.right - 2);
    const crossed = moveColumn(start, 0, start.columns[1]! + 5);
    expect(crossed.columns).toEqual([...crossed.columns].sort((p, q) => p - q));
    expect(moveColumn(start, 5, 100)).toBe(start);
    expect(moveColumn(start, 0, Number.NaN)).toBe(start);
    const added = addColumn(start);
    expect(added.columns).toHaveLength(3);
    expect(removeColumn(added, 0).columns).toHaveLength(2);
  });

  it('splits words of one string when a guide is placed between them', () => {
    const text = readText([run('Alice 12', 72, 100), run('Bob 7', 72, 114)]);
    const handmade: Grid = {
      left: 70,
      right: 120,
      top: 80,
      bottom: 120,
      columns: [90],
      rows: [107],
    };
    expect(cellsOf(text.lines, handmade).cells).toEqual([
      ['Alice', '12'],
      ['Bob', '7'],
    ]);
  });

  it('moves edges within the page and drops guides left outside', () => {
    const start = grid();
    expect(setEdge(start, 'right', start.columns[1]! - 1, PAGE).columns).toHaveLength(1);
    expect(setEdge(start, 'left', -50, PAGE).left).toBe(0);
    expect(setEdge(start, 'bottom', 5000, PAGE).bottom).toBe(792);
    expect(setEdge(start, 'top', start.bottom + 10, PAGE).top).toBe(start.bottom - 2);
    expect(setEdge(start, 'bottom', start.rows[0]! - 1, PAGE).rows).toEqual([]);
    expect(setEdge(start, 'top', Number.NaN, PAGE)).toBe(start);
  });

  it('joins rows and splits them into their lines again', () => {
    const { lines } = readText(priceList());
    const joined = joinRows(grid(), 1);
    const result = cellsOf(lines, joined);
    expect(result.cells[1]).toEqual(['Apples\nPears', '12\n7', '1,234.50\n3.25']);
    expect(result.rowLines[1]).toHaveLength(2);
    expect(cellsOf(lines, splitRow(joined, result.rowLines[1]!)).cells).toEqual(PRICE_CELLS);
    expect(joinRows(joined, 99)).toBe(joined);
    expect(splitRow(joined, [120])).toBe(joined);
  });

  it('sets up a table by hand where none was found', () => {
    const result = analysePage(page([run('One', 72, 100), run('Two', 72, 114)]));
    expect(result.status).toBe('none');
    const table = manualTable(result, [])!;
    expect(table.grid.columns).toEqual([]);
    expect(table.grid.rows).toHaveLength(1);
    expect(cellsOf(result.lines, table.grid).cells).toEqual([['One'], ['Two']]);
    expect(manualTable({ lines: [], width: 612, height: 792 }, [])).toBeNull();
  });

  it('sets up a hand-made table beside the found ones, with columns from whitespace', () => {
    const runs = [
      ...priceList(),
      run('Extra', 72, 300),
      run('row', 250, 300),
      run('More', 72, 340),
      run('rows', 250, 340),
    ];
    const result = analysePage(page(runs));
    const table = manualTable(result, result.detected.slice(0, 1))!;
    expect(cellsOf(result.lines, table.grid).cells).toEqual([
      ['Extra', 'row'],
      ['More', 'rows'],
    ]);
  });
});

describe('export', () => {
  it('joins wrapped lines with a space, closing up a hyphen at a line end', () => {
    expect(cellText('Hex bolt\nplated', 'space')).toBe('Hex bolt plated');
    expect(cellText('cross-\nborder', 'space')).toBe('cross-border');
    expect(cellText('5 -\n3', 'space')).toBe('5 - 3');
    expect(cellText('a\nb', 'newline')).toBe('a\nb');
    expect(cellText('', 'space')).toBe('');
  });

  it('protects cells a spreadsheet would run as formulas, not numbers', () => {
    expect(protectFormula('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(protectFormula('+44 20 7946')).toBe("'+44 20 7946");
    expect(protectFormula('-x')).toBe("'-x");
    expect(protectFormula('@home')).toBe("'@home");
    expect(protectFormula('-5')).toBe('-5');
    expect(protectFormula('+3,20')).toBe('+3,20');
    expect(protectFormula('Total')).toBe('Total');
  });

  it('writes CSV that reads back to the same cells, whatever they hold', () => {
    const cells = [
      ['Name', 'Note', 'Formula'],
      ['Smith, Jane', 'She said "hi"', '=1+1'],
      ['Ünïcode 日本 🙂', 'two\nlines', '@cmd'],
      ['', '', '-5'],
    ];
    const csv = toCsv(tableRows(cells, { wrap: 'newline', formulas: 'protect' }));
    expect(csv.startsWith('Name,Note,Formula\r\n')).toBe(true);
    expect(csv).toContain('"Smith, Jane","She said ""hi""",\'=1+1\r\n');
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
    expect(parseTable(csv, 'comma').rows.map((row) => row.cells)).toEqual([
      ['Name', 'Note', 'Formula'],
      ['Smith, Jane', 'She said "hi"', "'=1+1"],
      ['Ünïcode 日本 🙂', 'two\nlines', "'@cmd"],
      ['', '', '-5'],
    ]);
    const kept = parseTable(toCsv(tableRows(cells, { wrap: 'space', formulas: 'keep' })), 'comma');
    expect(kept.rows[1]?.cells[2]).toBe('=1+1');
    expect(kept.rows[2]?.cells[1]).toBe('two lines');
    expect(toCsv([])).toBe('');
  });

  it('writes an Excel workbook with one sheet per table that reads back', async () => {
    const data = await toXlsx([
      {
        name: s.sheetName(1, 1),
        rows: [
          ['Item', 'Qty'],
          ['Apples', '1,234.50'],
          ['Code', '007'],
        ],
      },
      {
        name: s.sheetName(2, 1),
        rows: [
          ['=1+1', '-5'],
          ['two\nlines', '12%'],
        ],
      },
    ]);
    const XLSX = await import('xlsx');
    const book = XLSX.read(data, { type: 'array' });
    expect(book.SheetNames).toEqual(['Page 1 table 1', 'Page 2 table 1']);
    const first = book.Sheets['Page 1 table 1']!;
    expect(first.A1).toMatchObject({ t: 's', v: 'Item' });
    expect(first.B2).toMatchObject({ t: 'n', v: 1234.5 });
    expect(first.B3).toMatchObject({ t: 's', v: '007' });
    const second = book.Sheets['Page 2 table 1']!;
    expect(second.A1).toMatchObject({ t: 's', v: '=1+1' });
    expect(second.A1?.f).toBeUndefined();
    expect(second.B1).toMatchObject({ t: 'n', v: -5 });
    expect(second.A2).toMatchObject({ t: 's', v: 'two\nlines' });
    expect(second.B2).toMatchObject({ t: 's', v: '12%' });
  });

  it('reads only unambiguous numbers as numbers', () => {
    expect(numberValue('1234')).toBe(1234);
    expect(numberValue('-5.5')).toBe(-5.5);
    expect(numberValue('1,234,567.25')).toBe(1234567.25);
    expect(numberValue('0.5')).toBe(0.5);
    for (const text of ['007', '1.234,5', '12,34', '$5', '12%', '', '1e5', '99999999999999999']) {
      expect(numberValue(text)).toBeNull();
    }
  });

  it('makes sheet names a spreadsheet accepts', () => {
    expect(sheetNames(['A/B', 'a/b', 'x'.repeat(40), 'x'.repeat(40), ''])).toEqual([
      'A B',
      'a b (2)',
      'x'.repeat(31),
      `${'x'.repeat(27)} (2)`,
      'Sheet',
    ]);
  });

  it('names files after the PDF', () => {
    expect(baseNameOf('Q3 report.PDF')).toBe('Q3 report');
    expect(baseNameOf('.pdf')).toBe('tables');
    expect(tableFileName('report', 2, 1, 'csv')).toBe('report-page-2-table-1.csv');
  });
});

describe('page choice and empty documents', () => {
  it('reads every page by default, or the pages named', () => {
    expect(choosePages('', 3)).toEqual([1, 2, 3]);
    expect(choosePages('  ', 2)).toEqual([1, 2]);
    expect(choosePages('3, 1-2', 5)).toEqual([1, 2, 3]);
    expect(() => choosePages('9', 5)).toThrow();
  });

  it('refuses more pages than it reads at once', () => {
    expect(() => choosePages('', MAX_PAGES + 1)).toThrow(s.tooManyPages(MAX_PAGES + 1, MAX_PAGES));
    expect(choosePages(`1-${MAX_PAGES}`, MAX_PAGES + 50)).toHaveLength(MAX_PAGES);
  });

  it('says when there is no text at all, and why if it can', () => {
    const scan = analysePage(page([], [], { images: 2 }));
    const blank = analysePage(page([]));
    expect(() => checkHasText([scan, blank])).toThrow(s.scanned);
    expect(() => checkHasText([blank])).toThrow(s.noText);
    expect(() => checkHasText([blank, analysePage(page(priceList()))])).not.toThrow();
  });
});

describe('review: detection against hand-built pages', () => {
  // Helvetica-like widths: 0.55 of the size per character, unlike the fixtures above.
  const W = 0.55;
  function at(text: string, x: number, y: number, size = 9): PlacedRun {
    return {
      text,
      x0: x,
      x1: x + text.length * size * W,
      top: y - size * 0.8,
      bottom: y + size * 0.2,
      baseline: y,
      size,
      horizontal: true,
      rtl: false,
    };
  }
  /** Right end at x. */
  function ra(text: string, x: number, y: number, size = 9): PlacedRun {
    return at(text, x - text.length * size * W, y, size);
  }
  function layout(runs: PlacedRun[], rules: Rule[] = []): PageLayout {
    return {
      number: 1,
      width: 595,
      height: 842,
      rotation: 0,
      runs,
      rules,
      images: 0,
      truncated: false,
    };
  }
  function found(runs: PlacedRun[], rules: Rule[] = []): string[][][] {
    const { tables, text } = detectTables(layout(runs, rules));
    return tables.map((table) => cellsOf(text.lines, table.grid).cells);
  }
  function hr(y: number, x0: number, x1: number, thickness = 0.5): Rule {
    return { axis: 'h', at: y, from: x0, to: x1, thickness };
  }
  function vr(x: number, y0: number, y1: number, thickness = 0.5): Rule {
    return { axis: 'v', at: x, from: y0, to: y1, thickness };
  }
  /** A ruled grid: every x in xs and y in ys drawn edge to edge. */
  function grid(xs: number[], ys: number[]): Rule[] {
    const [x0, x1] = [xs[0]!, xs[xs.length - 1]!];
    const [y0, y1] = [ys[0]!, ys[ys.length - 1]!];
    return [...ys.map((y) => hr(y, x0, x1)), ...xs.map((x) => vr(x, y0, y1))];
  }

  it('reads a fully ruled grid, an entirely empty column kept', () => {
    const xs = [50, 160, 230, 300, 420];
    const ys = [200, 218, 236, 254];
    const data = [
      ['Code', 'Qty', '', 'Note'],
      ['A-1', '4', '', 'ok'],
      ['B-2', '', '', 'late'],
    ];
    const runs = data.flatMap((row, r) =>
      row.flatMap((cell, c) => (cell ? [at(cell, xs[c]! + 4, ys[r]! + 13)] : [])),
    );
    const tables = found(runs, grid(xs, ys));
    expect(tables).toEqual([data]);
  });

  it('reads a table aligned only by whitespace, figures right- and decimal-aligned', () => {
    const rows = [
      ['Account', 'Count', 'Balance', 'Rate'],
      ['Savings', '12', '1,204.50', '1.5'],
      ['Current', '3', '87.25', '12.75'],
      ['Deposit', '1,250', '-12.50', '0.125'],
      ['Pension', '7', '100,000.00', '3.0'],
    ];
    const runs: PlacedRun[] = [];
    rows.forEach((row, r) => {
      const y = 300 + r * 13;
      runs.push(at(row[0]!, 60, y));
      runs.push(ra(row[1]!, 220, y));
      runs.push(ra(row[2]!, 330, y));
      // Decimal-aligned: the point at x = 400.
      const [whole = '', frac] = row[3]!.split('.');
      const text = row[3]!;
      runs.push(
        r === 0
          ? at(text, 385, y)
          : at(text, 400 - (whole.length + (frac === undefined ? 0 : 0)) * 9 * W, y),
      );
    });
    expect(found(runs)).toEqual([rows]);
  });

  describe('lines under the last row', () => {
    /** Parts list, 9 pt, rows 13 points apart (4 points of space between lines). */
    const PARTS = [
      ['Code', 'Part', 'Price'],
      ['A-1', 'Washer, stainless steel', '0.05'],
      ['A-2', 'Bolt, long', '0.25'],
      ['B-2', 'Nut, hex', '0.40'],
    ];
    function parts(): PlacedRun[] {
      return PARTS.flatMap(([code, part, price], r) => [
        at(code!, 60, 300 + r * 13),
        at(part!, 140, 300 + r * 13),
        ra(price!, 420, 300 + r * 13),
      ]);
    }
    /** A line whose top is `gap` points under the last row's descent. */
    const under = (text: string, x: number, gap: number) =>
      at(text, x, 300 + 3 * 13 + 1.8 + gap + 7.2);

    for (const gap of [3, 5, 8]) {
      it(`leaves out a note aligned with a text cell, ${gap} points below`, () => {
        expect(found([...parts(), under('Prices in euros', 140, gap)])).toEqual([PARTS]);
      });
    }

    it('leaves out a total aligned with a text cell', () => {
      expect(found([...parts(), under('Total: 0.65', 140, 3)])).toEqual([PARTS]);
    });

    it('never wraps a word into a cell that holds a number', () => {
      expect(found([...parts(), under('Net', 420 - 4 * 9 * 0.55, 3)])).toEqual([PARTS]);
    });

    it('keeps a last row that wraps in two columns at once', () => {
      const runs = [
        at('Item', 60, 300),
        at('Use', 140, 300),
        at('Care', 260, 300),
        ra('Price', 420, 300),
        at('Hose', 60, 313),
        at('Watering beds', 140, 313),
        at('Drain it', 260, 313),
        ra('22.00', 420, 313),
        at('Rake', 60, 326),
        at('Clearing leaves and', 140, 326),
        at('Oil the tines', 260, 326),
        ra('9.50', 420, 326),
        at('grass cuttings', 140, 337),
        at('after use', 260, 337),
      ];
      expect(found(runs)).toEqual([
        [
          ['Item', 'Use', 'Care', 'Price'],
          ['Hose', 'Watering beds', 'Drain it', '22.00'],
          ['Rake', 'Clearing leaves and\ngrass cuttings', 'Oil the tines\nafter use', '9.50'],
        ],
      ]);
    });

    it('keeps a wrap in a centred column inside the table', () => {
      const centre = (text: string, y: number) => at(text, 260 - (text.length * 9 * 0.55) / 2, y);
      const runs = [
        at('Task', 60, 300),
        centre('Status', 300),
        ra('Hours', 420, 300),
        at('Survey', 60, 313),
        centre('Waiting for the', 313),
        ra('4', 420, 313),
        centre('client', 324),
        at('Report', 60, 337),
        centre('Done', 337),
        ra('6', 420, 337),
        at('Review', 60, 350),
        centre('Booked', 350),
        ra('2', 420, 350),
      ];
      expect(found(runs)).toEqual([
        [
          ['Task', 'Status', 'Hours'],
          ['Survey', 'Waiting for the\nclient', '4'],
          ['Report', 'Done', '6'],
          ['Review', 'Booked', '2'],
        ],
      ]);
    });

    it('keeps the last row wrapping in a 7 point table', () => {
      const runs = [
        at('Item', 60, 300, 7),
        at('Description', 140, 300, 7),
        ra('Price', 420, 300, 7),
        at('Hose', 60, 310, 7),
        at('Reinforced garden hose', 140, 310, 7),
        ra('22.00', 420, 310, 7),
        at('Can', 60, 320, 7),
        at('Watering can, galvanised', 140, 320, 7),
        ra('7.25', 420, 320, 7),
        at('steel, ten litres', 140, 328.5, 7),
      ];
      expect(found(runs)).toEqual([
        [
          ['Item', 'Description', 'Price'],
          ['Hose', 'Reinforced garden hose', '22.00'],
          ['Can', 'Watering can, galvanised\nsteel, ten litres', '7.25'],
        ],
      ]);
    });
  });

  it('leaves a caption centred under the table out of its last row', () => {
    const parts = [
      ['Code', 'Part', 'Price'],
      ['A-1', 'Bolt', '0.25'],
      ['B-2', 'Nut', '0.40'],
    ];
    const runs = [
      ...parts.flatMap(([code, part, price], r) => [
        at(code!, 60, 300 + r * 13),
        at(part!, 140, 300 + r * 13),
        ra(price!, 420, 300 + r * 13),
      ]),
      // Five points under the last row, crossing the boundary between two columns.
      at('Table 2. Parts sold in boxes', 160, 300 + 2 * 13 + 12.2),
    ];
    expect(found(runs)).toEqual([parts]);
  });

  it('leaves a paragraph indented to the second column out of the last row', () => {
    const rows = [
      ['Day', 'Event', 'Seats'],
      ['Mon', 'Opening', '120'],
      ['Tue', 'Workshop', '40'],
    ];
    const runs = [
      ...rows.flatMap(([day, event, seats], r) => [
        at(day!, 60, 300 + r * 13),
        at(event!, 140, 300 + r * 13),
        ra(seats!, 420, 300 + r * 13),
      ]),
      at('Seats are limited, so book early.', 140, 300 + 2 * 13 + 12),
    ];
    expect(found(runs)).toEqual([rows]);
  });

  it('keeps cells wrapping onto two and three lines in their row', () => {
    const runs = [
      at('Item', 60, 300),
      at('Description', 140, 300),
      ra('Price', 420, 300),
      at('Hose', 60, 313),
      at('Reinforced garden hose', 140, 313),
      ra('22.00', 420, 313),
      at('with brass fittings', 140, 324),
      at('Tray', 60, 337),
      at('Seed tray', 140, 337),
      ra('1.10', 420, 337),
      at('Can', 60, 350),
      at('Watering can, galvanised', 140, 350),
      ra('7.25', 420, 350),
      at('steel, ten litres, with', 140, 361),
      at('a removable rose', 140, 372),
    ];
    expect(found(runs)).toEqual([
      [
        ['Item', 'Description', 'Price'],
        ['Hose', 'Reinforced garden hose\nwith brass fittings', '22.00'],
        ['Tray', 'Seed tray', '1.10'],
        ['Can', 'Watering can, galvanised\nsteel, ten litres, with\na removable rose', '7.25'],
      ],
    ]);
  });

  it('keeps empty cells empty in a whitespace table', () => {
    const runs = [
      at('Name', 60, 300),
      at('Phone', 200, 300),
      at('Email', 320, 300),
      at('Ann', 60, 313),
      at('555 0101', 200, 313),
      at('Bob', 60, 326),
      at('bob@example.org', 320, 326),
      at('Cy', 60, 339),
      at('555 0199', 200, 339),
      at('cy@example.org', 320, 339),
    ];
    expect(found(runs)).toEqual([
      [
        ['Name', 'Phone', 'Email'],
        ['Ann', '555 0101', ''],
        ['Bob', '', 'bob@example.org'],
        ['Cy', '555 0199', 'cy@example.org'],
      ],
    ]);
  });

  it('keeps the columns under a heading that spans two of them', () => {
    const runs = [
      at('Sales by half', 230, 287),
      at('Region', 60, 300),
      ra('H1', 260, 300),
      ra('H2', 340, 300),
      ...[
        ['North', '120', '135'],
        ['South', '98', '101'],
        ['East', '77', '80'],
        ['West', '143', '150'],
        ['Central', '60', '62'],
      ].flatMap(([a, b, c], r) => [
        at(a!, 60, 313 + r * 13),
        ra(b!, 260, 313 + r * 13),
        ra(c!, 340, 313 + r * 13),
      ]),
    ];
    const [table] = found(runs);
    expect(table?.[0]?.length).toBe(3);
    expect(table?.slice(-5)).toEqual([
      ['North', '120', '135'],
      ['South', '98', '101'],
      ['East', '77', '80'],
      ['West', '143', '150'],
      ['Central', '60', '62'],
    ]);
  });

  it('finds two ruled tables side by side as two tables', () => {
    const left = [
      ['a', 'b'],
      ['c', 'd'],
    ];
    const right = [
      ['e', 'f'],
      ['g', 'h'],
    ];
    const runs = [
      ...left.flatMap((row, r) => row.map((cell, c) => at(cell, 54 + c * 80, 213 + r * 18))),
      ...right.flatMap((row, r) => row.map((cell, c) => at(cell, 334 + c * 80, 213 + r * 18))),
    ];
    const rules = [
      ...grid([50, 130, 210], [200, 218, 236]),
      ...grid([330, 410, 490], [200, 218, 236]),
    ];
    expect(found(runs, rules)).toEqual([left, right]);
  });

  it('finds a whitespace table beside a ruled one', () => {
    const ruled = [
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ];
    const aligned = [
      ['Town', 'Pop'],
      ['Ayr', '46,800'],
      ['Elgin', '23,100'],
    ];
    const runs = [
      ...ruled.flatMap((row, r) => row.map((cell, c) => at(cell, 54 + c * 80, 313 + r * 18))),
      ...aligned.flatMap(([a, b], r) => [at(a!, 320, 313 + r * 18), ra(b!, 450, 313 + r * 18)]),
    ];
    expect(found(runs, grid([50, 130, 210], [300, 318, 336, 354]))).toEqual([ruled, aligned]);
  });

  it('finds two whitespace tables one above the other as two tables', () => {
    const block = (top: number, a: string) => [
      at(`${a} name`, 60, top),
      ra('Total', 300, top),
      at('Alpha', 60, top + 13),
      ra('10', 300, top + 13),
      at('Beta', 60, top + 26),
      ra('20', 300, top + 26),
    ];
    const runs = [
      ...block(200, 'First'),
      at('Between the two tables is a sentence of prose that runs wide.', 60, 260),
      ...block(300, 'Second'),
    ];
    expect(found(runs)).toEqual([
      [
        ['First name', 'Total'],
        ['Alpha', '10'],
        ['Beta', '20'],
      ],
      [
        ['Second name', 'Total'],
        ['Alpha', '10'],
        ['Beta', '20'],
      ],
    ]);
  });

  it('finds no table in a page of justified prose with short last lines', () => {
    const lines = [
      'It was a bright cold day in April and the clocks were striking',
      'thirteen. Nobody on the platform seemed to notice at all.',
      'Short end.',
      'A second paragraph begins here and runs on for a good while yet',
      'before it, too, comes to a close somewhere near the margin.',
      'Done.',
    ];
    const runs = lines.map((line, i) => at(line, 72, 100 + i * 12, 10));
    const result = analysePage(layout(runs));
    expect(result.detected).toEqual([]);
    expect(result.status).toBe('none');
  });

  it('does not take a two-column article for a table, even set word by word', () => {
    const words =
      'members of the panel agreed that the new scheme should start in spring once the funding is confirmed by the treasury and residents will be invited to comment on the plans at a series of public meetings held across the district'.split(
        ' ',
      );
    const runs: PlacedRun[] = [];
    let next = 0;
    for (const column of [40, 310]) {
      for (let line = 0; line < 12; line += 1) {
        let x = column;
        for (let k = 0; k < 9; k += 1) {
          const word = words[next % words.length]!;
          next += 1;
          runs.push(at(word, x, 100 + line * 12, 10));
          x += word.length * 5.5 + 2.8;
        }
      }
    }
    expect(detectTables(layout(runs)).tables).toEqual([]);
  });

  it('does not take a three-column newsletter for a table', () => {
    const words =
      'the council said on monday that it would review all of the plans for the new road before any work begins and that residents would be asked for their views at meetings held in the town hall over the coming weeks'.split(
        ' ',
      );
    const runs: PlacedRun[] = [];
    let next = 0;
    for (const column of [36, 222, 408]) {
      for (let line = 0; line < 20; line += 1) {
        const text = Array.from({ length: 6 }, () => words[next++ % words.length]).join(' ');
        runs.push(at(text, column, 100 + line * 11));
      }
    }
    const result = analysePage(layout(runs));
    expect(result.detected).toEqual([]);
    expect(result.status).toBe('none');
  });

  it('finds a table whose cells are mostly five or six words', () => {
    const rooms = [
      ['Room', 'Equipment', 'Notes'],
      [
        'Large hall on ground floor',
        'Projector screen and four microphones',
        'Book two weeks in advance',
      ],
      ['Small meeting room upstairs', 'Whiteboard and video call kit', 'Seats up to eight people'],
      ['Quiet study room by library', 'Desks with lamps and sockets', 'No food or drink allowed'],
      ['Garden room at the back', 'Folding tables and stacking chairs', 'Opens onto the terrace'],
    ];
    const runs = rooms.flatMap((row, r) =>
      row.map((cell, c) => at(cell, [40, 210, 410][c]!, 300 + r * 13)),
    );
    expect(found(runs)).toEqual([rooms]);
  });

  it('gives the same table whatever order the text is drawn in', () => {
    const runs = [
      at('Name', 60, 300),
      ra('Score', 260, 300),
      at('Ann', 60, 313),
      ra('91', 260, 313),
      at('Bob', 60, 326),
      ra('78', 260, 326),
      at('Cy', 60, 339),
      ra('85', 260, 339),
    ];
    const reversed = [...runs].reverse();
    const shuffled = [
      runs[5]!,
      runs[0]!,
      runs[7]!,
      runs[2]!,
      runs[1]!,
      runs[6]!,
      runs[3]!,
      runs[4]!,
    ];
    expect(found(reversed)).toEqual(found(runs));
    expect(found(shuffled)).toEqual(found(runs));
    expect(found(runs)).toHaveLength(1);
  });

  it('reads a table whose heading, body and footnote are in different sizes', () => {
    const runs = [
      at('Quarterly results', 60, 270, 16),
      at('Quarter', 60, 300, 11),
      ra('Revenue', 300, 300, 11),
      at('Q1', 60, 314, 8),
      ra('1,200', 300, 314, 8),
      at('Q2', 60, 325, 8),
      ra('1,350', 300, 325, 8),
      at('Q3', 60, 336, 8),
      ra('1,410', 300, 336, 8),
      at('Figures are unaudited and may be revised in the annual report.', 60, 370, 6),
    ];
    expect(found(runs)).toEqual([
      [
        ['Quarter', 'Revenue'],
        ['Q1', '1,200'],
        ['Q2', '1,350'],
        ['Q3', '1,410'],
      ],
    ]);
  });

  it('reads a grid ruled with thick filled bars and with rules drawn in dashes', () => {
    const xs = [50, 150, 250];
    const ys = [100, 118, 136];
    const dashes: Rule[] = [];
    for (const y of ys) for (let x = 50; x < 250; x += 4) dashes.push(hr(y, x, x + 2.5, 2));
    for (const x of xs) for (let y = 100; y < 136; y += 4) dashes.push(vr(x, y, y + 2.5, 2));
    const runs = [at('a', 54, 113), at('b', 154, 113), at('c', 54, 131), at('d', 154, 131)];
    expect(found(runs, dashes)).toEqual([
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    ]);
  });

  it('survives impossible coordinates and zero-size runs', () => {
    const bad: PlacedRun[] = [
      { ...at('nan', 60, 300), x0: Number.NaN },
      { ...at('inf', 60, 300), x1: Number.POSITIVE_INFINITY },
      { ...at('size', 60, 300), size: 0 },
      { ...at('neg', 60, 300), size: -4 },
      { ...at('flat', 60, 300), top: Number.NEGATIVE_INFINITY },
    ];
    const good = [
      at('Left', -40, -20),
      ra('99', 100, -20),
      at('Right', -40, -7),
      ra('12', 100, -7),
    ];
    const result = analysePage(
      layout([...bad, ...good], [hr(Number.NaN, 0, 10), vr(5, Number.NEGATIVE_INFINITY, 5)]),
    );
    expect(result.dropped).toBe(5);
    expect(result.detected.map((table) => cellsOf(result.lines, table.grid).cells)).toEqual([
      [
        ['Left', '99'],
        ['Right', '12'],
      ],
    ]);
  });

  it('does not propose a table of millions of cells from a dense ruled grid', () => {
    // 2,500 rules each way, 4 points apart (a sheet of graph paper): read as a
    // table it would have over six million cells for the preview and the file.
    const lines = Array.from({ length: 2_500 }, (_, i) => 10 + i * 4);
    const rules = [...lines.map((y) => hr(y, 10, 10_006)), ...lines.map((x) => vr(x, 10, 10_006))];
    const runs = Array.from({ length: 300 }, (_, i) =>
      at('x', 11 + (i % 30) * 4, 14 + Math.floor(i / 30) * 4, 1),
    );
    for (const table of detectTables(layout(runs, rules)).tables) {
      expect(table.grid.columns.length).toBeLessThanOrEqual(MAX_COLUMNS);
    }
  });

  it('cuts a ruled table of 62 columns to the limit and says how many it found', () => {
    const xs = Array.from({ length: 63 }, (_, i) => 20 + i * 9);
    const runs = [0, 1].flatMap((r) =>
      xs.slice(0, -1).map((x, c) => at(`${c % 10}`, x + 2, 213 + r * 18, 6)),
    );
    const { tables, text } = detectTables(layout(runs, grid(xs, [200, 218, 236])));
    expect(tables).toHaveLength(1);
    const [table] = tables;
    expect(table!.grid.columns).toHaveLength(MAX_COLUMNS);
    expect(table!.columnsFound).toBe(62);
    const [first] = cellsOf(text.lines, table!.grid).cells;
    expect(first).toHaveLength(MAX_COLUMNS + 1);
    expect(first![MAX_COLUMNS]).toBe('0 1');
  });

  it('cuts an aligned table of 70 columns to the limit and says how many it found', () => {
    const runs = [0, 1, 2, 3].flatMap((r) =>
      Array.from({ length: 70 }, (_, c) => at(`${(c + r) % 10}`, 20 + c * 8, 300 + r * 10, 6)),
    );
    const analysed = analysePage(layout(runs));
    expect(analysed.status).toBe('tables');
    expect(analysed.detected[0]!.grid.columns).toHaveLength(MAX_COLUMNS);
    expect(analysed.detected[0]!.columnsFound).toBe(70);
  });

  it('says how many columns a table set up by hand would have had past the limit', () => {
    const runs = [0, 1, 2, 3].flatMap((r) =>
      Array.from({ length: 70 }, (_, c) => at(`${(c + r) % 10}`, 20 + c * 8, 300 + r * 10, 6)),
    );
    const { text } = detectTables(layout(runs));
    const table = manualTable({ lines: text.lines, width: 595, height: 842 }, []);
    expect(table!.grid.columns).toHaveLength(MAX_COLUMNS);
    expect(table!.columnsFound).toBe(70);
  });

  it('reads 30,000 strings and 5,000 rules without a quadratic pass', () => {
    // 30,000 one-string lines and 1,250 separate small ruled boxes: a pass
    // over lines for every box or table would be 37 million steps per pass,
    // and one over every pair of lines 900 million; either takes seconds.
    const runs: PlacedRun[] = [];
    for (let i = 0; i < 10_000; i += 1) {
      const y = 10 + i * 0.08;
      runs.push(at(`r${i}`, 20, y, 0.06), at(`${i}`, 200, y, 0.06), at(`x${i}`, 400, y, 0.06));
    }
    const rules: Rule[] = [];
    for (let b = 0; b < 1_250; b += 1) {
      const x = 20 + (b % 25) * 22;
      const y = 10 + Math.floor(b / 25) * 16;
      rules.push(hr(y, x, x + 15), hr(y + 8, x, x + 15), vr(x, y, y + 8), vr(x + 15, y, y + 8));
    }
    const started = performance.now();
    const result = analysePage(layout(runs, rules));
    expect(performance.now() - started).toBeLessThan(4_000);
    expect(result.lines.length).toBeGreaterThan(0);
  });
});
