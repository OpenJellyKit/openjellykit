import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPageLeaf,
  PDFString,
  StandardFonts,
  type PDFObject,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { countPages, listNote, mergedFileName, mergePdfs } from './logic';

// pdf.js needs a browser for its worker, so these tests stand in for it.
const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

/** A PDF whose pages have distinct widths, so their order can be checked. */
async function makePdf(widths: number[], label = 'doc'): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, width] of widths.entries()) {
    const page = pdf.addPage([width, 400]);
    page.drawText(`${label} page ${index + 1}`, { x: 20, y: 200, size: 14, font });
  }
  return pdf.save();
}

async function pageWidths(data: Uint8Array): Promise<number[]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => page.getWidth());
}

const name = (text: string) => PDFName.of(text);

/** Blank pages of the given widths, for `wire` to add links and fields to. `page(n)` is 1-based. */
async function makeWired(
  widths: number[],
  wire: (page: (n: number) => PDFPage, pdf: PDFDocument) => void,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const width of widths) pdf.addPage([width, 400]);
  const pages = pdf.getPages();
  wire((n) => pages[n - 1]!, pdf);
  return pdf.save();
}

/** What pdf-lib accepts as a dictionary literal: strings become names, arrays become arrays. */
type Entries = NonNullable<Parameters<PDFDocument['context']['stream']>[1]>;

/** Adds an annotation to a page, the way PDF writers do: listed in /Annots, pointing back with /P. */
function annotate(page: PDFPage, entries: Entries): PDFRef {
  const { context } = page.doc;
  const ref = context.register(
    context.obj({ Type: 'Annot', Rect: [0, 0, 10, 10], P: page.ref, ...entries }),
  );
  page.node.addAnnot(ref);
  return ref;
}

/** Reads a saved PDF back for the things a viewer never shows. */
async function inspect(data: Uint8Array) {
  const pdf = await PDFDocument.load(data, { updateMetadata: false });
  const pages = pdf.getPages();
  const objects = pdf.context.enumerateIndirectObjects().map(([, object]) => object);
  const annotations = (pageNumber: number): PDFDict[] =>
    (pages[pageNumber - 1]?.node.Annots()?.asArray() ?? []).map((entry) =>
      pdf.context.lookup(entry, PDFDict),
    );
  return {
    /** How many page objects the file holds, whether or not a viewer would show them. */
    pageObjects: objects.filter((object) => object instanceof PDFPageLeaf).length,
    annotations,
    /** Where each annotation on a page jumps to: a 1-based page number, or 0 if that is no page. */
    jumps: (pageNumber: number): number[] =>
      annotations(pageNumber).map((annotation) => {
        const action = annotation.lookup(name('A'));
        const destination: PDFObject | undefined =
          annotation.lookup(name('Dest')) ??
          (action instanceof PDFDict ? action.lookup(name('D')) : undefined);
        const target = destination instanceof PDFArray ? destination.get(0) : undefined;
        return pages.findIndex((page) => page.ref === target) + 1;
      }),
  };
}

