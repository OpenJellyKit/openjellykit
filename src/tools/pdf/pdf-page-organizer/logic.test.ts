import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  addSource,
  describePdf,
  duplicateEntries,
  emptyPages,
  insertBlank,
  moveBefore,
  moveEntries,
  planPages,
  removeEntries,
  restoreAll,
  selectAll,
  toggleSplit,
  turnEntries,
  writeDocuments,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { organizerPlan, partCount, planNote } from './logic';

// pdf.js needs a browser for its worker; only encrypted files reach it.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const NAMES = new Map([
  ['a', 'Report.pdf'],
  ['b', 'Annex.pdf'],
]);

const one = (pages: number): PageList => addSource(emptyPages(), 'a', pages);
const two = (first: number, second: number): PageList => addSource(one(first), 'b', second);

/** The plan as "name: a1 a2 b1 *", one line per file. */
const show = (list: PageList): string[] =>
  organizerPlan(list, NAMES).files.map(
    (file) =>
      `${file.name}: ${file.pages
        .map((page) => (page.source === null ? '*' : `${page.source}${page.pageIndex + 1}`))
        .join(' ')}`,
  );

function refusal(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return error as ToolError;
  }
  throw new Error('expected a ToolError');
}

/** A PDF where page n is n * 10 points wide. */
async function makePdf(pageCount: number, height: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, height]);
  return pdf.save();
}

describe('organizerPlan, one PDF', () => {
  it('writes the kept pages in the order shown', () => {
    let list = moveEntries(one(4), ['p3'], 0);
    list = removeEntries(list, ['p1']);
    expect(show(list)).toEqual(['Report-organized.pdf: a4 a1 a3']);
    expect(organizerPlan(list, NAMES).zipName).toBeUndefined();
  });

  it('joins pages of several files, across the files', () => {
    const list = moveBefore(two(2, 2), ['p3'], 'p1');
    expect(show(list)).toEqual(['Report-organized.pdf: a1 b2 a2 b1']);
  });

  it('takes two files as they are: that is a merge', () => {
    expect(show(two(1, 2))).toEqual(['Report-organized.pdf: a1 b1 b2']);
  });

  it('includes copies and blank pages', () => {
    let list = duplicateEntries(one(2), ['p0']);
    list = insertBlank(list, null, { width: 100, height: 100 });
    expect(show(list)).toEqual(['Report-organized.pdf: a1 a1 a2 *']);
  });

  it('is named after the file of the first kept page', () => {
    let list = moveBefore(two(2, 2), ['p2', 'p3'], 'p0');
    expect(show(list)[0]).toBe('Annex-organized.pdf: b1 b2 a1 a2');
    list = insertBlank(list, 'p2', { width: 100, height: 100 });
    expect(show(list)[0]).toBe('Annex-organized.pdf: * b1 b2 a1 a2');
    expect(show(removeEntries(two(1, 1), ['p0']))).toEqual(['Annex-organized.pdf: b1']);
  });

  it('copes with a file whose name it was not told', () => {
    const list = turnEntries(addSource(emptyPages(), 'zz', 1), ['p0']);
    expect(organizerPlan(list, NAMES).files[0]?.name).toBe('document-organized.pdf');
  });
});

describe('organizerPlan, split into parts', () => {
  it('makes one PDF per part and names the ZIP', () => {
    const list = toggleSplit(one(5), ['p2', 'p4']);
    expect(show(list)).toEqual([
      'Report-part-01.pdf: a1 a2',
      'Report-part-02.pdf: a3 a4',
      'Report-part-03.pdf: a5',
    ]);
    expect(organizerPlan(list, NAMES).zipName).toBe('Report-parts.zip');
  });

  it('splits across files and after a reorder', () => {
    let list = moveBefore(two(2, 2), ['p3'], 'p0');
    list = toggleSplit(list, ['p2']);
    expect(show(list)).toEqual(['Annex-part-01.pdf: b2 a1 a2', 'Annex-part-02.pdf: b1']);
  });

  it('closes up when the page that starts a part is deleted', () => {
    const list = removeEntries(toggleSplit(one(4), ['p2']), ['p2']);
    expect(show(list)).toEqual(['Report-organized.pdf: a1 a2 a4']);
  });

  it('pads part numbers so a hundred parts sort', () => {
    let list = one(100);
    list = toggleSplit(
      list,
      list.pages.map((page) => page.id),
    );
    const files = organizerPlan(list, NAMES).files;
    expect(files).toHaveLength(100);
    expect(files[0]?.name).toBe('Report-part-001.pdf');
    expect(files[99]?.name).toBe('Report-part-100.pdf');
  });
});

