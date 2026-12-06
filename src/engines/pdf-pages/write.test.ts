import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  addSource,
  composePages,
  describePdf,
  emptyPages,
  insertBlank,
  livePages,
  moveEntries,
  openPdf,
  planPages,
  removeEntries,
  savePdf,
  selectTyped,
  selectedPages,
  splitParts,
  toggleSplit,
  turnEntries,
  writeDocuments,
  type PageList,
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

const facts = async (data: Uint8Array) =>
  describePdf(await PDFDocument.load(data)).pages.map(
    (page) => `${page.width}x${page.height}@${page.rotation}`,
  );

describe('selectTyped', () => {
  const list = (): PageList => addSource(emptyPages(), 'a', 8);
  const picked = (next: PageList): number[] => selectedPages(next).map((page) => page.pageIndex);

  it('selects what was typed, as the pages are numbered now', () => {
    expect(picked(selectTyped(list(), '1-3, 8'))).toEqual([0, 1, 2, 7]);
    expect(picked(selectTyped(list(), 'even'))).toEqual([1, 3, 5, 7]);
    const moved = moveEntries(removeEntries(list(), ['p0']), ['p7'], 0);
    // Kept pages, in order: 8 2 3 4 5 6 7.
    expect(picked(selectTyped(moved, '1-2, last'))).toEqual([7, 1, 6]);
  });

  it('selects by the numbers of the file when nothing moves', () => {
    const marked = removeEntries(list(), ['p0', 'p1']);
    expect(picked(selectTyped(marked, '1, 3', 'original'))).toEqual([0, 2]);
    expect(picked(selectTyped(marked, '1, 3'))).toEqual([2, 4]);
  });

  it('takes a repeated or backwards selection as a set', () => {
    expect(picked(selectTyped(list(), '3-1, 2, 2'))).toEqual([0, 1, 2]);
  });

  it('refuses what cannot be read, in the words of the range parser', () => {
    const failure = (spec: string, from = list()): ToolError => {
      try {
        selectTyped(from, spec);
      } catch (error) {
        expect(error).toBeInstanceOf(ToolError);
        return error as ToolError;
      }
      throw new Error('expected a ToolError');
    };
    expect(failure('9').message).toBe('“9” goes past the end of the document.');
    expect(failure('9').detail).toBe('This PDF has 8 pages.');
    expect(failure('x').message).toBe('“x” is not a page or a range of pages.');
    expect(failure('').message).toBe('Enter the pages to use.');
    expect(failure('1', emptyPages()).message).toBe('This PDF has no pages.');
  });
});

describe('composePages', () => {
  it('turns each page on top of the rotation it has', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([10, 100]);
    pdf.addPage([20, 100]).setRotation(degrees(270));
    const document = await openPdf(await pdf.save());
    const composed = await composePages([
      { document, index: 0, turn: 90 },
      { document, index: 1, turn: 180 },
      { document, index: 1 },
      { document, index: 0, turn: 0 },
    ]);
    expect(await facts(await savePdf(composed))).toEqual([
      '10x100@90',
      '20x100@90',
      '20x100@270',
      '10x100@0',
    ]);
  });

  it('turns each copy of a repeated page on its own', async () => {
    const document = await openPdf(await makePdf(1));
    const composed = await composePages([
      { document, index: 0, turn: 90 },
      { document, index: 0 },
      { document, index: 0, turn: 270 },
    ]);
    expect(await facts(await savePdf(composed))).toEqual(['10x100@90', '10x100@0', '10x100@270']);
  });

  it('puts blank pages where they were asked for, at their size', async () => {
    const document = await openPdf(await makePdf(2));
    const composed = await composePages([
      { blank: { width: 300, height: 400 } },
      { document, index: 0 },
      { blank: { width: 50, height: 60 } },
      { blank: { width: 70, height: 80 } },
      { document, index: 1 },
      { blank: { width: 612, height: 792 } },
    ]);
    expect(await facts(await savePdf(composed))).toEqual([
      '300x400@0',
      '10x100@0',
      '50x60@0',
      '70x80@0',
      '20x100@0',
      '612x792@0',
    ]);
  });

  it('makes a file of blank pages alone', async () => {
    const composed = await composePages([{ blank: { width: 100, height: 200 } }]);
    expect(await facts(await savePdf(composed))).toEqual(['100x200@0']);
  });

  it('weaves several documents and keeps the first one’s title', async () => {
    const titled = await PDFDocument.create();
    titled.addPage([33, 44]);
    titled.setTitle('Minutes');
    const first = await openPdf(await titled.save());
    const second = await openPdf(await makePdf(2));
    const composed = await composePages([
      { blank: { width: 9, height: 9 } },
      { document: first, index: 0 },
      { document: second, index: 1, turn: 90 },
    ]);
    const saved = await PDFDocument.load(await savePdf(composed), { updateMetadata: false });
    expect(saved.getTitle()).toBe('Minutes');
    expect(saved.getPageCount()).toBe(3);
  });

  it('refuses a blank page no PDF can hold, and an index outside the document', async () => {
    const document = await openPdf(await makePdf(1));
    for (const blank of [
      { width: 0, height: 100 },
      { width: 100, height: 1e6 },
      { width: Number.NaN, height: 100 },
    ]) {
      await expect(composePages([{ blank }])).rejects.toThrow(RangeError);
    }
    await expect(composePages([{ document, index: 4 }])).rejects.toThrow(RangeError);
  });
});

