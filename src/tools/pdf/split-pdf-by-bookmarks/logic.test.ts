import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  type PDFRef,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { planSections, safeTitle, sectionFileNames, splitByBookmarks, summarize } from './logic';
import type { Options } from './options';
import { readBookmarks, type Bookmark } from './outline';

/** How a fixture bookmark says where it goes. */
type Target =
  | { page: number }
  | { named: string; tree?: boolean }
  | { action: number }
  | { uri: string }
  | { number: number };
type Entry = Target & { title: string; children?: Entry[] };

const options = (overrides: Partial<Options> = {}): Options => ({
  level: 1,
  front: true,
  ...overrides,
});

/** A PDF of `pageCount` pages (page n is n + 100 points wide) with the outline given. */
async function makePdf(pageCount: number, entries: Entry[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) pdf.addPage([index + 100, 200]);
  const { context, catalog } = pdf;
  const pages = pdf.getPages();
  const explicit = (page: number) =>
    context.obj([pages[page]?.ref ?? PDFNumber.of(page), PDFName.of('Fit')]);

  const build = (list: Entry[], parent: PDFRef): PDFRef[] => {
    const refs = list.map(() => context.nextRef());
    list.forEach((entry, index) => {
      const dict = context.obj({ Title: PDFHexString.fromText(entry.title), Parent: parent });
      if ('page' in entry) dict.set(PDFName.of('Dest'), explicit(entry.page));
      if ('number' in entry) {
        dict.set(PDFName.of('Dest'), context.obj([entry.number, PDFName.of('Fit')]));
      }
      if ('action' in entry) {
        dict.set(PDFName.of('A'), context.obj({ S: 'GoTo', D: explicit(entry.action) }));
      }
      if ('uri' in entry) {
        dict.set(PDFName.of('A'), context.obj({ S: 'URI', URI: PDFString.of(entry.uri) }));
      }
      if ('named' in entry) {
        if (entry.tree) {
          dict.set(PDFName.of('Dest'), PDFString.of(entry.named));
        } else dict.set(PDFName.of('Dest'), PDFName.of(entry.named));
      }
      const previous = refs[index - 1];
      const next = refs[index + 1];
      if (previous) dict.set(PDFName.of('Prev'), previous);
      if (next) dict.set(PDFName.of('Next'), next);
      const ref = refs[index];
      if (!ref) throw new Error('no ref');
      if (entry.children?.length) {
        const kids = build(entry.children, ref);
        dict.set(PDFName.of('First'), kids[0] as PDFRef);
        dict.set(PDFName.of('Last'), kids[kids.length - 1] as PDFRef);
        dict.set(PDFName.of('Count'), PDFNumber.of(kids.length));
      }
      context.assign(ref, dict);
    });
    return refs;
  };

  const outlinesRef = context.nextRef();
  const top = build(entries, outlinesRef);
  context.assign(
    outlinesRef,
    context.obj(
      top.length
        ? { Type: 'Outlines', First: top[0], Last: top[top.length - 1], Count: top.length }
        : { Type: 'Outlines' },
    ),
  );
  catalog.set(PDFName.of('Outlines'), outlinesRef);
  return pdf.save();
}

/** Adds named destinations to a saved PDF: old-style /Dests and a /Names tree with kids. */
async function withNames(
  data: Uint8Array,
  oldStyle: Record<string, number>,
  tree: Record<string, number>,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(data);
  const { context, catalog } = pdf;
  const pages = pdf.getPages();
  const dests = context.obj({});
  for (const [name, page] of Object.entries(oldStyle)) {
    dests.set(PDFName.of(name), context.obj([pages[page]?.ref, PDFName.of('XYZ')]));
  }
  catalog.set(PDFName.of('Dests'), context.register(dests));
  const pairs: unknown[] = [];
  for (const [name, page] of Object.entries(tree).sort(([a], [b]) => (a < b ? -1 : 1))) {
    pairs.push(PDFString.of(name), context.obj({ D: [pages[page]?.ref, PDFName.of('Fit')] }));
  }
  const leaf = context.register(context.obj({ Names: pairs as never }));
  const root = context.obj({ Kids: [leaf] });
  catalog.set(PDFName.of('Names'), context.obj({ Dests: context.register(root) }));
  return pdf.save();
}

async function bookmarksOf(data: Uint8Array): Promise<Bookmark[]> {
  return readBookmarks(await PDFDocument.load(data));
}

async function widths(data: Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(data)).getPages().map((page) => page.getWidth());
}

