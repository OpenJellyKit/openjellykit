import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPageLeaf,
  PDFString,
  type PDFObject,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { parseRanges, planSplit, splitPdf, type SplitOptions } from './logic';

// pdf.js needs a browser for its worker, so these tests stand in for it.
const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

const ranges = (text: string, combine = false): SplitOptions => ({
  mode: 'ranges',
  ranges: text,
  combine,
  chunkSize: 1,
});

/** A PDF where page n is n * 10 points wide, so pages can be identified. */
async function makePdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, 100]);
  return pdf.save();
}

async function widths(data: Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(data)).getPages().map((page) => page.getWidth());
}

const name = (text: string) => PDFName.of(text);

/**
 * Like `makePdf`, but page n also carries the text "CONTENT-OF-PAGE-n." in an
 * uncompressed stream, and `wire` can add links, fields and the like. `page(n)`
 * is 1-based, as people count.
 */
async function makeWired(
  pageCount: number,
  wire: (page: (n: number) => PDFPage, pdf: PDFDocument) => void,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let n = 1; n <= pageCount; n += 1) {
    const content = pdf.context.stream(`% CONTENT-OF-PAGE-${n}. ${'x'.repeat(2000)}`);
    pdf.addPage([n * 10, 100]).node.set(name('Contents'), pdf.context.register(content));
  }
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
    /** Every object in the file as text, to search for content that should be gone. */
    text: objects.map(String).join('\n'),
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

describe('parseRanges', () => {
  it('parses single pages, ranges and open-ended ranges', () => {
    expect(parseRanges('1-3, 7, 9-', 10)).toEqual([
      { pages: [0, 1, 2], label: 'pages-1-3' },
      { pages: [6], label: 'page-7' },
      { pages: [8, 9], label: 'pages-9-10' },
    ]);
    expect(parseRanges('-2', 10)).toEqual([{ pages: [0, 1], label: 'pages-1-2' }]);
  });

  it('accepts flexible separators and spacing', () => {
    expect(parseRanges(' 1 - 2 ;4\n6 to 7 ', 10).map((group) => group.label)).toEqual([
      'pages-1-2',
      'page-4',
      'pages-6-7',
    ]);
    expect(parseRanges('3–5', 10)[0]?.pages).toEqual([2, 3, 4]);
  });

  it('allows overlapping and repeated groups', () => {
    expect(parseRanges('1-2, 2-3, 2', 5).map((group) => group.pages)).toEqual([
      [0, 1],
      [1, 2],
      [1],
    ]);
  });

  it('labels a one-page range as a single page', () => {
    expect(parseRanges('4-4', 5)).toEqual([{ pages: [3], label: 'page-4' }]);
  });

  it('explains every kind of mistake', () => {
    expect(() => parseRanges('', 5)).toThrow(/Enter the pages/);
    expect(() => parseRanges(' , ', 5)).toThrow(/Enter the pages/);
    expect(() => parseRanges('abc', 5)).toThrow(/not a page range/);
    expect(() => parseRanges('-', 5)).toThrow(/not a page range/);
    expect(() => parseRanges('1-2-3', 5)).toThrow(/not a page range/);
    expect(() => parseRanges('0', 5)).toThrow(/not a page range/);
    expect(() => parseRanges('5-2', 5)).toThrow(/runs backwards/);
    expect(() => parseRanges('4-9', 5)).toThrow(/past the end/);
    expect(() => parseRanges('6', 5)).toThrow(ToolError);
  });

  it('mentions the page count when a range is out of bounds', () => {
    try {
      parseRanges('2', 1);
      throw new Error('should have thrown');
    } catch (error) {
      expect((error as ToolError).detail).toBe('This PDF has 1 page.');
    }
  });
});

describe('planSplit', () => {
  it('plans one file per page', () => {
    const plan = planSplit({ mode: 'each', ranges: '', combine: false, chunkSize: 1 }, 3);
    expect(plan).toEqual([
      { pages: [0], label: 'page-1' },
      { pages: [1], label: 'page-2' },
      { pages: [2], label: 'page-3' },
    ]);
  });

  it('plans fixed-size chunks with a shorter last one', () => {
    const plan = planSplit({ mode: 'chunks', ranges: '', combine: false, chunkSize: 4 }, 10);
    expect(plan.map((group) => group.label)).toEqual(['pages-1-4', 'pages-5-8', 'pages-9-10']);
    expect(plan.at(-1)?.pages).toEqual([8, 9]);
    expect(
      planSplit({ mode: 'chunks', ranges: '', combine: false, chunkSize: 50 }, 10),
    ).toHaveLength(1);
  });

  it('can combine ranges into one file, keeping the order typed', () => {
    expect(planSplit(ranges('5, 1-2', true), 5)).toEqual([
      { pages: [4, 0, 1], label: 'extracted' },
    ]);
  });

  it('rejects invalid chunk sizes and empty documents', () => {
    expect(() =>
      planSplit({ mode: 'chunks', ranges: '', combine: false, chunkSize: 0 }, 5),
    ).toThrow(/at least 1/);
    expect(() => planSplit({ mode: 'each', ranges: '', combine: false, chunkSize: 1 }, 0)).toThrow(
      /no pages/,
    );
  });
});

