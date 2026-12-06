import { PDFDocument, PDFName, PDFNumber, degrees } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_SELECTION,
  assemblePages,
  copyPages,
  describePdf,
  normalizeRotation,
  openPdf,
  parsePageRanges,
  pdfFileName,
  rotatePages,
  savePdf,
} from './index';

// pdf.js needs a browser for its worker, so these tests stand in for it.
const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

/** A PDF where page n is n * 10 points wide, so pages can be told apart after copying. */
async function makePdf(pageCount: number, height = 100): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, height]);
  return pdf.save();
}

const widths = (document: PDFDocument): number[] =>
  document.getPages().map((page) => page.getWidth());

function refusal(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return error as ToolError;
  }
  throw new Error('expected a ToolError');
}

async function asyncRefusal(promise: Promise<unknown>): Promise<ToolError> {
  const failure: unknown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(ToolError);
  return failure as ToolError;
}

describe('parsePageRanges', () => {
  it('reads single pages and closed ranges in the order written', () => {
    expect(parsePageRanges('1-3, 7', 10)).toEqual([0, 1, 2, 6]);
    expect(parsePageRanges('7, 1-3', 10)).toEqual([6, 0, 1, 2]);
    expect(parsePageRanges('5', 5)).toEqual([4]);
  });

  it('reads open ranges at either end', () => {
    expect(parsePageRanges('8-', 10)).toEqual([7, 8, 9]);
    expect(parsePageRanges('-3', 10)).toEqual([0, 1, 2]);
    expect(parsePageRanges('1-', 1)).toEqual([0]);
  });

  it('reads odd, even, all and last', () => {
    expect(parsePageRanges('odd', 7)).toEqual([0, 2, 4, 6]);
    expect(parsePageRanges('even', 7)).toEqual([1, 3, 5]);
    expect(parsePageRanges('even', 8)).toEqual([1, 3, 5, 7]);
    expect(parsePageRanges('all', 3)).toEqual([0, 1, 2]);
    expect(parsePageRanges('last', 9)).toEqual([8]);
    expect(parsePageRanges('5-last', 6)).toEqual([4, 5]);
    expect(parsePageRanges('ODD', 3)).toEqual([0, 2]);
  });

  it('accepts other separators, dashes, spacing and full-width digits', () => {
    expect(parsePageRanges('1 – 2; 4\n6 to 7', 7)).toEqual([0, 1, 3, 5, 6]);
    expect(parsePageRanges('  2 —3 ,, ', 3)).toEqual([1, 2]);
    expect(parsePageRanges('２－３', 3)).toEqual([1, 2]);
    expect(parsePageRanges('007', 7)).toEqual([6]);
  });

  it('refuses an empty or blank selection', () => {
    for (const blank of ['', '   ', ', ;\n']) {
      const failure = refusal(() => parsePageRanges(blank, 3));
      expect(failure.message).toBe('Enter the pages to use.');
      expect(failure.detail).toBe('For example: 1-3, 7, 10- or odd, even, last.');
    }
  });

  it('names a malformed group', () => {
    for (const bad of ['abc', '-', '1-2-3', '1.5', 'first', '3x', '🙂', 'to']) {
      const failure = refusal(() => parsePageRanges(`1, ${bad}`, 9));
      expect(failure.message).toBe(`“${bad}” is not a page or a range of pages.`);
      expect(failure.detail).toBe(
        'Use page numbers and dashes (2-5, 8, 12-, -3), or the words odd, even, all or last.',
      );
    }
  });

  it('refuses page 0', () => {
    const failure = refusal(() => parsePageRanges('0-2', 5));
    expect(failure.message).toBe('“0-2” is not a page number.');
    expect(failure.detail).toBe('Page numbers start at 1.');
  });

  it('refuses a page past the end and says how many there are', () => {
    const failure = refusal(() => parsePageRanges('4-6', 5));
    expect(failure.message).toBe('“4-6” goes past the end of the document.');
    expect(failure.detail).toBe('This PDF has 5 pages.');
    expect(refusal(() => parsePageRanges('2', 1)).detail).toBe('This PDF has 1 page.');
    expect(refusal(() => parsePageRanges('99999999999999999999', 3)).message).toBe(
      '“99999999999999999999” goes past the end of the document.',
    );
  });

  it('refuses a backwards range unless allowed', () => {
    const failure = refusal(() => parsePageRanges('5-2', 5));
    expect(failure.message).toBe('“5-2” runs backwards.');
    expect(failure.detail).toBe('Write the lower page number first.');
    expect(parsePageRanges('5-2', 5, { allowDescending: true })).toEqual([4, 3, 2, 1]);
    expect(parsePageRanges('last-1', 3, { allowDescending: true })).toEqual([2, 1, 0]);
  });

  it('refuses a repeated page unless allowed', () => {
    const failure = refusal(() => parsePageRanges('1-3, 2', 5));
    expect(failure.message).toBe('“2” lists page 2 again.');
    expect(failure.detail).toBe('List each page only once.');
    expect(refusal(() => parsePageRanges('odd, 3', 5)).message).toBe('“3” lists page 3 again.');
    expect(parsePageRanges('1-3, 2, 2', 5, { allowDuplicates: true })).toEqual([0, 1, 2, 1, 1]);
  });

  it('refuses a word that matches nothing', () => {
    expect(refusal(() => parsePageRanges('even', 1)).message).toBe(
      '“even” matches no pages in this PDF.',
    );
  });

  it('refuses a document with no pages', () => {
    expect(refusal(() => parsePageRanges('1', 0)).message).toBe('This PDF has no pages.');
  });

  it('caps the size of a selection instead of freezing', () => {
    const many = Array.from({ length: 30 }, () => 'all').join(',');
    const failure = refusal(() => parsePageRanges(many, 5000, { allowDuplicates: true }));
    expect(failure.message).toBe(
      `That selects more than ${MAX_SELECTION.toLocaleString('en')} pages.`,
    );
    expect(parsePageRanges('all', MAX_SELECTION)).toHaveLength(MAX_SELECTION);
  });
});

