import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { bookletOrder, bookletPdf, countPages, planBooklet, sheetSize } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const defaults: Options = { sheet: 'a4', binding: 'left', gutter: 0 };
const A4 = { width: 595.28, height: 841.89 };

/** 1-based labels, "-" for a blank, as a printer's imposition sheet writes them. */
const labels = (sides: ReturnType<typeof bookletOrder>) =>
  sides.map((side) => side.map((page) => (page === null ? '-' : String(page + 1))).join('|'));

async function makePdf(count: number) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < count; page += 1) {
    pdf.addPage([595.28, 841.89]).drawText(String(page + 1), { x: 20, y: 20 });
  }
  return pdf.save();
}

describe('bookletOrder', () => {
  it('matches the textbook eight-page imposition', () => {
    expect(labels(bookletOrder(8))).toEqual(['8|1', '2|7', '6|3', '4|5']);
  });

  it('pads with blanks at the end', () => {
    expect(labels(bookletOrder(5))).toEqual(['-|1', '2|-', '-|3', '4|5']);
    expect(labels(bookletOrder(1))).toEqual(['-|1', '-|-']);
    expect(labels(bookletOrder(6))).toEqual(['-|1', '2|-', '6|3', '4|5']);
  });

  it('mirrors every side for a right-edge binding', () => {
    expect(labels(bookletOrder(4, 'right'))).toEqual(['1|4', '3|2']);
  });

  it('returns nothing for no pages', () => {
    expect(bookletOrder(0)).toEqual([]);
    expect(bookletOrder(Number.NaN)).toEqual([]);
  });

  it('uses every page exactly once, with facing pages summing to the padded count', () => {
    for (const count of [3, 4, 17, 100, 1001]) {
      const sides = bookletOrder(count);
      const padded = Math.ceil(count / 4) * 4;
      expect(sides).toHaveLength(padded / 2);
      const used = sides.flat().filter((page): page is number => page !== null);
      expect(used.sort((a, b) => a - b)).toEqual([...Array(count).keys()]);
      // On every side the two 1-based page numbers add up to padded + 1.
      for (const [left, right] of bookletOrder(padded)) {
        expect((left ?? 0) + (right ?? 0) + 2).toBe(padded + 1);
      }
    }
  });
});

describe('sheetSize and planBooklet', () => {
  it('turns the paper landscape', () => {
    expect(sheetSize(A4, defaults)).toEqual({ width: 841.89, height: 595.28 });
    expect(sheetSize(A4, { ...defaults, sheet: 'letter' })).toEqual({ width: 792, height: 612 });
  });

  it('puts two pages side by side at full size, gutter included', () => {
    expect(
      sheetSize({ width: 300, height: 400 }, { ...defaults, sheet: 'source', gutter: 10 }),
    ).toEqual({ width: 600 + (10 * 72) / 25.4, height: 400 });
  });

  it('splits each side into two halves at the fold', () => {
    const [first] = planBooklet(Array(4).fill(A4), { ...defaults, gutter: 10 });
    const [left, right] = first?.slots ?? [];
    expect(left?.page).toBe(3);
    expect(right?.page).toBe(0);
    expect(left?.cell.x).toBe(0);
    expect((left?.cell.width ?? 0) * 2 + (10 * 72) / 25.4).toBeCloseTo(841.89);
    expect(right?.cell.x).toBeCloseTo(841.89 - (right?.cell.width ?? 0));
    expect(planBooklet([], defaults)).toEqual([]);
  });
});

describe('bookletPdf', () => {
  it('makes an A4 landscape booklet with blanks counted', async () => {
    const output = await bookletPdf(await makePdf(6), 'Programme.pdf', defaults);
    expect(output.name).toBe('Programme-booklet.pdf');
    expect(output).toMatchObject({ sides: 4, blanks: 2 });
    const result = await PDFDocument.load(output.data);
    expect(result.getPageCount()).toBe(4);
    expect(result.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 });
  });

  it('keeps full-size pages on a double-width sheet', async () => {
    const output = await bookletPdf(await makePdf(4), 'a.pdf', {
      ...defaults,
      sheet: 'source',
      binding: 'right',
    });
    const result = await PDFDocument.load(output.data);
    expect(result.getPage(0).getWidth()).toBeCloseTo(2 * 595.28);
  });

  it('refuses what is not a PDF and stops when cancelled', async () => {
    await expect(bookletPdf(new Uint8Array([1, 2, 3]), 'x.pdf', defaults)).rejects.toThrow(
      'could not be read',
    );
    const controller = new AbortController();
    controller.abort();
    await expect(
      bookletPdf(await makePdf(4), 'a.pdf', defaults, { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(3))).toBe(3);
  });
});
