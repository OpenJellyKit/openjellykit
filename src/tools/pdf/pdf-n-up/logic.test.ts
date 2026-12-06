import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { PAPER_SIZES } from '@/engines/pdf-imposition';
import { chooseLayout, countPages, nUpPdf, planSheets } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const defaults: Options = {
  perSheet: '4',
  sheet: 'a4',
  orientation: 'auto',
  order: 'across',
  margin: 0,
  gap: 0,
  border: false,
};

const A4 = { width: 595.28, height: 841.89 };

async function makePdf(count: number, size: [number, number] = [595.28, 841.89]) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < count; page += 1) {
    pdf.addPage(size).drawText(String(page + 1), { x: 20, y: 20 });
  }
  return pdf.save();
}

describe('chooseLayout', () => {
  it('lays two portrait pages side by side on a landscape sheet', () => {
    const layout = chooseLayout(A4, { ...defaults, perSheet: '2' });
    expect(layout).toEqual({
      sheet: { width: 841.89, height: 595.28 },
      columns: 2,
      rows: 1,
    });
  });

  it('stacks two landscape pages on a portrait sheet', () => {
    const layout = chooseLayout({ width: 842, height: 595 }, { ...defaults, perSheet: '2' });
    expect(layout).toMatchObject({ columns: 1, rows: 2, sheet: PAPER_SIZES.a4 });
  });

  it('keeps square grids portrait for portrait pages', () => {
    expect(chooseLayout(A4, defaults)).toEqual({ sheet: PAPER_SIZES.a4, columns: 2, rows: 2 });
    expect(chooseLayout(A4, { ...defaults, perSheet: '16' })).toMatchObject({
      columns: 4,
      rows: 4,
    });
  });

  it('obeys a fixed orientation and turns six and two up with it', () => {
    expect(chooseLayout(A4, { ...defaults, perSheet: '6', orientation: 'landscape' })).toEqual({
      sheet: { width: 841.89, height: 595.28 },
      columns: 3,
      rows: 2,
    });
    expect(chooseLayout(A4, { ...defaults, perSheet: '6', orientation: 'portrait' })).toEqual({
      sheet: PAPER_SIZES.a4,
      columns: 2,
      rows: 3,
    });
    expect(chooseLayout(A4, { ...defaults, perSheet: '2', orientation: 'portrait' })).toMatchObject(
      {
        columns: 1,
        rows: 2,
      },
    );
  });

  it('uses the first page as the sheet when asked', () => {
    const layout = chooseLayout({ width: 300, height: 200 }, { ...defaults, sheet: 'source' });
    expect(layout.sheet).toEqual({ width: 300, height: 200 });
    expect(chooseLayout(A4, { ...defaults, sheet: 'letter' }).sheet).toEqual(PAPER_SIZES.letter);
  });
});

describe('planSheets', () => {
  it('fills sheets in order and leaves the last cells blank', () => {
    const sheets = planSheets(Array(6).fill(A4), defaults);
    expect(sheets).toHaveLength(2);
    expect(sheets.map((sheet) => sheet.slots.map((slot) => slot.page))).toEqual([
      [0, 1, 2, 3],
      [4, 5, null, null],
    ]);
  });

  it('fills down the columns when asked', () => {
    const [sheet] = planSheets(Array(4).fill(A4), { ...defaults, order: 'down' });
    const where = (page: number) => sheet?.slots.find((slot) => slot.page === page)?.cell;
    expect(where(1)?.x).toBe(where(0)?.x);
    expect(where(1)?.y).toBeLessThan(where(0)?.y ?? 0);
    expect(where(2)?.x).toBeGreaterThan(where(0)?.x ?? 0);
  });

  it('applies margins and gaps in millimetres', () => {
    const [sheet] = planSheets([A4], { ...defaults, margin: 10, gap: 5 });
    const first = sheet?.slots[0]?.cell;
    expect(first?.x).toBeCloseTo(28.35, 1);
    expect(first?.width).toBeCloseTo((595.28 - 2 * 28.346 - 14.173) / 2, 1);
  });

  it('handles a single page, nothing, and spacing with no room left', () => {
    expect(planSheets([A4], { ...defaults, perSheet: '16' })).toHaveLength(1);
    expect(planSheets([], defaults)).toEqual([]);
    expect(() => planSheets([A4], { ...defaults, perSheet: '16', margin: 50, gap: 50 })).toThrow(
      'The margins and gaps leave no room for the pages.',
    );
  });

  it('plans a ten-thousand-page document', () => {
    const sheets = planSheets(Array(10_000).fill(A4), { ...defaults, perSheet: '9' });
    expect(sheets).toHaveLength(1112);
    expect(sheets.at(-1)?.slots.filter((slot) => slot.page !== null)).toHaveLength(1);
  });
});

describe('nUpPdf', () => {
  it('puts five pages on three sheets, two to a landscape sheet', async () => {
    const data = await makePdf(5);
    const output = await nUpPdf(data, 'Slides.pdf', { ...defaults, perSheet: '2' });
    expect(output.name).toBe('Slides-2-up.pdf');
    expect(output.sheets).toBe(3);
    const result = await PDFDocument.load(output.data);
    expect(result.getPageCount()).toBe(3);
    expect(result.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 });
  });

  it('places turned pages and keeps every option working together', async () => {
    const pdf = await PDFDocument.load(await makePdf(3, [400, 300]));
    pdf.getPage(1).setRotation(degrees(90));
    const progress: number[] = [];
    const output = await nUpPdf(
      await pdf.save(),
      'mixed.pdf',
      { ...defaults, perSheet: '16', sheet: 'letter', order: 'down-rtl', border: true, margin: 6 },
      { onProgress: (done) => progress.push(done) },
    );
    expect(output.name).toBe('mixed-16-up.pdf');
    expect(progress).toEqual([1]);
    // The first page is landscape, so best fit turns the Letter sheet too.
    expect((await PDFDocument.load(output.data)).getPage(0).getSize()).toEqual({
      width: 792,
      height: 612,
    });
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(nUpPdf(new TextEncoder().encode('hello'), 'x.pdf', defaults)).rejects.toThrow(
      'could not be read',
    );
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      nUpPdf(await makePdf(2), 'a.pdf', defaults, { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(7))).toBe(7);
  });
});