describe('splitPdf', () => {
  it('extracts the requested pages into separate files', async () => {
    const outputs = await splitPdf(await makePdf(6), 'report.pdf', ranges('1-2, 5, 6'));
    expect(outputs.map((output) => [output.name, output.pages])).toEqual([
      ['report-pages-1-2.pdf', 2],
      ['report-page-5.pdf', 1],
      ['report-page-6.pdf', 1],
    ]);
    expect(await widths(outputs[0]!.data)).toEqual([10, 20]);
    expect(await widths(outputs[1]!.data)).toEqual([50]);
  });

  it('splits into single pages', async () => {
    const outputs = await splitPdf(await makePdf(3), 'Scan.PDF', {
      mode: 'each',
      ranges: '',
      combine: false,
      chunkSize: 1,
    });
    expect(outputs.map((output) => output.name)).toEqual([
      'Scan-page-1.pdf',
      'Scan-page-2.pdf',
      'Scan-page-3.pdf',
    ]);
    expect(await widths(outputs[2]!.data)).toEqual([30]);
  });

  it('can remove a page by combining the rest', async () => {
    const [output] = await splitPdf(await makePdf(5), 'doc.pdf', ranges('1-3, 5', true));
    expect(output?.name).toBe('doc-extracted.pdf');
    expect(await widths(output!.data)).toEqual([10, 20, 30, 50]);
  });

  it('keeps page settings that were set once for the whole document', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    for (const page of pdf.getPages()) page.node.delete(name('MediaBox'));
    pdf.catalog.Pages().set(name('MediaBox'), pdf.context.obj([0, 0, 70, 80]));
    pdf.catalog.Pages().set(name('Rotate'), pdf.context.obj(90));
    const [output] = await splitPdf(await pdf.save(), 'a.pdf', ranges('2'));
    const [page] = (await PDFDocument.load(output!.data)).getPages();
    expect([page?.getWidth(), page?.getHeight(), page?.getRotation().angle]).toEqual([70, 80, 90]);
  });

  it('reports progress and rejects unreadable files', async () => {
    const seen: number[] = [];
    await splitPdf(
      await makePdf(4),
      'a.pdf',
      { mode: 'chunks', ranges: '', combine: false, chunkSize: 2 },
      {
        onProgress: (done, total) => seen.push(done / total),
      },
    );
    expect(seen).toEqual([0, 0.5]);
    await expect(splitPdf(new TextEncoder().encode('nope'), 'a.pdf', ranges('1'))).rejects.toThrow(
      /could not be read as a PDF/,
    );
  });

  it('validates ranges against the real page count', async () => {
    await expect(splitPdf(await makePdf(2), 'a.pdf', ranges('1-5'))).rejects.toThrow(
      /past the end/,
    );
  });
});

describe('splitPdf and encrypted files', () => {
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
    const failure: unknown = await splitPdf(data, 'a.pdf', ranges('1')).catch((error) => error);
    expect(failure).toBeInstanceOf(ToolError);
    return failure as ToolError;
  };

  it('asks for the password to be removed when the PDF needs one to open', async () => {
    const needsPassword = Object.assign(new Error('No password given'), {
      name: 'PasswordException',
    });
    pdfjs.openPdf.mockRejectedValueOnce(
      new ToolError('This PDF is password protected.', { cause: needsPassword }),
    );
    const failure = await refusal(await makeEncrypted());
    expect(failure.message).toBe('This PDF is password protected.');
    expect(failure.detail).toBe('Remove the password first, then try again.');
  });

  it('does not send people looking for a password when the PDF opens without one', async () => {
    const destroy = vi.fn(async () => undefined);
    pdfjs.openPdf.mockResolvedValueOnce({ loadingTask: { destroy } });
    const data = await makeEncrypted();
    const failure = await refusal(data);
    expect(failure.message).toBe('This PDF is encrypted.');
    expect(failure.detail).toBe(
      'It opens without a password, but its contents are still encrypted to limit printing, copying or editing, and this tool cannot read them. Remove the restrictions first, then try again.',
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
    expect(failure.message).toBe('This PDF is encrypted.');
    expect(failure.detail).toBe(
      'This tool cannot read encrypted PDFs. Remove the protection first, then try again.',
    );
  });

  it('does not start the reader for a file that is simply not a PDF', async () => {
    const failure = await refusal(new TextEncoder().encode('nope'));
    expect(failure.message).toBe('That file could not be read as a PDF.');
    expect(pdfjs.openPdf).not.toHaveBeenCalled();
  });
});

