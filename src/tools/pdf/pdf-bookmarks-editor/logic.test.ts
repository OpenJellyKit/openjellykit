import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  type PDFNumber,
  type PDFRef,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildTree,
  canIndent,
  canMoveDown,
  canMoveUp,
  canOutdent,
  entryProblem,
  indent,
  insertAfter,
  MAX_BOOKMARKS,
  moveDown,
  moveUp,
  outdent,
  outlineChanged,
  outputName,
  readOutline,
  removeEntry,
  writeOutline,
  type Entry,
} from './logic';

function entry(
  title: string,
  depth: number,
  page: number | null = 1,
  extra: Partial<Entry> = {},
): Entry {
  return {
    key: title.length * 1000 + depth,
    source: null,
    title,
    page,
    depth,
    open: false,
    ...extra,
  };
}

async function blank(pages: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) pdf.addPage([600, 800]);
  return pdf.save({ addDefaultPage: false });
}

const titles = (list: Entry[]) => list.map((item) => `${'>'.repeat(item.depth)}${item.title}`);

/**
 * A PDF whose outline is written by hand: a page target by reference, one by
 * named destination, one opening a web address, one with a zoom, and an item
 * with a colour.
 */
async function handMade(options: { loop?: boolean } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const pages = [pdf.addPage([600, 800]), pdf.addPage([600, 800]), pdf.addPage([600, 800])];
  const context = pdf.context;
  const rootRef = context.nextRef();
  const refs = [context.nextRef(), context.nextRef(), context.nextRef(), context.nextRef()];
  const [a, b, c, d] = refs as [PDFRef, PDFRef, PDFRef, PDFRef];
  const names = context.obj({
    Dests: context.obj({
      Names: [PDFHexString.fromText('chapter-two'), context.obj([pages[1]!.ref, 'Fit'])],
    }),
  });
  pdf.catalog.set(PDFName.of('Names'), names);
  context.assign(
    a,
    context.obj({
      Title: PDFHexString.fromText('Introduction'),
      Parent: rootRef,
      Next: b,
      Dest: context.obj([pages[0]!.ref, 'XYZ', 0, 700, 2]),
      C: [1, 0, 0],
    }),
  );
  context.assign(
    b,
    context.obj({
      Title: PDFHexString.fromText('Chapter 2 — Café'),
      Parent: rootRef,
      Prev: a,
      Next: c,
      First: d,
      Last: d,
      Count: 1,
      A: context.obj({ S: 'GoTo', D: PDFHexString.fromText('chapter-two') }),
    }),
  );
  context.assign(
    d,
    context.obj({
      Title: PDFHexString.fromText('Section\n2.1'),
      Parent: b,
      Dest: context.obj([2, 'Fit']),
      ...(options.loop ? { Next: a } : {}),
    }),
  );
  context.assign(
    c,
    context.obj({
      Title: PDFHexString.fromText('Website'),
      Parent: rootRef,
      Prev: b,
      A: context.obj({ S: 'URI', URI: PDFHexString.fromText('https://example.org/') }),
    }),
  );
  context.assign(rootRef, context.obj({ Type: 'Outlines', First: a, Last: c, Count: 4 }));
  pdf.catalog.set(PDFName.of('Outlines'), rootRef);
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  return pdf.save();
}

describe('readOutline', () => {
  it('reads titles, levels, pages and other targets', async () => {
    const outline = await readOutline(await handMade());
    expect(outline.pageCount).toBe(3);
    expect(outline.showPanel).toBe(true);
    expect(outline.truncated).toBe(false);
    expect(
      outline.entries.map(({ title, page, depth, open }) => ({ title, page, depth, open })),
    ).toEqual([
      { title: 'Introduction', page: 1, depth: 0, open: false },
      { title: 'Chapter 2 — Café', page: 2, depth: 0, open: true },
      { title: 'Section 2.1', page: 3, depth: 1, open: false },
      { title: 'Website', page: null, depth: 0, open: false },
    ]);
  });

  it('reads each item once when the outline loops', async () => {
    const outline = await readOutline(await handMade({ loop: true }));
    expect(outline.entries).toHaveLength(4);
    expect(outline.truncated).toBe(true);
  });

  it('gives an empty list for a PDF without bookmarks', async () => {
    const outline = await readOutline(await blank(2));
    expect(outline).toEqual({ entries: [], pageCount: 2, showPanel: false, truncated: false });
  });

  it('refuses what is not a PDF, and encrypted files', async () => {
    await expect(readOutline(new TextEncoder().encode('nope'))).rejects.toThrow(
      'This file could not be read as a PDF.',
    );
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.context.trailerInfo.Encrypt = pdf.context.register(pdf.context.obj({ Filter: 'Standard' }));
    await expect(readOutline(await pdf.save())).rejects.toThrow('This PDF is encrypted.');
  });
});

