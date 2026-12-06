import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  layoutLabels,
  MIN_FONT,
  placeLabel,
  readLabels,
  sheetCount,
  sheetGeometry,
  SHEETS,
  withCopies,
  type Measure,
} from './logic';
import { fields, type Options } from './options';
import { labelPdf } from './pdf';
import { s } from './strings';

const base: Options = defaultValues(fields);
const opts = (extra: Partial<Options>): Options => ({ ...base, ...extra });
// Every character half the text size wide.
const fixed: Measure = (text, size) => [...text].length * size * 0.5;
const loadFont = async (file: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${file}`));

async function errorOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('sheetGeometry', () => {
  it('matches the published margins of common sheets', () => {
    const letter = sheetGeometry(opts({ sheet: 'letter-3x10' }));
    expect(letter.left).toBeCloseTo(0.1875 * 72, 9); // 3/16 in
    expect(letter.top).toBeCloseTo(0.5 * 72, 9);
    expect(letter.perSheet).toBe(30);
    expect(sheetGeometry(opts({ sheet: 'letter-2x10' })).left).toBeCloseTo((5 / 32) * 72, 9);
    expect(sheetGeometry(opts({ sheet: 'letter-4x20' })).left).toBeCloseTo((9 / 32) * 72, 9);
    const a4 = sheetGeometry(opts({ sheet: 'a4-3x7' }));
    expect(a4.left / (72 / 25.4)).toBeCloseTo(7.21, 2);
    expect(a4.top / (72 / 25.4)).toBeCloseTo(15.15, 2);
    expect(sheetGeometry(opts({ sheet: 'a4-4x10' })).top / (72 / 25.4)).toBeCloseTo(21.5, 2);
  });

  it('fits every built-in sheet on its paper', () => {
    for (const sheet of Object.keys(SHEETS) as (keyof typeof SHEETS)[]) {
      const geometry = sheetGeometry(opts({ sheet }));
      expect(geometry.left).toBeGreaterThan(0);
      expect(geometry.top).toBeGreaterThanOrEqual(0);
    }
  });

  it('applies offsets in millimetres', () => {
    const moved = sheetGeometry(opts({ sheet: 'letter-3x10', offsetX: 2, offsetY: -1 }));
    expect(moved.left).toBeCloseTo(13.5 + (2 * 72) / 25.4, 9);
    expect(moved.top).toBeCloseTo(36 - 72 / 25.4, 9);
  });

  it('takes custom sizes and refuses ones that do not fit or make no sense', async () => {
    const custom = sheetGeometry(
      opts({
        sheet: 'custom',
        paper: 'letter',
        columns: 2,
        rows: 2,
        labelWidth: 100,
        labelHeight: 50,
        gapX: 5,
        gapY: 5,
      }),
    );
    expect(custom.perSheet).toBe(4);
    expect(custom.pageWidth).toBe(612);
    expect(
      await errorOf(() => sheetGeometry(opts({ sheet: 'custom', columns: 4, labelWidth: 63.5 }))),
    ).toBe('Labels of that size and number do not fit on A4 paper.');
    expect(await errorOf(() => sheetGeometry(opts({ sheet: 'custom', labelWidth: 0 })))).toBe(
      'Enter a label size, columns and rows greater than zero.',
    );
    expect(await errorOf(() => sheetGeometry(opts({ sheet: 'custom', rows: 1.5 })))).toBe(
      'Enter a label size, columns and rows greater than zero.',
    );
    expect(await errorOf(() => sheetGeometry(opts({ offsetX: 25 })))).toBe(
      'Enter an offset between −20 and 20 mm.',
    );
  });
});

describe('readLabels', () => {
  it('puts each non-empty column of a row on its own line by default', async () => {
    const labels = await readLabels('Name,Street\nAna,1 Rue\n,\nBo,"2 Main St, Apt 3"\n', base);
    expect(labels).toEqual([
      ['Ana', '1 Rue'],
      ['Bo', '2 Main St, Apt 3'],
    ]);
  });

  it('fills a layout from column names, dropping lines left empty', async () => {
    const labels = await readLabels(s.sampleCsv, opts({ layout: s.sampleLayout }));
    expect(labels[0]).toEqual(['Rosa Delgado', '12 Maple Court', 'Springfield, IL 62704']);
    expect(labels[1]).toEqual([
      'Tomás Oyelaran',
      'Northwind Supply',
      '400 Harbor Blvd',
      'Arlington, VA 22202',
    ]);
    expect(labels).toHaveLength(6);
  });

  it('keeps leading zeros, reads semicolons and tabs, and finds columns by position', async () => {
    expect(await readLabels('a;b\n01730;x\n', base)).toEqual([['01730', 'x']]);
    expect(await readLabels('a\tb\n1\t2\n', opts({ layout: '{#2} {#1}' }))).toEqual([['2 1']]);
    expect(await readLabels('Ana,1 Rue\n', opts({ header: false }))).toEqual([['Ana', '1 Rue']]);
  });

  it('tidies punctuation left between empty columns', async () => {
    expect(
      await readLabels('City,State,ZIP\n,,12345\n', opts({ layout: '{City}, {State} {ZIP}' })),
    ).toEqual([['12345']]);
  });

  it('reads blocks separated by blank lines', async () => {
    const labels = await readLabels('﻿Ana\n 1 Rue \r\n\r\n\n  \nBo\n', opts({ source: 'blocks' }));
    expect(labels).toEqual([['Ana', '1 Rue'], ['Bo']]);
  });

  it('keeps Unicode text and hostile column names as they are', async () => {
    const labels = await readLabels(
      '__proto__,constructor\nПривет 👋,Ελλάδα\n',
      opts({ layout: '{__proto__} {constructor}' }),
    );
    expect(labels).toEqual([['Привет 👋 Ελλάδα']]);
  });

  it('explains what is wrong', async () => {
    expect(await errorOf(() => readLabels('  \n ', base))).toBe(
      'There is no text to put on labels.',
    );
    expect(await errorOf(() => readLabels('a,b\n', base))).toBe(
      'There is no text to put on labels.',
    );
    expect(await errorOf(() => readLabels('a,b\n1,2\n', opts({ layout: '{}' })))).toBe(
      'The label layout has an empty pair of braces {}.',
    );
    const unknown = await errorOf(() => readLabels('a,b\n1,2\n', opts({ layout: '{Name}' })));
    expect(unknown).toMatch(/Name/);
  });
});

describe('withCopies', () => {
  it('repeats each label in turn', () => {
    expect(withCopies([['a'], ['b']], opts({ copies: 2 }))).toEqual([['a'], ['a'], ['b'], ['b']]);
  });

  it('refuses too many labels and out-of-range numbers', async () => {
    const many = Array.from({ length: 5001 }, () => ['x']);
    expect(await errorOf(() => withCopies(many, opts({ copies: 2 })))).toBe(
      'This tool makes up to 10,000 labels at a time.',
    );
    expect(await errorOf(() => withCopies([['a']], opts({ copies: 0 })))).toBe(
      'Enter a number of copies from 1 to 100.',
    );
    expect(await errorOf(() => withCopies([['a']], opts({ skip: -1 })))).toBe(
      'Enter a number of labels to skip from 0 to 199.',
    );
  });
});

describe('placeLabel', () => {
  const box = { x: 10, y: 20, width: 200, height: 72 };

  it('keeps the chosen size when everything fits, and centres the block vertically', () => {
    const placed = placeLabel(['abc', 'def'], box, { fontSize: 10, align: 'left' }, fixed);
    expect(placed.overflowed).toBe(false);
    expect(placed.lines.map((line) => line.size)).toEqual([10, 10]);
    const middle = (placed.lines[0]!.y + placed.lines[1]!.y) / 2;
    // The baseline pair sits a little below the box's centre, as letters do.
    expect(middle).toBeGreaterThan(box.y + box.height / 2);
    expect(middle).toBeLessThan(box.y + box.height / 2 + 10);
  });

  it('shrinks to fit the widest line', () => {
    // 188 points of room at 0.5 em per character: 40 characters fit at 9.4 pt, so 9 pt is chosen.
    const placed = placeLabel(['x'.repeat(40)], box, { fontSize: 12, align: 'left' }, fixed);
    expect(placed.lines[0]?.size).toBe(9);
    expect(placed.overflowed).toBe(false);
  });

  it('centres lines when asked', () => {
    const [line] = placeLabel(['ab'], box, { fontSize: 10, align: 'center' }, fixed).lines;
    expect(line!.x + fixed('ab', 10) / 2).toBeCloseTo(box.x + box.width / 2, 9);
  });

  it('cuts short what does not fit at the smallest size, with an ellipsis', () => {
    const tiny = { x: 0, y: 0, width: 40, height: 14 };
    const placed = placeLabel(
      ['a long line of text', 'second', 'third'],
      tiny,
      { fontSize: 10, align: 'left' },
      fixed,
    );
    expect(placed.overflowed).toBe(true);
    expect(placed.lines).toHaveLength(1);
    expect(placed.lines[0]?.size).toBe(MIN_FONT);
    expect(placed.lines[0]?.text.endsWith('…')).toBe(true);
    expect(fixed(placed.lines[0]!.text, MIN_FONT)).toBeLessThanOrEqual(40);
  });
});

describe('layoutLabels', () => {
  it('fills sheets left to right, top to bottom, after the skipped labels', () => {
    const labels = Array.from({ length: 31 }, (_, index) => [`L${index + 1}`]);
    const layout = layoutLabels(labels, opts({ skip: 2 }), fixed);
    expect(layout.pages).toHaveLength(2);
    const [first, second] = layout.pages;
    expect(first?.lines).toHaveLength(28);
    expect(second?.lines).toHaveLength(3);
    // L1 sits in the third slot of the first row.
    const slot = first!.slots[2]!;
    expect(first!.lines[0]!.x).toBeGreaterThan(slot.x);
    expect(first!.lines[0]!.x).toBeLessThan(slot.x + slot.width);
    expect(first!.lines[0]!.y).toBeLessThan(slot.y + slot.height);
    expect(sheetCount(31, opts({ skip: 2 }), 30)).toBe(2);
  });

  it('can stop after the first page for a preview', () => {
    const labels = Array.from({ length: 100 }, () => ['x']);
    expect(layoutLabels(labels, base, fixed, 1).pages).toHaveLength(1);
  });

  it('lays out 10,000 labels quickly', () => {
    const labels = Array.from({ length: 10_000 }, (_, i) => [
      `Name ${i}`,
      '12 Long Street Name',
      'City, ST 12345',
    ]);
    const started = performance.now();
    expect(layoutLabels(labels, base, fixed).pages).toHaveLength(334);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('labelPdf', () => {
  it('writes one page per sheet at the paper size, with outlines if asked', async () => {
    const text = Array.from({ length: 25 }, (_, i) => `Zoë Ångström ${i}\nΑθήνα, Москва`).join(
      '\n\n',
    );
    const progress: number[] = [];
    const result = await labelPdf(
      text,
      opts({ source: 'blocks', sheet: 'a4-3x8', outlines: true }),
      loadFont,
      (fraction) => progress.push(fraction),
    );
    expect(result).toMatchObject({ sheets: 2, labels: 25, overflowed: 0 });
    expect(progress).toEqual([0.5, 1]);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(2);
    const { width, height } = pdf.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
  });

  it('names characters the font cannot write and scripts it cannot lay out', async () => {
    expect(
      await errorOf(() => labelPdf('Tea ☕\n\n東京', opts({ source: 'blocks' }), loadFont)),
    ).toBe('The PDF cannot contain these characters with the font available: ☕ 東 京.');
    expect(await errorOf(() => labelPdf('שלום', opts({ source: 'blocks' }), loadFont))).toBe(
      'The PDF cannot lay out Hebrew text.',
    );
  });
});