describe('splitPdf and what pages point at', () => {
  /** Page 1 is a contents page that links to every other page. Page 2 has three links of its own. */
  const makeLinked = () =>
    makeWired(6, (page) => {
      for (let n = 2; n <= 6; n += 1) {
        annotate(page(1), { Subtype: 'Link', Dest: [page(n).ref, 'Fit'] });
      }
      annotate(page(2), { Subtype: 'Link', A: { S: 'GoTo', D: [page(4).ref, 'Fit'] } });
      annotate(page(2), { Subtype: 'Link', A: { S: 'GoTo', D: [page(5).ref, 'XYZ', 0, 100, 0] } });
      annotate(page(2), {
        Subtype: 'Link',
        A: { S: 'URI', URI: PDFString.of('https://example.com/') },
      });
    });

  it('leaves nothing of a removed page in the file, even when a kept page links to it', async () => {
    const source = await makeLinked();
    const [output] = await splitPdf(source, 'doc.pdf', ranges('1-3, 5-6', true));
    const result = await inspect(output!.data);
    expect(await widths(output!.data)).toEqual([10, 20, 30, 50, 60]);
    expect(result.text).toContain('CONTENT-OF-PAGE-3.');
    expect(result.text).not.toContain('CONTENT-OF-PAGE-4.');
    expect(result.pageObjects).toBe(5);
    expect(output!.data.length).toBeLessThan(source.length);
  });

  it('gives a page that links everywhere a file of its own, not the whole document', async () => {
    const source = await makeLinked();
    const [first] = await splitPdf(source, 'doc.pdf', ranges('1'));
    const result = await inspect(first!.data);
    expect(result.text.match(/CONTENT-OF-PAGE-\d+\./g)).toEqual(['CONTENT-OF-PAGE-1.']);
    expect(result.pageObjects).toBe(1);
    expect(result.annotations(1)).toEqual([]);
    expect(first!.data.length).toBeLessThan(source.length / 3);
  });

  it('keeps links on the right page and removes the ones whose page is gone', async () => {
    const [output] = await splitPdf(await makeLinked(), 'doc.pdf', ranges('1-3, 5-6', true));
    const result = await inspect(output!.data);
    // Pages 2, 3, 5 and 6 are now pages 2, 3, 4 and 5. The link to page 4 is gone.
    expect(result.jumps(1)).toEqual([2, 3, 4, 5]);
    // Page 2 keeps its link to what was page 5, and its web link.
    expect(result.jumps(2)).toEqual([4, 0]);
    expect(String(result.annotations(2)[1])).toContain('https://example.com/');

    // In a different order: page 5 first, so the old page 1 links to pages 3 and 1.
    const [reordered] = await splitPdf(await makeLinked(), 'doc.pdf', ranges('5, 1-2', true));
    expect((await inspect(reordered!.data)).jumps(2)).toEqual([3, 1]);
  });

  it('follows links that name their destination instead of pointing at a page', async () => {
    const source = await makeWired(5, (page, pdf) => {
      const { context } = pdf;
      const leaf = context.register(
        context.obj({
          Names: [
            PDFString.of('to-five'),
            [page(5).ref, 'Fit'],
            PDFString.of('to-four'),
            { D: [page(4).ref, 'Fit'] },
          ],
        }),
      );
      pdf.catalog.set(name('Names'), context.obj({ Dests: { Kids: [leaf] } }));
      pdf.catalog.set(name('Dests'), context.obj({ 'old-three': [page(3).ref, 'Fit'] }));
      annotate(page(1), { Subtype: 'Link', Dest: PDFString.of('to-five') });
      annotate(page(1), { Subtype: 'Link', A: { S: 'GoTo', D: PDFString.of('to-four') } });
      annotate(page(1), { Subtype: 'Link', Dest: 'old-three' });
      annotate(page(1), { Subtype: 'Link', Dest: PDFString.of('no-such-name') });
    });

    // Two files from one run: what the first leaves out must not be missing from the second.
    const [alone, whole] = await splitPdf(source, 'doc.pdf', ranges('1, 1-'));
    expect((await inspect(alone!.data)).jumps(1)).toEqual([0]);
    expect((await inspect(whole!.data)).jumps(1)).toEqual([5, 4, 3, 0]);

    const [output] = await splitPdf(source, 'doc.pdf', ranges('1-3, 5', true));
    const result = await inspect(output!.data);
    expect(result.jumps(1)).toEqual([4, 3, 0]);
    expect(result.text).not.toContain('CONTENT-OF-PAGE-4.');
    expect(result.pageObjects).toBe(4);
  });

  it('copies the form fields of the kept pages and no others', async () => {
    const text = PDFString.of;
    const source = await makeWired(4, (page, pdf) => {
      const { context } = pdf;
      const [group, secret, date] = [context.nextRef(), context.nextRef(), context.nextRef()];
      // A group of two fields: "name" is on page 1, "ssn" on page 4.
      const nameField = annotate(page(1), {
        Subtype: 'Widget',
        FT: 'Tx',
        T: text('name'),
        V: text('Ada'),
        Parent: group,
      });
      const secretWidget = annotate(page(4), {
        Subtype: 'Widget',
        Parent: secret,
        AP: { N: context.register(context.stream('% SECRET-APPEARANCE')) },
      });
      context.assign(
        secret,
        context.obj({
          FT: 'Tx',
          T: text('ssn'),
          V: text('SECRET-VALUE'),
          Parent: group,
          Kids: [secretWidget],
        }),
      );
      context.assign(group, context.obj({ T: text('applicant'), Kids: [nameField, secret] }));
      // One field shown on both pages.
      const dateWidgets = [1, 4].map((n) => annotate(page(n), { Subtype: 'Widget', Parent: date }));
      context.assign(
        date,
        context.obj({ FT: 'Tx', T: text('date'), V: text('today'), Kids: dateWidgets }),
      );
      pdf.catalog.set(name('AcroForm'), context.obj({ Fields: [group, date] }));
    });
    /** Which of a field's children are still there. */
    const kids = (field: PDFDict | undefined) =>
      field
        ?.lookup(name('Kids'), PDFArray)
        .asArray()
        .map((kid) => (String(kid) === 'null' ? 'gone' : 'here'));
    const fieldsOnPage1 = async (data: Uint8Array) => {
      const result = await inspect(data);
      const [group, date] = result
        .annotations(1)
        .map((widget) => widget.lookup(name('Parent'), PDFDict));
      return {
        result,
        group: String(group?.lookup(name('T'))),
        groupKids: kids(group),
        date: String(date?.lookup(name('V'))),
        dateKids: kids(date),
      };
    };

    const [output] = await splitPdf(source, 'doc.pdf', ranges('1-3', true));
    const kept = await fieldsOnPage1(output!.data);
    expect(kept.result.text).not.toContain('SECRET');
    expect(kept.result.pageObjects).toBe(3);
    expect(kept).toMatchObject({
      group: '(applicant)',
      groupKids: ['here', 'gone'],
      date: '(today)',
      dateKids: ['here', 'gone'],
    });

    const [whole] = await splitPdf(source, 'doc.pdf', ranges('1-', true));
    const all = await fieldsOnPage1(whole!.data);
    expect(all.result.text).toContain('SECRET-VALUE');
    expect(all.result.text).toContain('SECRET-APPEARANCE');
    expect(all.result.pageObjects).toBe(4);
    expect(all).toMatchObject({
      group: '(applicant)',
      groupKids: ['here', 'here'],
      date: '(today)',
      dateKids: ['here', 'here'],
    });
  });

  it('keeps the buttons of a group in their places, because export values go by position', async () => {
    const source = await makeWired(3, (page, pdf) => {
      const group = pdf.context.nextRef();
      const buttons = [1, 2, 3].map((n) => annotate(page(n), { Subtype: 'Widget', Parent: group }));
      const exportValues = ['first', 'second', 'third'].map((value) => PDFString.of(value));
      pdf.context.assign(
        group,
        pdf.context.obj({ FT: 'Btn', T: PDFString.of('choice'), Kids: buttons, Opt: exportValues }),
      );
    });
    const [output] = await splitPdf(source, 'doc.pdf', ranges('1, 3', true));
    const result = await inspect(output!.data);
    const [third] = result.annotations(2);
    const group = third!.lookup(name('Parent'), PDFDict);
    // The button from page 3 is still the third child, so it still means "third".
    expect(group.lookup(name('Kids'), PDFArray).lookup(2)).toBe(third);
    expect(String(group.lookup(name('Kids'), PDFArray).get(1))).toBe('null');
    expect(String(group.lookup(name('Opt')))).toBe('[ (first) (second) (third) ]');
  });

  it('does not bring along an annotation that belongs to a removed page', async () => {
    const source = await makeWired(2, (page) => {
      const note = annotate(page(2), { Subtype: 'Text', Contents: PDFString.of('SECRET-NOTE') });
      annotate(page(1), { Subtype: 'Link', A: { S: 'Hide', T: note } });
    });
    const [output] = await splitPdf(source, 'doc.pdf', ranges('1'));
    const result = await inspect(output!.data);
    expect(result.text).not.toContain('SECRET-NOTE');
    expect(result.annotations(1)).toHaveLength(1);
    expect(result.pageObjects).toBe(1);
  });

  it('keeps an annotation that a kept page shares with a removed one', async () => {
    const source = await makeWired(2, (page) => {
      const stamp = annotate(page(1), { Subtype: 'Text', Contents: PDFString.of('on both') });
      page(2).node.addAnnot(stamp);
    });
    const [output] = await splitPdf(source, 'doc.pdf', ranges('2'));
    const result = await inspect(output!.data);
    expect(String(result.annotations(1)[0])).toContain('on both');
    expect(result.text).not.toContain('CONTENT-OF-PAGE-1.');
    expect(result.pageObjects).toBe(1);
  });

  it('leaves behind the structures that describe the whole document', async () => {
    const source = await makeWired(2, (page, pdf) => {
      const { context } = pdf;
      // A structure tree with one element per page, and a link that targets an element.
      const tree = context.nextRef();
      const heading = context.register(
        context.obj({ Type: 'StructElem', S: 'H1', P: tree, Pg: page(1).ref }),
      );
      const figure = context.register(
        context.obj({ S: 'Figure', P: tree, Pg: page(2).ref, Alt: PDFString.of('SECRET-ALT') }),
      );
      context.assign(tree, context.obj({ Type: 'StructTreeRoot', K: [heading, figure] }));
      pdf.catalog.set(name('StructTreeRoot'), tree);
      annotate(page(1), {
        Subtype: 'Link',
        A: { S: 'GoTo', D: [page(1).ref, 'Fit'], SD: [heading, 'Fit'] },
      });
      // Document parts, as used for mail merges: one recipient per page.
      const parts = context.nextRef();
      const partRefs = ['Ada', 'SECRET-RECIPIENT'].map((recipient, index) => {
        const part = context.register(
          context.obj({ Type: 'DPart', Parent: parts, DPM: { To: PDFString.of(recipient) } }),
        );
        page(index + 1).node.set(name('DPart'), part);
        return part;
      });
      context.assign(parts, context.obj({ Type: 'DPart', DParts: [partRefs] }));
      // Article threads: a bead on each page, chained together.
      const beads = [context.nextRef(), context.nextRef()] as const;
      const thread = context.obj({ F: beads[0], I: { Title: PDFString.of('SECRET-ARTICLE') } });
      beads.forEach((bead, index) => {
        const other = beads[index === 0 ? 1 : 0];
        context.assign(
          bead,
          context.obj({ T: thread, N: other, V: other, P: page(index + 1).ref }),
        );
        page(index + 1).node.set(name('B'), context.obj([bead]));
      });
    });
    const [output] = await splitPdf(source, 'doc.pdf', ranges('1'));
    const result = await inspect(output!.data);
    expect(result.text).not.toContain('SECRET');
    expect(result.pageObjects).toBe(1);
    expect(result.jumps(1)).toEqual([1]);
  });

  it('can repeat a page, with links going to its first copy', async () => {
    const source = await makeWired(2, (page) => {
      annotate(page(1), { Subtype: 'Link', Dest: [page(2).ref, 'Fit'] });
    });
    const [output] = await splitPdf(source, 'doc.pdf', ranges('2, 1-2', true));
    const result = await inspect(output!.data);
    expect(await widths(output!.data)).toEqual([20, 10, 20]);
    expect(result.pageObjects).toBe(3);
    expect(result.jumps(2)).toEqual([1]);
  });
});
