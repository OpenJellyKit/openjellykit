import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  countPages,
  insertBlankPages,
  MAX_OUTPUT_PAGES,
  neighbourOf,
  planBlankPages,
} from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  mode: 'every',
  interval: 1,
  pages: '1',
  count: 1,
  padTo: '2',
  ...overrides,
});

/** A PDF where page n is n * 10 points wide and carries its number as text. */
async function makePdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.addPage([page * 10, 100]).drawText(String(page), { x: 1, y: 50, size: 8, font });
  }
  return pdf.save();
}

/** Page widths of the result, with 0 for a page that has no content stream. */
async function shape(data: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => {
    const blank = page.node.Contents() === undefined;
    return `${page.getWidth()}${blank ? 'b' : ''}`;
  });
}

describe('planBlankPages', () => {
  it('adds a blank page after every page, including the last', () => {
    expect(planBlankPages(options(), 3)).toEqual({ slots: [0, 1, 1, 1], added: 3, total: 6 });
  });

  it('spaces blanks every N pages, and several at a time', () => {
    expect(planBlankPages(options({ interval: 2, count: 3 }), 5).slots).toEqual([0, 0, 3, 0, 3, 0]);
    expect(planBlankPages(options({ interval: 4 }), 4).slots).toEqual([0, 0, 0, 0, 1]);
  });

  it('says so instead of writing an unchanged file when the interval passes the last page', () => {
    expect(() => planBlankPages(options({ interval: 5 }), 4)).toThrow(
      'This PDF has 4 pages, so there is no place for a blank page after every 5. Choose 4 or fewer.',
    );
  });

  it('places blanks after or before the chosen pages', () => {
    expect(planBlankPages(options({ mode: 'after', pages: '1, 3' }), 3).slots).toEqual([
      0, 1, 0, 1,
    ]);
    expect(planBlankPages(options({ mode: 'before', pages: '1, 3' }), 3).slots).toEqual([
      1, 0, 1, 0,
    ]);
    expect(planBlankPages(options({ mode: 'after', pages: 'last' }), 3).slots).toEqual([
      0, 0, 0, 1,
    ]);
  });

  it('counts a page listed twice once', () => {
    expect(planBlankPages(options({ mode: 'after', pages: '2, 2, 1-2', count: 2 }), 2)).toEqual({
      slots: [0, 2, 2],
      added: 4,
      total: 6,
    });
  });

  it('pads to a multiple of 2 or 4 at the end', () => {
    expect(planBlankPages(options({ mode: 'pad' }), 7).slots).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(planBlankPages(options({ mode: 'pad', padTo: '4' }), 5).added).toBe(3);
    expect(planBlankPages(options({ mode: 'pad', padTo: '4' }), 1).total).toBe(4);
  });

  it('says when padding is not needed', () => {
    expect(() => planBlankPages(options({ mode: 'pad', padTo: '4' }), 8)).toThrow(
      'This PDF already has 8 pages, a multiple of 4, so no blank page is needed.',
    );
  });

  it('refuses counts and intervals out of range', () => {
    for (const count of [0, -1, 1.5, 21, Number.NaN]) {
      expect(() => planBlankPages(options({ count }), 3)).toThrow(
        'Blank pages each time must be a whole number from 1 to 20.',
      );
    }
    for (const interval of [0, 2.5, 1001, Number.POSITIVE_INFINITY]) {
      expect(() => planBlankPages(options({ interval }), 3)).toThrow(
        'After every must be a whole number of pages from 1 to 1000.',
      );
    }
  });

  it('passes on page selection errors', () => {
    expect(() => planBlankPages(options({ mode: 'after', pages: '9' }), 3)).toThrow(/9/);
    expect(() => planBlankPages(options({ mode: 'before', pages: 'abc' }), 3)).toThrow();
  });

  it('refuses a result longer than the limit', () => {
    expect(() => planBlankPages(options({ count: 20 }), 600)).toThrow(
      `That would make 12,600 pages; this tool makes up to ${MAX_OUTPUT_PAGES.toLocaleString('en')}.`,
    );
  });

  it('takes the size from the page before, or the first page at the start', () => {
    expect(neighbourOf(0)).toBe(0);
    expect(neighbourOf(1)).toBe(0);
    expect(neighbourOf(5)).toBe(4);
  });
});

describe('insertBlankPages', () => {
  it('writes blank pages sized like the page before them', async () => {
    const result = await insertBlankPages(
      await makePdf(3),
      'Notes.PDF',
      options({ mode: 'after', pages: '2' }),
    );
    expect(result.name).toBe('Notes-with-blanks.pdf');
    expect(result.pages).toBe(4);
    expect(await shape(result.data)).toEqual(['10', '20', '20b', '30']);
  });

  it('puts a blank first page at the size of page 1', async () => {
    const result = await insertBlankPages(
      await makePdf(2),
      'a.pdf',
      options({ mode: 'before', pages: '1', count: 2 }),
    );
    expect(await shape(result.data)).toEqual(['10b', '10b', '10', '20']);
  });

  it('interleaves blanks for notes and pads at the end', async () => {
    const every = await insertBlankPages(await makePdf(2), 'a.pdf', options());
    expect(await shape(every.data)).toEqual(['10', '10b', '20', '20b']);
    const padded = await insertBlankPages(
      await makePdf(5),
      'a.pdf',
      options({ mode: 'pad', padTo: '4' }),
    );
    expect(await shape(padded.data)).toEqual(['10', '20', '30', '40', '50', '50b', '50b', '50b']);
  });

  it('matches the rotation and crop box of the page before', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    page.setCropBox(50, 50, 300, 400);
    page.setRotation(degrees(90));
    const result = await insertBlankPages(await pdf.save(), 'r.pdf', options());
    const out = await PDFDocument.load(result.data);
    const blank = out.getPage(1);
    expect(blank.getRotation().angle).toBe(90);
    expect(blank.getMediaBox()).toMatchObject({ width: 300, height: 400 });
  });

  it('keeps document-level content such as the title', async () => {
    const pdf = await PDFDocument.create();
    pdf.setTitle('Квартальный отчёт 📊');
    pdf.addPage([100, 100]);
    const result = await insertBlankPages(await pdf.save(), 'x.pdf', options());
    const out = await PDFDocument.load(result.data, { updateMetadata: false });
    expect(out.getTitle()).toBe('Квартальный отчёт 📊');
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      insertBlankPages(await makePdf(2), 'a.pdf', options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses something that is not a PDF', async () => {
    await expect(
      insertBlankPages(new TextEncoder().encode('hello'), 'a.pdf', options()),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(4))).toBe(4);
  });
});
