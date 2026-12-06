import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  addSource,
  commit,
  createHistory,
  emptyPages,
  moveBefore,
  moveEntries,
  parsePageRanges,
  planPages,
  reverseEntries,
  sortToOriginal,
  undo,
  writeDocuments,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { orderGroups, orderNote, reorderPlan } from './logic';

// pdf.js needs a browser for its worker; only encrypted files reach it.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const file = (pages: number): PageList => addSource(emptyPages(), 'a', pages);

const order = (list: PageList): number[] =>
  reorderPlan(list, 'a.pdf').files[0]?.pages.map((page) => page.pageIndex + 1) ?? [];

function refusal(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return error as ToolError;
  }
  throw new Error('expected a ToolError');
}

describe('orderGroups', () => {
  it('writes runs as ranges, upwards or downwards', () => {
    expect(orderGroups([5, 1, 2, 3, 4, 9, 8, 7])).toEqual(['5', '1-4', '9-7']);
    expect(orderGroups([1, 2, 3])).toEqual(['1-3']);
    expect(orderGroups([3, 2, 1])).toEqual(['3-1']);
    expect(orderGroups([2, 1])).toEqual(['2-1']);
  });

  it('keeps single pages single', () => {
    expect(orderGroups([4])).toEqual(['4']);
    expect(orderGroups([1, 3, 5])).toEqual(['1', '3', '5']);
    expect(orderGroups([])).toEqual([]);
  });

  it('does not join a page that repeats or a run that turns round', () => {
    expect(orderGroups([1, 1, 2])).toEqual(['1', '1-2']);
    expect(orderGroups([1, 2, 3, 2, 1])).toEqual(['1-3', '2-1']);
  });

  it('gives a list the range tools read back as the same order', () => {
    const orders = [
      [5, 1, 2, 3, 4, 9, 8, 7, 6],
      [9, 8, 7, 6, 5, 4, 3, 2, 1],
      [2, 1, 4, 3, 6, 5, 8, 7, 9],
      [1, 9, 2, 8, 3, 7, 4, 6, 5],
    ];
    for (const numbers of orders) {
      const typed = orderGroups(numbers).join(', ');
      expect(
        parsePageRanges(typed, 9, { allowDescending: true }).map((index) => index + 1),
      ).toEqual(numbers);
    }
  });
});

describe('orderNote', () => {
  it('says nothing while the order is the file’s own', () => {
    expect(orderNote(file(4))).toBeUndefined();
    expect(orderNote(sortToOriginal(reverseEntries(file(4))))).toBeUndefined();
  });

  it('spells out a short new order', () => {
    expect(orderNote(moveEntries(file(6), ['p4'], 0))).toBe('New order: 5, 1-4, 6');
    expect(orderNote(reverseEntries(file(12)))).toBe('New order: 12-1');
  });

  it('sums up a long one', () => {
    // 2 1 4 3 6 5 … is ten groups in twenty pages.
    let list = file(20);
    for (let page = 0; page < 20; page += 2) list = moveEntries(list, [`p${page}`], page + 1);
    expect(orderNote(list)).toBe(
      'New order: 2-1, 4-3, 6-5, 8-7, 10-9, 12-11, 14-13, 16-15, and so on through 20 pages',
    );
  });
});

describe('reorderPlan', () => {
  it('writes the pages in the order shown', () => {
    const list = moveBefore(file(5), ['p3', 'p4'], 'p0');
    const plan = reorderPlan(list, 'Minutes.pdf');
    expect(plan.files[0]?.name).toBe('Minutes-reordered.pdf');
    expect(order(list)).toEqual([4, 5, 1, 2, 3]);
  });

  it('refuses while nothing has moved, and after everything was moved back', () => {
    const failure = refusal(() => reorderPlan(file(3), 'a.pdf'));
    expect(failure.message).toBe('The pages are still in their original order.');
    expect(failure.detail).toBe(
      'Drag a page to a new place, or pick it up with Enter and move it with the arrow keys.',
    );
    const there = moveEntries(file(3), ['p0'], 2);
    expect(refusal(() => reorderPlan(moveEntries(there, ['p0'], 0), 'a.pdf')).message).toBe(
      'The pages are still in their original order.',
    );
    expect(refusal(() => reorderPlan(file(1), 'a.pdf')).message).toBe(
      'The pages are still in their original order.',
    );
  });

  it('follows undo', () => {
    let history = createHistory(file(4));
    history = commit(history, reverseEntries(history.present));
    history = commit(history, moveEntries(history.present, ['p0'], 0));
    expect(order(history.present)).toEqual([1, 4, 3, 2]);
    history = undo(history);
    expect(order(history.present)).toEqual([4, 3, 2, 1]);
    expect(() => reorderPlan(undo(history).present, 'a.pdf')).toThrow(ToolError);
  });

  it('writes a PDF whose pages are in the new order, each as it was', async () => {
    const pdf = await PDFDocument.create();
    for (let page = 1; page <= 5; page += 1) pdf.addPage([page * 10, 100 + page]);
    const plan = reorderPlan(moveEntries(reverseEntries(file(5)), ['p2'], 0), 'a.pdf');
    const [written] = await writeDocuments(
      [{ id: 'a', data: await pdf.save() }],
      plan.files.map((entry) => planPages(entry.pages)),
    );
    const sizes = (await PDFDocument.load(written!))
      .getPages()
      .map((page) => [page.getWidth(), page.getHeight()]);
    expect(sizes).toEqual([
      [30, 103],
      [50, 105],
      [40, 104],
      [20, 102],
      [10, 101],
    ]);
  });

  it('keeps every page exactly once through a thousand moves', () => {
    let list = file(200);
    // A fixed shuffle: each step moves one page to a place derived from the step.
    for (let step = 0; step < 1000; step += 1) {
      list = moveEntries(list, [`p${(step * 37) % 200}`], (step * 91) % 200);
    }
    const numbers = order(list);
    expect(numbers).toHaveLength(200);
    expect([...numbers].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 200 }, (_, index) => index + 1),
    );
  });
});
