import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { countPages, duplicatePages, MAX_OUTPUT_PAGES, planDuplicates } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  pages: '1',
  copies: 1,
  placement: 'after',
  ...overrides,
});

/** A PDF where page n is n * 10 points wide. */
async function makePdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, 100]);
  return pdf.save();
}

const oneBased = (indices: number[]) => indices.map((index) => index + 1);

describe('planDuplicates', () => {
  it('puts copies right after each chosen page', () => {
    expect(oneBased(planDuplicates(options({ pages: '1, 3' }), 3))).toEqual([1, 1, 2, 3, 3]);
    expect(oneBased(planDuplicates(options({ pages: '2', copies: 3 }), 3))).toEqual([
      1, 2, 2, 2, 2, 3,
    ]);
  });

  it('appends whole extra sets at the end, in document order', () => {
    expect(oneBased(planDuplicates(options({ pages: '3, 1', placement: 'end' }), 3))).toEqual([
      1, 2, 3, 1, 3,
    ]);
    expect(
      oneBased(planDuplicates(options({ pages: 'all', copies: 2, placement: 'end' }), 2)),
    ).toEqual([1, 2, 1, 2, 1, 2]);
  });

  it('counts a page listed twice once', () => {
    expect(oneBased(planDuplicates(options({ pages: '2, 2, 1-2' }), 2))).toEqual([1, 1, 2, 2]);
  });

  it('works on the last page and with words', () => {
    expect(oneBased(planDuplicates(options({ pages: 'last' }), 3))).toEqual([1, 2, 3, 3]);
    expect(oneBased(planDuplicates(options({ pages: 'even' }), 4))).toEqual([1, 2, 2, 3, 4, 4]);
  });

  it('refuses a copy count out of range', () => {
    for (const copies of [0, -1, 1.5, 101, Number.NaN]) {
      expect(() => planDuplicates(options({ copies }), 3)).toThrow(
        'Extra copies must be a whole number from 1 to 100.',
      );
    }
  });

  it('refuses a result longer than the limit', () => {
    expect(() => planDuplicates(options({ pages: 'all', copies: 100 }), 200)).toThrow(
      `That would make 20,200 pages; this tool makes up to ${MAX_OUTPUT_PAGES.toLocaleString('en')}.`,
    );
    expect(planDuplicates(options({ pages: 'all', copies: 99 }), 100)).toHaveLength(10_000);
  });

  it('passes on the engine’s message for a bad list', () => {
    expect(() => planDuplicates(options({ pages: '  ' }), 3)).toThrow('Enter the pages to use.');
    expect(() => planDuplicates(options({ pages: 'x' }), 3)).toThrow(
      '“x” is not a page or a range of pages.',
    );
  });
});

describe('duplicatePages', () => {
  it('writes the PDF with the copies', async () => {
    const output = await duplicatePages(
      await makePdf(3),
      'Ordre du jour.pdf',
      options({ pages: '2', copies: 2 }),
    );
    expect(output.name).toBe('Ordre du jour-duplicated.pdf');
    expect(output.pages).toBe(5);
    const widths = (await PDFDocument.load(output.data)).getPages().map((page) => page.getWidth());
    expect(widths).toEqual([10, 20, 20, 20, 30]);
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(duplicatePages(new Uint8Array([1, 2, 3]), 'x.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(4))).toBe(4);
  });
});