const book: Entry[] = [
  { title: 'Introduction', page: 1 },
  {
    title: 'Chapter 1: Ünïcode 🙂',
    page: 3,
    children: [
      { title: '1.1 First', page: 3 },
      { title: '1.2 Second', page: 5 },
    ],
  },
  { title: 'Appendix', page: 8 },
];

describe('readBookmarks', () => {
  it('reads titles, depths and pages in outline order', async () => {
    expect(await bookmarksOf(await makePdf(10, book))).toEqual([
      { title: 'Introduction', depth: 1, page: 1 },
      { title: 'Chapter 1: Ünïcode 🙂', depth: 1, page: 3 },
      { title: '1.1 First', depth: 2, page: 3 },
      { title: '1.2 Second', depth: 2, page: 5 },
      { title: 'Appendix', depth: 1, page: 8 },
    ]);
  });

  it('returns nothing for a PDF without an outline', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    expect(await readBookmarks(pdf)).toEqual([]);
  });

  it('follows GoTo actions and leaves web links unresolved', async () => {
    const data = await makePdf(4, [
      { title: 'Action', action: 2 },
      { title: 'Web', uri: 'https://example.invalid/' },
      { title: 'Number', number: 3 },
      { title: 'Out of range', number: 9 },
    ]);
    expect((await bookmarksOf(data)).map((bookmark) => bookmark.page)).toEqual([2, null, 3, null]);
  });

  it('resolves named destinations from /Dests and from the /Names tree', async () => {
    const data = await withNames(
      await makePdf(6, [
        { title: 'Old', named: 'chap.old' },
        { title: 'Tree', named: 'chap-tree', tree: true },
        { title: 'Missing', named: 'nowhere' },
      ]),
      { 'chap.old': 4 },
      { 'chap-tree': 2, other: 1 },
    );
    expect((await bookmarksOf(data)).map((bookmark) => bookmark.page)).toEqual([4, 2, null]);
  });

  it('collapses whitespace in titles', async () => {
    const data = await makePdf(2, [{ title: '  Part\n\tOne  ', page: 0 }]);
    expect((await bookmarksOf(data))[0]?.title).toBe('Part One');
  });

  it('survives an outline that loops back on itself', async () => {
    const data = await makePdf(3, [
      { title: 'A', page: 0 },
      { title: 'B', page: 1 },
    ]);
    const pdf = await PDFDocument.load(data);
    const outlines = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const first = outlines.get(PDFName.of('First')) as PDFRef;
    const last = pdf.context.lookup(outlines.get(PDFName.of('Last')), PDFDict);
    last.set(PDFName.of('Next'), first);
    last.set(PDFName.of('First'), first);
    expect((await readBookmarks(pdf)).map((bookmark) => bookmark.title)).toEqual(['A', 'B']);
  });
});

const marks = (...list: [string, number, number | null][]): Bookmark[] =>
  list.map(([title, depth, page]) => ({ title, depth, page }));

describe('planSections', () => {
  const sample = marks(
    ['Intro', 1, 1],
    ['Ch 1', 1, 3],
    ['1.1', 2, 3],
    ['1.2', 2, 5],
    ['End', 1, 8],
  );

  it('splits at top-level bookmarks, keeping the pages before the first', () => {
    expect(planSections(sample, 10, options())).toEqual([
      { title: 'Before first bookmark', first: 0, last: 0, front: true },
      { title: 'Intro', first: 1, last: 2, front: false },
      { title: 'Ch 1', first: 3, last: 7, front: false },
      { title: 'End', first: 8, last: 9, front: false },
    ]);
  });

  it('leaves out the front pages when asked', () => {
    expect(planSections(sample, 10, options({ front: false }))[0]?.title).toBe('Intro');
  });

  it('adds nested bookmarks at level 2; the first bookmark on a page names it', () => {
    const sections = planSections(sample, 10, options({ level: 2, front: false }));
    expect(sections.map((section) => [section.title, section.first, section.last])).toEqual([
      ['Intro', 1, 2],
      ['Ch 1', 3, 4],
      ['1.2', 5, 7],
      ['End', 8, 9],
    ]);
  });

  it('puts bookmarks in page order and ignores those pointing nowhere', () => {
    const sections = planSections(
      marks(['Late', 1, 6], ['Web', 1, null], ['Early', 1, 0], ['Past end', 1, 40]),
      8,
      options(),
    );
    expect(sections.map((section) => [section.title, section.first, section.last])).toEqual([
      ['Early', 0, 5],
      ['Late', 6, 7],
    ]);
  });

  it('every page lands in exactly one file when front pages are kept', () => {
    for (let pageCount = 1; pageCount <= 12; pageCount += 1) {
      const list = marks(['a', 1, pageCount - 1], ['b', 1, Math.floor(pageCount / 2)]);
      const pages = planSections(list, pageCount, options()).flatMap((section) =>
        Array.from({ length: section.last - section.first + 1 }, (_, i) => section.first + i),
      );
      expect(pages).toEqual(Array.from({ length: pageCount }, (_, i) => i));
    }
  });

  it('refuses a PDF without bookmarks, or with none that point at a page', () => {
    expect(() => planSections([], 3, options())).toThrow('This PDF has no bookmarks.');
    expect(() => planSections(marks(['Web', 1, null]), 3, options())).toThrow(
      'None of this PDF’s bookmarks point to one of its pages.',
    );
  });

  it('refuses a level that is not a whole number from 1 to 9', () => {
    for (const level of [0, 10, 1.5, Number.NaN]) {
      expect(() => planSections(sample, 10, options({ level }))).toThrow(
        'The bookmark level must be a whole number from 1 to 9.',
      );
    }
  });
});

