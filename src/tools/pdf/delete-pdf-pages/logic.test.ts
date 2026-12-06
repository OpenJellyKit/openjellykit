import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  addSource,
  emptyPages,
  planPages,
  removeEntries,
  restoreAll,
  selectTyped,
  toggleRemoved,
  writeDocuments,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { countMarked, deletionNote, deletionPlan } from './logic';

// pdf.js needs a browser for its worker; only encrypted files reach it.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const file = (pages: number): PageList => addSource(emptyPages(), 'a', pages);

/** Marks the pages a person typed, as the tool does: by their number in the file. */
const markTyped = (list: PageList, typed: string): PageList =>
  removeEntries(list, selectTyped(list, typed, 'original').selected);

const kept = (list: PageList): number[] =>
  deletionPlan(list, 'a.pdf').files[0]?.pages.map((page) => page.pageIndex) ?? [];

function refusal(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return error as ToolError;
  }
  throw new Error('expected a ToolError');
}

describe('countMarked and deletionNote', () => {
  it('counts what goes and what stays', () => {
    expect(countMarked(file(5))).toEqual({ deleted: 0, kept: 5 });
    expect(countMarked(removeEntries(file(5), ['p1', 'p4']))).toEqual({ deleted: 2, kept: 3 });
  });

  it('says nothing until a page is marked, then says how many', () => {
    expect(deletionNote(file(5))).toBeUndefined();
    expect(deletionNote(removeEntries(file(5), ['p0']))).toBe('1 page will be deleted, 4 kept.');
    expect(deletionNote(removeEntries(file(5), ['p0', 'p1', 'p2']))).toBe(
      '3 pages will be deleted, 2 kept.',
    );
  });
});

describe('deletionPlan', () => {
  it('keeps the unmarked pages in the order of the file', () => {
    const plan = deletionPlan(removeEntries(file(6), ['p4', 'p1']), 'Report.PDF');
    expect(plan.files).toHaveLength(1);
    expect(plan.files[0]?.name).toBe('Report-pages-deleted.pdf');
    expect(plan.files[0]?.pages.map((page) => page.pageIndex)).toEqual([0, 2, 3, 5]);
  });

  it('follows a mark that was taken back', () => {
    let list = removeEntries(file(4), ['p0', 'p3']);
    list = toggleRemoved(list, ['p3']);
    expect(kept(list)).toEqual([1, 2, 3]);
  });

  it('marks typed pages by their number in the file, however many are already marked', () => {
    let list = removeEntries(file(8), ['p0', 'p1']);
    // "3" still means the third page of the file, not the third one left.
    list = markTyped(list, '3, 7-');
    expect(kept(list)).toEqual([3, 4, 5]);
    expect(kept(markTyped(file(6), 'even'))).toEqual([0, 2, 4]);
  });

  it('refuses when nothing is marked', () => {
    const failure = refusal(() => deletionPlan(file(3), 'a.pdf'));
    expect(failure.message).toBe('No page is marked for deletion yet.');
    expect(failure.detail).toBe('Tap the pages to delete, or type their numbers above the grid.');
    const takenBack = restoreAll(removeEntries(file(3), ['p0']));
    expect(refusal(() => deletionPlan(takenBack, 'a.pdf')).message).toBe(
      'No page is marked for deletion yet.',
    );
  });

  it('refuses when every page is marked', () => {
    const failure = refusal(() => deletionPlan(markTyped(file(3), 'all'), 'a.pdf'));
    expect(failure.message).toBe('Every page is marked for deletion.');
    expect(failure.detail).toBe('A PDF needs at least one page. Tap a page to keep it.');
    expect(refusal(() => deletionPlan(removeEntries(file(1), ['p0']), 'a.pdf')).message).toBe(
      'Every page is marked for deletion.',
    );
  });

  it('names the file after the original, whatever it was called', () => {
    const list = removeEntries(file(2), ['p0']);
    expect(deletionPlan(list, 'scan').files[0]?.name).toBe('scan-pages-deleted.pdf');
    expect(deletionPlan(list, 'été 2026 — 履歴書.pdf').files[0]?.name).toBe(
      'été 2026 — 履歴書-pages-deleted.pdf',
    );
    expect(deletionPlan(list, '.pdf').files[0]?.name).toBe('document-pages-deleted.pdf');
  });

  it('writes a PDF that holds exactly the pages that were kept', async () => {
    const pdf = await PDFDocument.create();
    for (let page = 1; page <= 6; page += 1) pdf.addPage([page * 10, 100]);
    const plan = deletionPlan(markTyped(file(6), '1, 3-4'), 'a.pdf');
    const [written] = await writeDocuments(
      [{ id: 'a', data: await pdf.save() }],
      plan.files.map((entry) => planPages(entry.pages)),
    );
    const widths = (await PDFDocument.load(written!)).getPages().map((page) => page.getWidth());
    expect(widths).toEqual([20, 50, 60]);
  });

  it('handles a thousand pages with every other one marked', () => {
    const plan = deletionPlan(markTyped(file(1000), 'odd'), 'big.pdf');
    expect(plan.files[0]?.pages).toHaveLength(500);
    expect(plan.files[0]?.pages[0]?.pageIndex).toBe(1);
  });
});