describe('organizerPlan, refusals', () => {
  it('refuses when no page is left', () => {
    const failure = refusal(() => organizerPlan(removeEntries(one(2), ['p0', 'p1']), NAMES));
    expect(failure.message).toBe('There are no pages left to save.');
    expect(failure.detail).toBe('Restore a deleted page, or add another PDF.');
    expect(refusal(() => organizerPlan(emptyPages(), NAMES)).message).toBe(
      'There are no pages left to save.',
    );
  });

  it('refuses a single file that is exactly as it was opened', () => {
    const failure = refusal(() => organizerPlan(one(3), NAMES));
    expect(failure.message).toBe('Nothing has changed yet.');
    expect(failure.detail).toBe(
      'Move, rotate, delete or add a page first: saving now would give the file you started with.',
    );
    // Selecting pages changes nothing, and neither does a change that was taken back.
    expect(() => organizerPlan(selectAll(one(3)), NAMES)).toThrow('Nothing has changed yet.');
    expect(() => organizerPlan(restoreAll(removeEntries(one(3), ['p1'])), NAMES)).toThrow(
      'Nothing has changed yet.',
    );
    expect(() =>
      organizerPlan(turnEntries(turnEntries(one(3), ['p1'], 180), ['p1'], 180), NAMES),
    ).toThrow('Nothing has changed yet.');
  });
});

describe('partCount and planNote', () => {
  it('counts the PDFs that will be made', () => {
    expect(partCount(one(3))).toBe(1);
    expect(partCount(toggleSplit(one(3), ['p1', 'p2']))).toBe(3);
    expect(partCount(emptyPages())).toBe(1);
  });

  it('says what will be written', () => {
    expect(planNote(one(1))).toBe('1 page in one PDF.');
    expect(planNote(removeEntries(two(3, 3), ['p0']))).toBe('5 pages in one PDF.');
    expect(planNote(toggleSplit(one(6), ['p3']))).toBe('6 pages in 2 PDFs, packed into a ZIP.');
    expect(planNote(removeEntries(one(1), ['p0']))).toBeUndefined();
  });
});

describe('what is written', () => {
  it('matches the grid: order, turns, deletions, copies, blank pages and parts', async () => {
    // a1 a2 a3 | b1 b2  ->  part 1: b2 a1@90 [blank]   part 2: a3 a3 b1@180
    let list = two(3, 2);
    list = moveBefore(list, ['p4'], 'p0');
    list = removeEntries(list, ['p1']);
    list = turnEntries(list, ['p0'], 90);
    list = turnEntries(list, ['p3'], 180);
    list = insertBlank(list, 'p2', { width: 77, height: 88 });
    list = duplicateEntries(list, ['p2']);
    list = toggleSplit(list, ['p2']);
    const plan = organizerPlan(list, NAMES);
    expect(plan.files.map((file) => file.name)).toEqual(['Annex-part-01.pdf', 'Annex-part-02.pdf']);
    const written = await writeDocuments(
      [
        { id: 'a', data: await makePdf(3, 100) },
        { id: 'b', data: await makePdf(2, 200) },
      ],
      plan.files.map((file) => planPages(file.pages)),
    );
    const facts = await Promise.all(
      written.map(async (data) =>
        describePdf(await PDFDocument.load(data)).pages.map(
          (page) => `${page.width}x${page.height}@${page.rotation}`,
        ),
      ),
    );
    expect(facts).toEqual([
      ['20x200@0', '10x100@90', '77x88@0'],
      ['30x100@0', '30x100@0', '10x200@180'],
    ]);
  });
});