describe('file names', () => {
  it('cleans characters no file system accepts', () => {
    expect(safeTitle('Q1/Q2: "Results" <draft>?')).toBe('Q1 Q2 Results draft');
    expect(safeTitle('..hidden..')).toBe('hidden');
    expect(safeTitle('tab\there\u0000')).toBe('tab here');
    expect(safeTitle('   ')).toBe('Untitled');
    expect(safeTitle('第一章 概要 🙂')).toBe('第一章 概要 🙂');
  });

  it('drops invisible direction and zero-width marks that would disguise a file name', () => {
    expect(safeTitle('Invoice\u202Efdp.exe')).toBe('Invoicefdp.exe');
    expect(safeTitle('\u200B\u2066Report\u2069\uFEFF')).toBe('Report');
    expect(safeTitle('سلام\u200F')).toBe('سلام');
  });

  it('keeps at most 80 characters without splitting an emoji', () => {
    const title = safeTitle('🙂'.repeat(100));
    expect(Array.from(title)).toHaveLength(80);
    expect(title.endsWith('🙂')).toBe(true);
  });

  it('numbers files in order, with the front pages as 00', () => {
    const sections = planSections(marks(['A', 1, 2], ['B', 1, 4]), 6, options());
    expect(sectionFileNames(sections)).toEqual([
      '00 Before first bookmark.pdf',
      '01 A.pdf',
      '02 B.pdf',
    ]);
    expect(sectionFileNames(sections.slice(1))).toEqual(['01 A.pdf', '02 B.pdf']);
  });

  it('pads to three digits past 99 files', () => {
    const list = Array.from({ length: 120 }, (_, i) => ({ title: `S${i}`, depth: 1, page: i }));
    const names = sectionFileNames(planSections(list, 120, options()));
    expect(names[0]).toBe('001 S0.pdf');
    expect(names[119]).toBe('120 S119.pdf');
  });
});

describe('splitByBookmarks', () => {
  it('writes one PDF per section with the right pages, titled after the bookmark', async () => {
    const files = await splitByBookmarks(await makePdf(10, book), options());
    expect(files.map((file) => [file.name, file.pages])).toEqual([
      ['00 Before first bookmark.pdf', 1],
      ['01 Introduction.pdf', 2],
      ['02 Chapter 1 Ünïcode 🙂.pdf', 5],
      ['03 Appendix.pdf', 2],
    ]);
    expect(await widths(files[2]!.data)).toEqual([103, 104, 105, 106, 107]);
    expect((await PDFDocument.load(files[1]!.data)).getTitle()).toBe('Introduction');
  });

  it('splits at nested bookmarks on request', async () => {
    const files = await splitByBookmarks(await makePdf(10, book), options({ level: 2 }));
    expect(files.map((file) => file.pages)).toEqual([1, 2, 2, 3, 2]);
  });

  it('reports progress and stops when cancelled', async () => {
    const data = await makePdf(10, book);
    const seen: number[] = [];
    await splitByBookmarks(data, options(), { onProgress: (done) => seen.push(done) });
    expect(seen).toEqual([0, 1, 2, 3]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      splitByBookmarks(data, options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses a PDF without bookmarks, and a file that is not a PDF', async () => {
    await expect(splitByBookmarks(await makePdf(2, []), options())).rejects.toThrow(
      'This PDF has no bookmarks.',
    );
    await expect(splitByBookmarks(new Uint8Array([1, 2, 3]), options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('summarizes pages and top-level bookmarks', async () => {
    expect(await summarize(await makePdf(10, book))).toEqual({ pages: 10, topLevel: 3 });
  });
});
