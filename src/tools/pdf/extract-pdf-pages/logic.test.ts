import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { choosePages, countPages, extractPages, fileSuffix } from './logic';
import type { Options } from './options';

// pdf.js needs a browser for its worker; only encrypted files reach it.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  mode: 'keep',
  select: 'list',
  pages: '1',
  reverse: false,
  ...overrides,
});

/** A PDF where page n is n * 10 points wide, so pages can be told apart. */
async function makePdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, 100]);
  return pdf.save();
}

async function pageNumbers(data: Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(data)).getPages().map((page) => page.getWidth() / 10);
}

describe('choosePages', () => {
  it('keeps listed pages in the order written, repeats and backwards ranges included', () => {
    expect(choosePages(options({ pages: '7, 1-3' }), 10)).toEqual([6, 0, 1, 2]);
    expect(choosePages(options({ pages: '4-1, 2' }), 4)).toEqual([3, 2, 1, 0, 1]);
  });

  it('keeps odd, even or all pages', () => {
    expect(choosePages(options({ select: 'odd' }), 5)).toEqual([0, 2, 4]);
    expect(choosePages(options({ select: 'even' }), 5)).toEqual([1, 3]);
    expect(choosePages(options({ select: 'all' }), 3)).toEqual([0, 1, 2]);
  });

  it('ignores the typed list unless the list is selected', () => {
    expect(choosePages(options({ select: 'odd', pages: 'nonsense' }), 3)).toEqual([0, 2]);
  });

  it('reverses the result', () => {
    expect(choosePages(options({ select: 'all', reverse: true }), 4)).toEqual([3, 2, 1, 0]);
    expect(choosePages(options({ select: 'even', reverse: true }), 6)).toEqual([5, 3, 1]);
  });

  it('removes the listed pages and keeps the rest in document order', () => {
    expect(choosePages(options({ mode: 'remove', pages: '4, 2, 2' }), 5)).toEqual([0, 2, 4]);
    expect(choosePages(options({ mode: 'remove', select: 'even' }), 5)).toEqual([0, 2, 4]);
    expect(choosePages(options({ mode: 'remove', pages: '1', reverse: true }), 3)).toEqual([2, 1]);
  });

  it('refuses to remove every page', () => {
    for (const choice of [
      options({ mode: 'remove', select: 'all' }),
      options({ mode: 'remove', pages: '1-3' }),
    ]) {
      const failure = (() => {
        try {
          choosePages(choice, 3);
        } catch (error) {
          return error;
        }
      })();
      expect(failure).toBeInstanceOf(ToolError);
      expect((failure as ToolError).message).toBe('That would remove every page.');
    }
  });

  it('passes on the engine’s message for a bad list', () => {
    expect(() => choosePages(options({ pages: '' }), 3)).toThrow('Enter the pages to use.');
    expect(() => choosePages(options({ pages: '4' }), 3)).toThrow(
      '“4” goes past the end of the document.',
    );
    expect(() => choosePages(options({ select: 'even' }), 1)).toThrow(
      '“even” matches no pages in this PDF.',
    );
  });
});

describe('fileSuffix', () => {
  it('names the result after what was done', () => {
    expect(fileSuffix(options())).toBe('extracted');
    expect(fileSuffix(options({ select: 'odd' }))).toBe('odd-pages');
    expect(fileSuffix(options({ select: 'even', reverse: true }))).toBe('even-pages-reversed');
    expect(fileSuffix(options({ select: 'all', reverse: true }))).toBe('reversed');
    expect(fileSuffix(options({ select: 'all' }))).toBe('copy');
    expect(fileSuffix(options({ mode: 'remove' }))).toBe('pages-removed');
    expect(fileSuffix(options({ mode: 'remove', reverse: true }))).toBe('pages-removed-reversed');
  });
});

describe('extractPages', () => {
  it('writes a PDF of the chosen pages', async () => {
    const output = await extractPages(
      await makePdf(6),
      'Bericht für Jürgen.pdf',
      options({ pages: '6, 2-3' }),
    );
    expect(output.name).toBe('Bericht für Jürgen-extracted.pdf');
    expect(output.pages).toBe(3);
    expect(await pageNumbers(output.data)).toEqual([6, 2, 3]);
  });

  it('reverses a whole document', async () => {
    const output = await extractPages(
      await makePdf(4),
      'a.pdf',
      options({ select: 'all', reverse: true }),
    );
    expect(output.name).toBe('a-reversed.pdf');
    expect(await pageNumbers(output.data)).toEqual([4, 3, 2, 1]);
  });

  it('handles a long document', async () => {
    const output = await extractPages(await makePdf(1500), 'big.pdf', options({ select: 'even' }));
    expect(output.pages).toBe(750);
    const numbers = await pageNumbers(output.data);
    expect(numbers[0]).toBe(2);
    expect(numbers.at(-1)).toBe(1500);
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(
      extractPages(new TextEncoder().encode('%PDF-nope'), 'x.pdf', options()),
    ).rejects.toThrow('That file could not be read as a PDF.');
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractPages(await makePdf(2), 'a.pdf', options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('countPages', () => {
  it('counts the pages', async () => {
    expect(await countPages(await makePdf(7))).toBe(7);
  });
});