describe('openPdf', () => {
  beforeEach(() => {
    pdfjs.openPdf.mockReset();
  });

  it('opens a PDF', async () => {
    const document = await openPdf(await makePdf(3));
    expect(document.getPageCount()).toBe(3);
  });

  it('refuses something that is not a PDF, and does not start the reader', async () => {
    const failure = await asyncRefusal(openPdf(new TextEncoder().encode('nope')));
    expect(failure.message).toBe('That file could not be read as a PDF.');
    expect(failure.detail).toBe('It may be damaged, or not a PDF at all.');
    expect((await asyncRefusal(openPdf(new Uint8Array(), { name: 'scan.pdf' }))).message).toBe(
      'scan.pdf could not be read as a PDF.',
    );
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });

  /** A PDF that declares itself encrypted, which is all pdf-lib looks at before refusing it. */
  async function makeEncrypted(): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 100]);
    pdf.context.trailerInfo.Encrypt = pdf.context.register(
      pdf.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
    );
    return pdf.save();
  }

  it('says a password-protected PDF must be unlocked first', async () => {
    const needsPassword = Object.assign(new Error('No password given'), {
      name: 'PasswordException',
    });
    pdfjs.openPdf.mockRejectedValue(new ToolError('protected', { cause: needsPassword }));
    const failure = await asyncRefusal(openPdf(await makeEncrypted()));
    expect(failure.message).toBe('This PDF is password protected.');
    expect(failure.detail).toBe(
      'Remove the password with a PDF unlocking tool first, then try again.',
    );
    const named = await asyncRefusal(openPdf(await makeEncrypted(), { name: 'backs.pdf' }));
    expect(named.message).toBe('backs.pdf is password protected.');
  });

  it('does not ask for a password when the PDF opens without one', async () => {
    const destroy = vi.fn(async () => undefined);
    pdfjs.openPdf.mockResolvedValueOnce({ loadingTask: { destroy } });
    const data = await makeEncrypted();
    const failure = await asyncRefusal(openPdf(data));
    expect(failure.message).toBe('This PDF is encrypted.');
    expect(failure.detail).toMatch(/^It opens without a password/);
    expect(destroy).toHaveBeenCalledOnce();
    const [given] = pdfjs.openPdf.mock.calls[0] ?? [];
    expect(given).toEqual(data);
    expect(given).not.toBe(data);
  });

  it('claims no more than it knows when the reader cannot tell', async () => {
    pdfjs.openPdf.mockRejectedValueOnce(new ToolError('unreadable'));
    const failure = await asyncRefusal(openPdf(await makeEncrypted()));
    expect(failure.message).toBe('This PDF is encrypted.');
    expect(failure.detail).toBe(
      'This tool cannot read encrypted PDFs. Remove the protection first, then try again.',
    );
  });

  it('refuses a PDF missing /Pages with a ToolError instead of a raw parser crash', async () => {
    const raw = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nxref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n46\n%%EOF',
    );
    const failure = await asyncRefusal(openPdf(raw));
    expect(failure).toBeInstanceOf(ToolError);
    expect(failure.message).toBe('That file could not be read as a PDF.');
  });

  it('normalizes reversed MediaBox coordinates and falls back when MediaBox is missing', async () => {
    const pdf = await PDFDocument.create();
    const reversed = pdf.addPage([200, 300]);
    reversed.node.set(PDFName.of('MediaBox'), pdf.context.obj([200, 300, 0, 0]));
    const missing = pdf.addPage([100, 100]);
    missing.node.delete(PDFName.of('MediaBox'));
    const facts = describePdf(pdf);
    expect(facts.pages).toEqual([
      { width: 200, height: 300, rotation: 0 },
      { width: 612, height: 792, rotation: 0 },
    ]);
  });
});