describe('writeOutline', () => {
  it('writes a nested outline that reads back the same', async () => {
    const entries = [
      entry('Cover', 0, 1),
      entry('Part one', 0, 2, { open: true }),
      entry('Chapter 1 — 日本 😀', 1, 2),
      entry('Chapter 2', 1, 3, { open: true }),
      entry('Notes', 2, 3),
      entry('Part two', 0, 4),
      entry('Chapter 3', 1, 4),
    ];
    const bytes = await writeOutline(await blank(4), entries, { showPanel: true });
    const outline = await readOutline(bytes);
    expect(outline.showPanel).toBe(true);
    expect(
      outline.entries.map(({ title, page, depth, open }) => ({ title, page, depth, open })),
    ).toEqual(entries.map(({ title, page, depth, open }) => ({ title, page, depth, open })));

    // Counts follow the specification: visible descendants, negative when closed.
    const pdf = await PDFDocument.load(bytes);
    const root = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    expect((root.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(6);
    const first = root.lookup(PDFName.of('First'), PDFDict);
    const partOne = first.lookup(PDFName.of('Next'), PDFDict);
    expect((partOne.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(3);
    const partTwo = partOne.lookup(PDFName.of('Next'), PDFDict);
    expect((partTwo.lookup(PDFName.of('Count')) as PDFNumber).asNumber()).toBe(-1);
    expect(partTwo.lookup(PDFName.of('Next'))).toBeUndefined();
    const dest = partTwo.lookup(PDFName.of('Dest'), PDFArray);
    expect(dest.get(0)).toBe(pdf.getPage(3).ref);
    expect(dest.get(1)).toBe(PDFName.of('XYZ'));
  });

  it('keeps targets it was not asked to change, and drops deleted titles', async () => {
    const original = await handMade();
    const outline = await readOutline(original);
    const [intro, chapter, , website] = outline.entries as [Entry, Entry, Entry, Entry];
    const edited = [
      { ...website, title: 'Our site' },
      { ...intro },
      { ...chapter, page: 3, open: false },
    ];
    const bytes = await writeOutline(original, edited, { showPanel: false });
    const reread = await readOutline(bytes);
    expect(reread.showPanel).toBe(false);
    expect(reread.entries.map(({ title, page, depth }) => ({ title, page, depth }))).toEqual([
      { title: 'Our site', page: null, depth: 0 },
      { title: 'Introduction', page: 1, depth: 0 },
      { title: 'Chapter 2 — Café', page: 3, depth: 0 },
    ]);
    const pdf = await PDFDocument.load(bytes);
    const root = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const site = root.lookup(PDFName.of('First'), PDFDict);
    const action = site.lookup(PDFName.of('A'), PDFDict);
    expect(action.lookup(PDFName.of('URI'))?.toString()).toContain('FEFF');
    const introItem = site.lookup(PDFName.of('Next'), PDFDict);
    // The original zoom of 2 survives, and so does the colour.
    expect(introItem.lookup(PDFName.of('Dest'), PDFArray).toString()).toContain('2');
    expect(introItem.lookup(PDFName.of('C'))).toBeInstanceOf(PDFArray);
    // The deleted bookmark is gone from the file, not just from the outline.
    const sectionHex = PDFHexString.fromText('Section\n2.1').toString();
    const objects = pdf.context.enumerateIndirectObjects().map(([, object]) => object.toString());
    expect(objects.some((object) => object.includes(sectionHex))).toBe(false);
    const before = (await PDFDocument.load(original)).context.enumerateIndirectObjects();
    expect(before.some(([, object]) => object.toString().includes(sectionHex))).toBe(true);
  });

  it('removes the outline when every bookmark is deleted', async () => {
    const bytes = await writeOutline(await handMade(), [], { showPanel: true });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.catalog.get(PDFName.of('Outlines'))).toBeUndefined();
    expect(pdf.catalog.get(PDFName.of('PageMode'))).toBeUndefined();
  });

  it('refuses entries that cannot be saved', async () => {
    const pdf = await blank(2);
    await expect(writeOutline(pdf, [entry('  ', 0)], { showPanel: true })).rejects.toThrow(
      'Give this bookmark a title.',
    );
    await expect(writeOutline(pdf, [entry('Far', 0, 3)], { showPanel: true })).rejects.toThrow(
      'Choose a page from 1 to 2.',
    );
    await expect(writeOutline(pdf, [entry('New', 0, null)], { showPanel: true })).rejects.toThrow(
      ToolError,
    );
    await expect(
      writeOutline(await blank(0), [entry('A', 0)], { showPanel: true }),
    ).rejects.toThrow('This PDF has no pages for a bookmark to point at.');
    const many = Array.from({ length: MAX_BOOKMARKS + 1 }, (_, index) => entry(`B${index}`, 0));
    await expect(writeOutline(pdf, many, { showPanel: true })).rejects.toThrow('up to 10,000');
  });

  it('writes a thousand bookmarks', async () => {
    const entries = Array.from({ length: 1000 }, (_, index) =>
      entry(`Item ${index}`, index % 3, (index % 5) + 1),
    );
    const outline = await readOutline(
      await writeOutline(await blank(5), entries, { showPanel: false }),
    );
    expect(outline.entries).toHaveLength(1000);
    expect(outline.entries[999]?.title).toBe('Item 999');
  });
});

describe('entryProblem', () => {
  it('names the input at fault', () => {
    expect(entryProblem(entry('Fine', 0, 1), 1)).toBeNull();
    expect(entryProblem(entry('', 0, 1), 1)).toEqual({
      on: 'title',
      message: 'Give this bookmark a title.',
    });
    expect(entryProblem(entry('x'.repeat(1001), 0, 1), 1)?.on).toBe('title');
    expect(entryProblem(entry('😀'.repeat(1000), 0, 1), 1)).toBeNull();
    expect(entryProblem(entry('A', 0, 0), 3)?.message).toBe('Choose a page from 1 to 3.');
    expect(entryProblem(entry('A', 0, 1.5), 3)?.on).toBe('page');
    expect(entryProblem(entry('A', 0, null, { source: 2 }), 3)).toBeNull();
    expect(entryProblem(entry('A', 0, null), 3)?.on).toBe('page');
  });
});

describe('editing the list', () => {
  const list = [
    entry('A', 0),
    entry('A1', 1),
    entry('A2', 1),
    entry('A2a', 2),
    entry('B', 0),
    entry('C', 0),
  ];

  it('moves an entry with its nested entries among its siblings', () => {
    expect(titles(moveDown(list, 0))).toEqual(['B', 'A', '>A1', '>A2', '>>A2a', 'C']);
    expect(titles(moveUp(list, 4))).toEqual(['B', 'A', '>A1', '>A2', '>>A2a', 'C']);
    expect(titles(moveUp(list, 2))).toEqual(['A', '>A2', '>>A2a', '>A1', 'B', 'C']);
    expect(titles(moveDown(list, 2))).toEqual(titles(list));
    expect(canMoveUp(list, 0)).toBe(false);
    expect(canMoveUp(list, 1)).toBe(false);
    expect(canMoveDown(list, 5)).toBe(false);
    expect(canMoveDown(list, 2)).toBe(false);
    expect(canMoveDown(list, 1)).toBe(true);
  });

  it('nests under the sibling above, and moves out after the parent', () => {
    expect(titles(indent(list, 4))).toEqual(['A', '>A1', '>A2', '>>A2a', '>B', 'C']);
    expect(titles(indent(list, 2))).toEqual(['A', '>A1', '>>A2', '>>>A2a', 'B', 'C']);
    expect(canIndent(list, 0)).toBe(false);
    expect(canIndent(list, 1)).toBe(false);
    expect(titles(outdent(list, 1))).toEqual(['A', '>A2', '>>A2a', 'A1', 'B', 'C']);
    expect(titles(outdent(list, 3))).toEqual(['A', '>A1', '>A2', '>A2a', 'B', 'C']);
    expect(canOutdent(list, 0)).toBe(false);
    expect(titles(outdent(list, 0))).toEqual(titles(list));
  });

  it('removes an entry with its nested entries, and inserts after a subtree', () => {
    expect(titles(removeEntry(list, 0))).toEqual(['B', 'C']);
    expect(titles(removeEntry(list, 5))).toEqual(['A', '>A1', '>A2', '>>A2a', 'B']);
    expect(titles(insertAfter(list, 2, entry('N', 5)))).toEqual([
      'A',
      '>A1',
      '>A2',
      '>>A2a',
      '>N',
      'B',
      'C',
    ]);
    expect(titles(insertAfter([], -1, entry('First', 3)))).toEqual(['First']);
  });

  it('builds a tree, reading a skipped level as one level', () => {
    const tree = buildTree([entry('A', 0), entry('Deep', 3), entry('B', 0)]);
    expect(tree.map((node) => node.entry.title)).toEqual(['A', 'B']);
    expect(tree[0]?.children[0]?.entry.title).toBe('Deep');
    expect(buildTree([entry('Starts deep', 2)])[0]?.entry.title).toBe('Starts deep');
  });

  it('notices changes', async () => {
    const outline = await readOutline(await handMade());
    expect(outlineChanged(outline, outline.entries, true)).toBe(false);
    expect(outlineChanged(outline, outline.entries, false)).toBe(true);
    expect(outlineChanged(outline, moveDown(outline.entries, 0), true)).toBe(true);
    const empty = { entries: [], pageCount: 1, showPanel: false, truncated: false };
    expect(outlineChanged(empty, [], true)).toBe(false);
  });
});

describe('outputName', () => {
  it('marks the copy', () => {
    expect(outputName('Guide.pdf')).toBe('Guide-bookmarks.pdf');
    expect(outputName('guide')).toBe('guide-bookmarks.pdf');
    expect(outputName('')).toBe('document-bookmarks.pdf');
  });
});