describe('writeDocuments', () => {
  it('writes a rearranged list from two files as one PDF', async () => {
    let list = addSource(addSource(emptyPages(), 'a', 3), 'b', 2);
    // a1 a2 a3 b1 b2 -> b2 a1 [blank] a3@90, with a2 and b1 deleted.
    list = moveEntries(list, ['p4'], 0);
    list = removeEntries(list, ['p1', 'p3']);
    list = turnEntries(list, ['p2']);
    list = insertBlank(list, 'p2', { width: 5, height: 6 });
    const [written, ...rest] = await writeDocuments(
      [
        { id: 'a', data: await makePdf(3, 100) },
        { id: 'b', data: await makePdf(2, 200) },
      ],
      [planPages(livePages(list))],
    );
    expect(rest).toEqual([]);
    expect(await facts(written!)).toEqual(['20x200@0', '10x100@0', '5x6@0', '30x100@90']);
  });

  it('writes one PDF per part and reports progress', async () => {
    const list = toggleSplit(addSource(emptyPages(), 'a', 5), ['p2', 'p4']);
    const progress: [number, number][] = [];
    const written = await writeDocuments(
      [{ id: 'a', data: await makePdf(5) }],
      splitParts(list).map(planPages),
      { onProgress: (done, total) => progress.push([done, total]) },
    );
    expect(await Promise.all(written.map(facts))).toEqual([
      ['10x100@0', '20x100@0'],
      ['30x100@0', '40x100@0'],
      ['50x100@0'],
    ]);
    expect(progress).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('does not read a file no page comes from', async () => {
    const written = await writeDocuments(
      [
        { id: 'a', data: await makePdf(1) },
        { id: 'broken', data: new TextEncoder().encode('not a pdf') },
      ],
      [[{ source: 'a', pageIndex: 0, turn: 0 }]],
    );
    expect(await facts(written[0]!)).toEqual(['10x100@0']);
  });

  it('refuses a file that is not a PDF by name', async () => {
    const failure: unknown = await writeDocuments(
      [{ id: 'x', name: 'notes.pdf', data: new TextEncoder().encode('nope') }],
      [[{ source: 'x', pageIndex: 0, turn: 0 }]],
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ToolError);
    expect((failure as ToolError).message).toBe('notes.pdf could not be read as a PDF.');
  });

  it('treats an empty part, an unknown file and a missing page as mistakes', async () => {
    const sources = [{ id: 'a', data: await makePdf(2) }];
    await expect(writeDocuments(sources, [[]])).rejects.toThrow(RangeError);
    await expect(
      writeDocuments(sources, [[{ source: 'zz', pageIndex: 0, turn: 0 }]]),
    ).rejects.toThrow(RangeError);
    await expect(
      writeDocuments(sources, [[{ source: 'a', pageIndex: 2, turn: 0 }]]),
    ).rejects.toThrow(RangeError);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      writeDocuments(
        [{ id: 'a', data: await makePdf(2) }],
        [[{ source: 'a', pageIndex: 0, turn: 0 }]],
        { signal: controller.signal },
      ),
    ).rejects.toThrow();
  });
});