describe('copyPages and assemblePages', () => {
  it('copies the chosen pages in the order given, repeats included', async () => {
    const source = await openPdf(await makePdf(5));
    const copy = await copyPages(source, [4, 0, 2, 2]);
    expect(widths(copy)).toEqual([50, 10, 30, 30]);
    const reopened = await PDFDocument.load(await savePdf(copy));
    expect(widths(reopened)).toEqual([50, 10, 30, 30]);
  });

  it('can copy from the same source more than once', async () => {
    const source = await openPdf(await makePdf(3));
    expect(widths(await copyPages(source, [0]))).toEqual([10]);
    expect(widths(await copyPages(source, [2, 1]))).toEqual([30, 20]);
  });

  it('weaves pages from several documents', async () => {
    const fronts = await openPdf(await makePdf(2, 100));
    const backs = await openPdf(await makePdf(2, 200));
    const woven = await assemblePages([
      { document: fronts, index: 0 },
      { document: backs, index: 1 },
      { document: fronts, index: 1 },
      { document: backs, index: 0 },
    ]);
    expect(woven.getPages().map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [10, 100],
      [20, 200],
      [20, 100],
      [10, 200],
    ]);
  });

  it('keeps mixed sizes and existing rotation, inherited rotation included', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([612, 792]).setRotation(degrees(90));
    pdf.addPage([842, 595]);
    // Rotation set on the page tree, inherited by every page that sets none.
    pdf.catalog.Pages().set(PDFName.of('Rotate'), PDFNumber.of(180));
    const source = await openPdf(await pdf.save());
    const copy = await PDFDocument.load(await savePdf(await copyPages(source, [1, 0])));
    expect(describePdf(copy)).toEqual({
      pageCount: 2,
      pages: [
        { width: 842, height: 595, rotation: 180 },
        { width: 612, height: 792, rotation: 90 },
      ],
    });
  });

  it('stores a repeated page once, not once per copy', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([100, 100]);
    page.drawText('x'.repeat(20_000), { size: 2 });
    const source = await openPdf(await pdf.save({ useObjectStreams: false }));
    const once = (await savePdf(await copyPages(source, [0]))).length;
    const tenTimes = (await savePdf(await copyPages(source, Array<number>(10).fill(0)))).length;
    expect(tenTimes).toBeLessThan(once + 10 * 400);
  });

  it('carries the title and author over and does not advertise a producer', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.setTitle('Résumé — 履歴書 🙂');
    pdf.setAuthor('Zoë');
    const source = await openPdf(await pdf.save());
    const copy = await PDFDocument.load(await savePdf(await copyPages(source, [0])), {
      updateMetadata: false,
    });
    expect(copy.getTitle()).toBe('Résumé — 履歴書 🙂');
    expect(copy.getAuthor()).toBe('Zoë');
    expect(copy.getProducer()).toBeUndefined();
  });

  it('refuses an index outside the document', async () => {
    const source = await openPdf(await makePdf(2));
    await expect(copyPages(source, [2])).rejects.toThrow(RangeError);
    await expect(copyPages(source, [-1])).rejects.toThrow(RangeError);
  });

  it('stops when cancelled', async () => {
    const source = await openPdf(await makePdf(2));
    const controller = new AbortController();
    controller.abort();
    await expect(copyPages(source, [0], { signal: controller.signal })).rejects.toThrow();
  });
});

describe('rotatePages', () => {
  it('adds to the rotation each page already has', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([10, 10]);
    pdf.addPage([20, 10]).setRotation(degrees(270));
    pdf.addPage([30, 10]);
    const document = await openPdf(await pdf.save());
    await rotatePages(document, [0, 1, 1], 90);
    const saved = await PDFDocument.load(await savePdf(document));
    expect(describePdf(saved).pages.map((page) => page.rotation)).toEqual([90, 0, 0]);
  });

  it('turns every quarter and back to the start', async () => {
    const document = await openPdf(await makePdf(1));
    for (const [turn, expected] of [
      [90, 90],
      [180, 270],
      [270, 180],
      [180, 0],
    ] as const) {
      await rotatePages(document, [0], turn);
      expect(describePdf(document).pages[0]?.rotation).toBe(expected);
    }
  });

  it('refuses an index outside the document', async () => {
    const document = await openPdf(await makePdf(1));
    await expect(rotatePages(document, [1], 90)).rejects.toThrow(RangeError);
  });
});

describe('normalizeRotation', () => {
  it('folds any angle into 0, 90, 180 or 270', () => {
    expect([0, 90, 360, 450, -90, -180, 720, 89, Number.NaN].map(normalizeRotation)).toEqual([
      0, 90, 0, 90, 270, 180, 0, 90, 0,
    ]);
  });
});

describe('pdfFileName', () => {
  it('adds a suffix before the extension', () => {
    expect(pdfFileName('Report.PDF', 'rotated')).toBe('Report-rotated.pdf');
    expect(pdfFileName('scan', 'rotated')).toBe('scan-rotated.pdf');
    expect(pdfFileName('été 2026.pdf', 'pages')).toBe('été 2026-pages.pdf');
    expect(pdfFileName('.pdf', 'pages')).toBe('document-pages.pdf');
  });
});