describe('mergePdfs', () => {
  it('joins documents in the given order, keeping every page', async () => {
    const a = await makePdf([100, 110], 'a');
    const b = await makePdf([200], 'b');
    const c = await makePdf([300, 310, 320], 'c');
    const merged = await mergePdfs([
      { name: 'a.pdf', data: a },
      { name: 'b.pdf', data: b },
      { name: 'c.pdf', data: c },
    ]);
    expect(await pageWidths(merged)).toEqual([100, 110, 200, 300, 310, 320]);
  });

  it('respects a different order', async () => {
    const a = await makePdf([100]);
    const b = await makePdf([200]);
    const merged = await mergePdfs([
      { name: 'b.pdf', data: b },
      { name: 'a.pdf', data: a },
    ]);
    expect(await pageWidths(merged)).toEqual([200, 100]);
  });

  it('accepts a single file and the same file twice', async () => {
    const a = await makePdf([100, 150]);
    expect(await pageWidths(await mergePdfs([{ name: 'a.pdf', data: a }]))).toEqual([100, 150]);
    const doubled = await mergePdfs([
      { name: 'a.pdf', data: a },
      { name: 'a.pdf', data: a },
    ]);
    expect(await pageWidths(doubled)).toEqual([100, 150, 100, 150]);
  });

  it('produces a valid PDF', async () => {
    const merged = await mergePdfs([{ name: 'a.pdf', data: await makePdf([100]) }]);
    expect(new TextDecoder().decode(merged.slice(0, 5))).toBe('%PDF-');
  });

  it('reports progress per file', async () => {
    const calls: [number, number, string][] = [];
    await mergePdfs(
      [
        { name: 'one.pdf', data: await makePdf([100]) },
        { name: 'two.pdf', data: await makePdf([100]) },
      ],
      { onProgress: (done, total, name) => calls.push([done, total, name]) },
    );
    expect(calls).toEqual([
      [0, 2, 'one.pdf'],
      [1, 2, 'two.pdf'],
    ]);
  });

  it('names the file that could not be read', async () => {
    const good = await makePdf([100]);
    const bad = new TextEncoder().encode('this is not a pdf');
    await expect(
      mergePdfs([
        { name: 'good.pdf', data: good },
        { name: 'broken.pdf', data: bad },
      ]),
    ).rejects.toThrow(/“broken.pdf” could not be read as a PDF/);
  });

  it('rejects an empty list and honours cancellation', async () => {
    await expect(mergePdfs([])).rejects.toBeInstanceOf(ToolError);
    const controller = new AbortController();
    controller.abort();
    await expect(
      mergePdfs([{ name: 'a.pdf', data: await makePdf([100]) }], { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('mergePdfs and what pages point at', () => {
  it('keeps links between pages working, each within its own document', async () => {
    const report = await makeWired([100, 110, 120], (page) => {
      annotate(page(1), { Subtype: 'Link', Dest: [page(2).ref, 'Fit'] });
      annotate(page(1), { Subtype: 'Link', A: { S: 'GoTo', D: [page(3).ref, 'XYZ', 0, 400, 0] } });
      annotate(page(1), {
        Subtype: 'Link',
        A: { S: 'URI', URI: PDFString.of('https://example.com/') },
      });
      annotate(page(3), { Subtype: 'Link', Dest: [page(1).ref, 'Fit'] });
    });
    const appendix = await makeWired([200, 210], (page) => {
      annotate(page(2), { Subtype: 'Link', Dest: [page(1).ref, 'Fit'] });
    });
    const merged = await mergePdfs([
      { name: 'report.pdf', data: report },
      { name: 'appendix.pdf', data: appendix },
      { name: 'report.pdf', data: report },
    ]);
    expect(await pageWidths(merged)).toEqual([100, 110, 120, 200, 210, 100, 110, 120]);
    const result = await inspect(merged);
    expect(result.jumps(1)).toEqual([2, 3, 0]);
    expect(String(result.annotations(1)[2])).toContain('https://example.com/');
    expect(result.jumps(3)).toEqual([1]);
    expect(result.jumps(5)).toEqual([4]);
    // The second copy of the report links within itself, not back into the first.
    expect(result.jumps(6)).toEqual([7, 8, 0]);
    expect(result.jumps(8)).toEqual([6]);
    // A link must not drag a second, hidden copy of its target page into the file.
    expect(result.pageObjects).toBe(8);
  });

  it('follows links that name their destination instead of pointing at a page', async () => {
    const named = await makeWired([100, 110], (page, pdf) => {
      const { context } = pdf;
      const tree = { Dests: { Names: [PDFString.of('summary'), [page(2).ref, 'Fit']] } };
      pdf.catalog.set(name('Names'), context.obj(tree));
      pdf.catalog.set(name('Dests'), context.obj({ cover: { D: [page(1).ref, 'Fit'] } }));
      annotate(page(1), { Subtype: 'Link', Dest: PDFString.of('summary') });
      annotate(page(2), { Subtype: 'Link', A: { S: 'GoTo', D: 'cover' } });
      annotate(page(2), { Subtype: 'Link', Dest: PDFString.of('no-such-name') });
    });
    const merged = await mergePdfs([
      { name: 'first.pdf', data: await makePdf([300]) },
      { name: 'named.pdf', data: named },
    ]);
    const result = await inspect(merged);
    expect(result.jumps(2)).toEqual([3]);
    expect(result.jumps(3)).toEqual([2, 0]);
  });

  it('keeps a form field that appears on several pages in one piece', async () => {
    const form = await makeWired([100, 110], (page, pdf) => {
      const { context } = pdf;
      const field = context.nextRef();
      const widgets = [1, 2].map((n) => annotate(page(n), { Subtype: 'Widget', Parent: field }));
      context.assign(
        field,
        context.obj({ FT: 'Tx', T: PDFString.of('date'), V: PDFString.of('today'), Kids: widgets }),
      );
    });
    const merged = await mergePdfs([{ name: 'form.pdf', data: form }]);
    const result = await inspect(merged);
    const [first, second] = [1, 2].map((n) =>
      result.annotations(n)[0]?.lookup(name('Parent'), PDFDict),
    );
    expect(String(first?.lookup(name('V')))).toBe('(today)');
    expect(first?.lookup(name('Kids'), PDFArray).size()).toBe(2);
    expect(second).toBe(first);
    expect(result.pageObjects).toBe(2);
  });
});

describe('mergePdfs and encrypted files', () => {
  beforeEach(() => {
    pdfjs.openPdf.mockReset();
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

  const refusal = async (data: Uint8Array): Promise<ToolError> => {
    const inputs = [
      { name: 'open.pdf', data: await makePdf([100]) },
      { name: 'locked.pdf', data },
    ];
    const failure: unknown = await mergePdfs(inputs).catch((error) => error);
    expect(failure).toBeInstanceOf(ToolError);
    return failure as ToolError;
  };

  it('asks for the password to be removed when a PDF needs one to open', async () => {
    const needsPassword = Object.assign(new Error('No password given'), {
      name: 'PasswordException',
    });
    pdfjs.openPdf.mockRejectedValueOnce(
      new ToolError('This PDF is password protected.', { cause: needsPassword }),
    );
    const failure = await refusal(await makeEncrypted());
    expect(failure.message).toBe('“locked.pdf” is password protected.');
    expect(failure.detail).toBe('Remove the password from that file, then try again.');
  });

  it('does not send people looking for a password when the PDF opens without one', async () => {
    const destroy = vi.fn(async () => undefined);
    pdfjs.openPdf.mockResolvedValueOnce({ loadingTask: { destroy } });
    const data = await makeEncrypted();
    const failure = await refusal(data);
    expect(failure.message).toBe('“locked.pdf” is encrypted.');
    expect(failure.detail).toBe(
      'It opens without a password, but its contents are still encrypted to limit printing, copying or editing, and this tool cannot read them. Remove the restrictions from that file, then try again.',
    );
    expect(destroy).toHaveBeenCalledOnce();
    // The reader takes over the buffer it is handed, so it must get a copy.
    const [given] = pdfjs.openPdf.mock.calls[0] ?? [];
    expect(given).toEqual(data);
    expect(given).not.toBe(data);
  });

  it('claims no more than it knows when the reader cannot tell', async () => {
    pdfjs.openPdf.mockRejectedValueOnce(new ToolError('That file could not be read as a PDF.'));
    const failure = await refusal(await makeEncrypted());
    expect(failure.message).toBe('“locked.pdf” is encrypted.');
    expect(failure.detail).toBe(
      'This tool cannot read encrypted PDFs. Remove the protection from that file, then try again.',
    );
  });

  it('does not start the reader just to count the pages of an encrypted file', async () => {
    const failure: unknown = await countPages({
      name: 'locked.pdf',
      data: await makeEncrypted(),
    }).catch((error) => error);
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('“locked.pdf” is encrypted.');
    expect((failure as ToolError).detail).toBe(
      'This tool cannot read encrypted PDFs. Remove the protection from that file, then try again.',
    );
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });

  it('does not start the reader for a file that is simply not a PDF', async () => {
    const failure = await refusal(new TextEncoder().encode('this is not a pdf'));
    expect(failure.message).toBe('“locked.pdf” could not be read as a PDF.');
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });
});

describe('an encrypted file is marked when added and left out of the merge', () => {
  beforeEach(() => {
    pdfjs.openPdf.mockReset();
  });

  async function makeEncrypted(): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 100]);
    pdf.context.trailerInfo.Encrypt = pdf.context.register(
      pdf.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
    );
    return pdf.save();
  }
  const needsPassword = () =>
    new ToolError('This PDF is password protected.', {
      cause: Object.assign(new Error('No password given'), { name: 'PasswordException' }),
    });

  it('marks the row with the kind of protection, before anything is merged', async () => {
    const locked = { name: 'locked.pdf', data: await makeEncrypted() };
    pdfjs.openPdf.mockRejectedValueOnce(needsPassword());
    expect(await listNote(locked)).toBe('Password-protected. It will be left out.');
    pdfjs.openPdf.mockResolvedValueOnce({ loadingTask: { destroy: async () => undefined } });
    expect(await listNote(locked)).toBe('Encrypted with restrictions. It will be left out.');
    pdfjs.openPdf.mockRejectedValueOnce(new ToolError('That file could not be read as a PDF.'));
    expect(await listNote(locked)).toBe('Encrypted. It will be left out.');
  });

  it('gives an ordinary file its page count, and no note for a broken one', async () => {
    expect(await listNote({ name: 'a.pdf', data: await makePdf([100, 100]) })).toBe('2 pages');
    await expect(
      listNote({ name: 'x.pdf', data: new TextEncoder().encode('not a pdf') }),
    ).rejects.toBeInstanceOf(ToolError);
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });

  it('merges the rest and reports what it left out, in one go', async () => {
    const leftOut: string[] = [];
    const merged = await mergePdfs(
      [
        { name: 'a.pdf', data: await makePdf([100]) },
        { name: 'locked.pdf', data: await makeEncrypted() },
        { name: 'b.pdf', data: await makePdf([200, 210]) },
      ],
      { leaveOutEncrypted: true, minFiles: 2, onLeftOut: (name) => leftOut.push(name) },
    );
    const result = await PDFDocument.load(merged);
    expect(result.getPages().map((page) => page.getWidth())).toEqual([100, 200, 210]);
    expect(leftOut).toEqual(['locked.pdf']);
    // Leaving out never asks the reader anything: the row already said why.
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });

  it('says that two readable files are needed when leaving one out leaves too few', async () => {
    const failure: unknown = await mergePdfs(
      [
        { name: 'a.pdf', data: await makePdf([100]) },
        { name: 'locked.pdf', data: await makeEncrypted() },
      ],
      { leaveOutEncrypted: true, minFiles: 2 },
    ).catch((error) => error);
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('Merging needs at least 2 PDFs that can be read.');
    expect((failure as ToolError).detail).toBe(
      '1 encrypted file is left out. Add another PDF, or remove the protection from that file.',
    );
  });

  it('still names a damaged file, which it cannot leave out quietly', async () => {
    const failure: unknown = await mergePdfs(
      [
        { name: 'a.pdf', data: await makePdf([100]) },
        { name: 'broken.pdf', data: new TextEncoder().encode('not a pdf') },
      ],
      { leaveOutEncrypted: true, minFiles: 2 },
    ).catch((error) => error);
    expect((failure as ToolError).message).toBe('“broken.pdf” could not be read as a PDF.');
  });
});

describe('helpers', () => {
  it('counts pages', async () => {
    expect(await countPages({ name: 'a.pdf', data: await makePdf([100, 100, 100]) })).toBe(3);
    await expect(
      countPages({ name: 'x.pdf', data: new Uint8Array([1, 2, 3]) }),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it('names the merged file after the first input', () => {
    expect(mergedFileName(['Contract.PDF', 'appendix.pdf'])).toBe('Contract-merged.pdf');
    expect(mergedFileName([])).toBe('document-merged.pdf');
  });
});
