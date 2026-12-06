import { describe, expect, it } from 'vitest';
import {
  MAX_HISTORY,
  MAX_PAGE_SIDE,
  MIN_PAGE_SIDE,
  addSource,
  canRedo,
  canUndo,
  clearSplits,
  commit,
  createHistory,
  duplicateEntries,
  emptyPages,
  insertBlank,
  isChanged,
  isReordered,
  livePages,
  moveBefore,
  moveEntries,
  numberedPages,
  planPages,
  positions,
  purgeRemoved,
  redo,
  removeEntries,
  replacePresent,
  restoreAll,
  restoreEntries,
  reverseEntries,
  selectAll,
  selectNone,
  selectNumbers,
  selectOnly,
  selectParity,
  selectRangeTo,
  selectSource,
  selectedPages,
  sortToOriginal,
  splitParts,
  toggleRemoved,
  toggleSelected,
  toggleSplit,
  turnEntries,
  undo,
  type PageList,
} from './page-model';

/** One file "a" of `count` pages: ids p0, p1, …; page n has pageIndex n. */
const file = (count: number): PageList => addSource(emptyPages(), 'a', count);

/** The list as "a1 a2 b1", with ~ for deleted, * for a blank page and | before a split. */
const show = (list: PageList): string =>
  list.pages
    .map(
      (page) =>
        `${page.splitBefore ? '|' : ''}${page.removed ? '~' : ''}${
          page.source === null ? '*' : `${page.source}${page.pageIndex + 1}`
        }${page.rotation ? `@${page.rotation}` : ''}`,
    )
    .join(' ');

const chosen = (list: PageList): string[] => [...list.selected].sort();

describe('addSource', () => {
  it('lists the pages of each file in the order the files were added', () => {
    const list = addSource(file(2), 'b', 3);
    expect(show(list)).toBe('a1 a2 b1 b2 b3');
    expect(list.sources).toEqual(['a', 'b']);
    expect(new Set(list.pages.map((page) => page.id)).size).toBe(5);
  });

  it('ignores a file that is already there and a page count that is not one', () => {
    const list = file(2);
    expect(addSource(list, 'a', 5)).toBe(list);
    for (const count of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(addSource(list, 'b', count)).toBe(list);
    }
  });

  it('takes a thousand pages without repeating an id', () => {
    const list = file(1000);
    expect(list.pages).toHaveLength(1000);
    expect(new Set(list.pages.map((page) => page.id)).size).toBe(1000);
    expect(list.pages[999]?.pageIndex).toBe(999);
  });
});

describe('moveEntries and moveBefore', () => {
  it('moves one page to an index counted among the pages that stay', () => {
    expect(show(moveEntries(file(4), ['p0'], 2))).toBe('a2 a3 a1 a4');
    expect(show(moveEntries(file(4), ['p3'], 0))).toBe('a4 a1 a2 a3');
    expect(show(moveEntries(file(4), ['p1'], 3))).toBe('a1 a3 a4 a2');
  });

  it('moves several pages together, keeping their own order', () => {
    expect(show(moveEntries(file(5), ['p4', 'p0', 'p2'], 1))).toBe('a2 a1 a3 a5 a4');
    expect(show(moveEntries(file(5), new Set(['p1', 'p2']), 3))).toBe('a1 a4 a5 a2 a3');
  });

  it('clamps an index outside the list and reads a broken one as the start', () => {
    expect(show(moveEntries(file(3), ['p0'], 99))).toBe('a2 a3 a1');
    expect(show(moveEntries(file(3), ['p2'], -5))).toBe('a3 a1 a2');
    expect(show(moveEntries(file(3), ['p2'], Number.NaN))).toBe('a3 a1 a2');
    expect(show(moveEntries(file(3), ['p0'], 1.9))).toBe('a2 a1 a3');
  });

  it('returns the same list when nothing would change', () => {
    const list = file(3);
    expect(moveEntries(list, ['p1'], 1)).toBe(list);
    expect(moveEntries(list, [], 2)).toBe(list);
    expect(moveEntries(list, ['nope'], 0)).toBe(list);
    expect(moveEntries(list, ['p0', 'p1', 'p2'], 0)).toBe(list);
  });

  it('places pages before a named page, or at the end', () => {
    expect(show(moveBefore(file(4), ['p3'], 'p1'))).toBe('a1 a4 a2 a3');
    expect(show(moveBefore(file(4), ['p0'], null))).toBe('a2 a3 a4 a1');
    expect(show(moveBefore(file(4), ['p0', 'p2'], 'p3'))).toBe('a2 a1 a3 a4');
  });

  it('treats a target that is itself moving as the next page that is not', () => {
    expect(show(moveBefore(file(4), ['p1', 'p2'], 'p2'))).toBe('a1 a2 a3 a4');
    expect(show(moveBefore(file(4), ['p0', 'p3'], 'p3'))).toBe('a2 a3 a1 a4');
    expect(show(moveBefore(file(4), ['p0'], 'missing'))).toBe('a2 a3 a4 a1');
  });

  it('keeps the selection and every page through a move', () => {
    const list = toggleSelected(file(4), 'p2');
    const moved = moveEntries(list, ['p2'], 0);
    expect(chosen(moved)).toEqual(['p2']);
    expect(moved.pages.map((page) => page.id).sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
  });
});

describe('removing and restoring', () => {
  it('marks pages as deleted without taking them out of the list', () => {
    const list = removeEntries(file(4), ['p1', 'p3']);
    expect(show(list)).toBe('a1 ~a2 a3 ~a4');
    expect(livePages(list).map((page) => page.pageIndex)).toEqual([0, 2]);
  });

  it('brings pages back one at a time or all at once', () => {
    const list = removeEntries(file(4), ['p1', 'p3']);
    expect(show(restoreEntries(list, ['p3']))).toBe('a1 ~a2 a3 a4');
    expect(show(restoreAll(list))).toBe('a1 a2 a3 a4');
  });

  it('toggles: deletes while any is kept, restores when all are deleted', () => {
    const list = removeEntries(file(3), ['p0']);
    expect(show(toggleRemoved(list, ['p0', 'p1']))).toBe('~a1 ~a2 a3');
    expect(show(toggleRemoved(list, ['p0']))).toBe('a1 a2 a3');
  });

  it('returns the same list when nothing changes', () => {
    const list = removeEntries(file(3), ['p0']);
    expect(removeEntries(list, ['p0'])).toBe(list);
    expect(restoreEntries(list, ['p1'])).toBe(list);
    expect(restoreAll(file(2))).toEqual(file(2));
    expect(purgeRemoved(file(2))).toEqual(file(2));
  });

  it('numbers only the pages that are kept', () => {
    const list = removeEntries(file(4), ['p1']);
    expect([...positions(list)]).toEqual([
      ['p0', 1],
      ['p2', 2],
      ['p3', 3],
    ]);
  });

  it('purges deleted pages and forgets them in the selection', () => {
    let list = selectAll(file(3));
    list = { ...removeEntries(list, ['p1']), anchor: 'p1' };
    const purged = purgeRemoved(list);
    expect(show(purged)).toBe('a1 a3');
    expect(chosen(purged)).toEqual(['p0', 'p2']);
    expect(purged.anchor).toBeNull();
  });
});

describe('turnEntries', () => {
  it('turns by quarter circles and comes back round', () => {
    let list = file(2);
    list = turnEntries(list, ['p0']);
    expect(show(list)).toBe('a1@90 a2');
    list = turnEntries(list, ['p0'], 180);
    expect(show(list)).toBe('a1@270 a2');
    list = turnEntries(list, ['p0']);
    expect(show(list)).toBe('a1 a2');
  });

  it('turns anticlockwise and folds any multiple of 90', () => {
    expect(show(turnEntries(file(1), ['p0'], -90))).toBe('a1@270');
    expect(show(turnEntries(file(1), ['p0'], 450))).toBe('a1@90');
    expect(show(turnEntries(file(1), ['p0'], -810))).toBe('a1@270');
  });

  it('leaves the list alone for a full turn or no pages', () => {
    const list = file(2);
    expect(turnEntries(list, ['p0'], 360)).toBe(list);
    expect(turnEntries(list, [], 90)).toBe(list);
  });
});

describe('duplicateEntries', () => {
  it('puts each copy after its page and selects the copies', () => {
    const list = duplicateEntries(file(3), ['p0', 'p2']);
    expect(show(list)).toBe('a1 a1 a2 a3 a3');
    expect(new Set(list.pages.map((page) => page.id)).size).toBe(5);
    expect(selectedPages(list).map((page) => page.pageIndex)).toEqual([0, 2]);
    expect(list.selected.has('p0')).toBe(false);
  });

  it('copies the turn but not a deletion or a split mark', () => {
    let list = turnEntries(file(2), ['p1']);
    list = toggleSplit(removeEntries(list, ['p1']), ['p1']);
    expect(show(duplicateEntries(list, ['p1']))).toBe('a1 |~a2@90 a2@90');
  });

  it('does nothing for pages that are not there', () => {
    const list = file(2);
    expect(duplicateEntries(list, ['zz'])).toBe(list);
  });
});

describe('insertBlank', () => {
  it('adds a blank page before a page, or at the end, and selects it', () => {
    const letter = { width: 612, height: 792 };
    const middle = insertBlank(file(2), 'p1', letter);
    expect(show(middle)).toBe('a1 * a2');
    expect(middle.pages[1]?.blank).toEqual(letter);
    expect(chosen(middle)).toEqual([middle.pages[1]?.id]);
    expect(show(insertBlank(file(2), null, letter))).toBe('a1 a2 *');
    expect(show(insertBlank(file(2), 'missing', letter))).toBe('a1 a2 *');
    expect(show(insertBlank(emptyPages(), null, letter))).toBe('*');
  });

  it('keeps a hostile size within what a PDF page can be', () => {
    const size = (width: number, height: number) =>
      insertBlank(file(1), null, { width, height }).pages[1]?.blank;
    expect(size(0, -4)).toEqual({ width: MIN_PAGE_SIDE, height: MIN_PAGE_SIDE });
    expect(size(1e9, 20)).toEqual({ width: MAX_PAGE_SIDE, height: 20 });
    expect(size(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ width: 612, height: 612 });
  });
});

describe('reverseEntries', () => {
  it('reverses the whole list', () => {
    expect(show(reverseEntries(file(4)))).toBe('a4 a3 a2 a1');
  });

  it('reverses only the chosen pages, in the places they hold', () => {
    expect(show(reverseEntries(file(5), ['p0', 'p2', 'p3']))).toBe('a4 a2 a3 a1 a5');
  });

  it('is its own inverse and leaves one page alone', () => {
    const list = file(5);
    expect(show(reverseEntries(reverseEntries(list)))).toBe(show(list));
    expect(reverseEntries(file(1))).toEqual(file(1));
    expect(reverseEntries(list, ['p2'])).toBe(list);
  });
});

describe('sortToOriginal', () => {
  it('puts files back in the order added and pages by number', () => {
    let list = addSource(file(3), 'b', 2);
    list = reverseEntries(list);
    expect(show(list)).toBe('b2 b1 a3 a2 a1');
    expect(show(sortToOriginal(list))).toBe('a1 a2 a3 b1 b2');
  });

  it('keeps copies beside their page, and turns and deletions as they are', () => {
    let list = duplicateEntries(file(3), ['p0']);
    list = turnEntries(removeEntries(list, ['p2']), ['p1']);
    list = moveEntries(list, ['p0'], 3);
    expect(show(list)).toBe('a1 a2@90 ~a3 a1');
    expect(show(sortToOriginal(list))).toBe('a1 a1 a2@90 ~a3');
  });

  it('keeps a blank page behind the page it follows', () => {
    let list = insertBlank(file(3), 'p2', { width: 100, height: 100 });
    list = insertBlank(list, 'p0', { width: 100, height: 100 });
    list = moveEntries(list, ['p0'], 4);
    expect(show(list)).toBe('* a2 * a3 a1');
    expect(show(sortToOriginal(list))).toBe('* a1 a2 * a3');
  });

  it('returns the same list when it is already in order', () => {
    const list = turnEntries(file(3), ['p1']);
    expect(sortToOriginal(list)).toBe(list);
  });
});

describe('split marks', () => {
  it('starts a new part at each marked page', () => {
    const list = toggleSplit(file(5), ['p2', 'p4']);
    expect(show(list)).toBe('a1 a2 |a3 a4 |a5');
    expect(splitParts(list).map((part) => part.map((page) => page.pageIndex))).toEqual([
      [0, 1],
      [2, 3],
      [4],
    ]);
  });

  it('ignores a mark on the first kept page and skips deleted pages', () => {
    let list = toggleSplit(file(4), ['p0', 'p2']);
    list = removeEntries(list, ['p2']);
    expect(splitParts(list).map((part) => part.map((page) => page.pageIndex))).toEqual([[0, 1, 3]]);
  });

  it('toggles off when every chosen page is marked, and clears', () => {
    const list = toggleSplit(file(3), ['p1']);
    expect(show(toggleSplit(list, ['p1', 'p2']))).toBe('a1 |a2 |a3');
    expect(show(toggleSplit(list, ['p1']))).toBe('a1 a2 a3');
    expect(show(clearSplits(toggleSplit(list, ['p2'])))).toBe('a1 a2 a3');
    expect(splitParts(emptyPages())).toEqual([]);
  });
});

describe('selection', () => {
  it('selects one page, toggles, and clears', () => {
    let list = selectOnly(file(4), 'p1');
    expect(chosen(list)).toEqual(['p1']);
    list = toggleSelected(list, 'p3');
    expect(chosen(list)).toEqual(['p1', 'p3']);
    list = toggleSelected(list, 'p1');
    expect(chosen(list)).toEqual(['p3']);
    expect(chosen(selectOnly(list, 'p0'))).toEqual(['p0']);
    expect(selectNone(list).selected.size).toBe(0);
  });

  it('selects a range from the anchor in either direction and can stretch it again', () => {
    let list = selectOnly(file(6), 'p2');
    list = selectRangeTo(list, 'p4');
    expect(chosen(list)).toEqual(['p2', 'p3', 'p4']);
    list = selectRangeTo(list, 'p0');
    expect(chosen(list)).toEqual(['p0', 'p1', 'p2']);
    expect(list.anchor).toBe('p2');
  });

  it('selects the page alone when there is no anchor', () => {
    expect(chosen(selectRangeTo(file(3), 'p1'))).toEqual(['p1']);
    expect(selectRangeTo(file(3), 'missing')).toEqual(file(3));
  });

  it('leaves deleted pages out of a range when only kept pages are in scope', () => {
    let list = removeEntries(file(5), ['p2']);
    list = selectOnly(list, 'p0');
    expect(chosen(selectRangeTo(list, 'p4', 'live'))).toEqual(['p0', 'p1', 'p3', 'p4']);
    expect(chosen(selectRangeTo(list, 'p4', 'all'))).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(chosen(selectAll(list, 'live'))).toEqual(['p0', 'p1', 'p3', 'p4']);
    expect(chosen(selectAll(list))).toHaveLength(5);
  });

  it('selects odd and even pages by position, skipping deleted ones', () => {
    const list = removeEntries(file(6), ['p0']);
    expect(selectedPages(selectParity(list, 'odd')).map((page) => page.pageIndex)).toEqual([
      1, 3, 5,
    ]);
    expect(selectedPages(selectParity(list, 'even')).map((page) => page.pageIndex)).toEqual([2, 4]);
  });

  it('selects by original number when nothing moves, deleted pages included', () => {
    const list = removeEntries(file(6), ['p0']);
    expect(
      selectedPages(selectParity(list, 'odd', 'original')).map((page) => page.pageIndex),
    ).toEqual([0, 2, 4]);
    expect(
      selectedPages(selectNumbers(list, [0, 5], 'original')).map((page) => page.pageIndex),
    ).toEqual([0, 5]);
    expect(numberedPages(list, 'original')).toHaveLength(6);
    expect(numberedPages(list)).toHaveLength(5);
  });

  it('ignores numbers that name no page', () => {
    expect(chosen(selectNumbers(file(3), [-1, 1, 7, 1.5]))).toEqual(['p1']);
  });

  it('selects the pages of one file', () => {
    const list = addSource(file(2), 'b', 2);
    expect(selectedPages(selectSource(list, 'b')).map((page) => page.source)).toEqual(['b', 'b']);
    expect(selectSource(list, 'zz').selected.size).toBe(0);
  });

  it('never selects an id that is not in the list', () => {
    expect(selectOnly(file(2), 'ghost').selected.size).toBe(0);
    expect(chosen(toggleSelected(file(2), '__proto__'))).toEqual([]);
  });

  it('returns the same list when the selection does not change', () => {
    const list = selectOnly(file(3), 'p1');
    expect(selectOnly(list, 'p1')).toBe(list);
    expect(selectNone(file(3))).toEqual(file(3));
  });
});

describe('questions', () => {
  it('knows when the order differs from the files', () => {
    expect(isReordered(file(3))).toBe(false);
    expect(isReordered(removeEntries(turnEntries(file(3), ['p0']), ['p1']))).toBe(false);
    expect(isReordered(insertBlank(file(3), 'p1', { width: 9, height: 9 }))).toBe(false);
    expect(isReordered(moveEntries(file(3), ['p0'], 2))).toBe(true);
  });

  it('knows when saving would differ from the file', () => {
    expect(isChanged(file(3))).toBe(false);
    expect(isChanged(selectAll(file(3)))).toBe(false);
    expect(isChanged(turnEntries(file(3), ['p0']))).toBe(true);
    expect(isChanged(removeEntries(file(3), ['p0']))).toBe(true);
    expect(isChanged(moveEntries(file(3), ['p0'], 2))).toBe(true);
    expect(isChanged(duplicateEntries(file(3), ['p0']))).toBe(true);
    expect(isChanged(toggleSplit(file(3), ['p1']))).toBe(true);
    expect(isChanged(insertBlank(file(3), null, { width: 9, height: 9 }))).toBe(true);
    expect(isChanged(addSource(file(1), 'b', 1))).toBe(true);
  });

  it('plans what to write: source, page and turn, or a blank size', () => {
    let list = turnEntries(addSource(file(2), 'b', 1), ['p1'], 270);
    list = insertBlank(list, 'p2', { width: 300, height: 400 });
    list = removeEntries(list, ['p0']);
    expect(planPages(livePages(list))).toEqual([
      { source: 'a', pageIndex: 1, turn: 270 },
      { blank: { width: 300, height: 400 } },
      { source: 'b', pageIndex: 0, turn: 0 },
    ]);
  });
});

describe('history', () => {
  it('undoes and redoes steps in order', () => {
    let history = createHistory(file(3));
    history = commit(history, moveEntries(history.present, ['p0'], 2));
    history = commit(history, removeEntries(history.present, ['p1']));
    expect(show(history.present)).toBe('~a2 a3 a1');
    history = undo(history);
    expect(show(history.present)).toBe('a2 a3 a1');
    history = undo(history);
    expect(show(history.present)).toBe('a1 a2 a3');
    expect(canUndo(history)).toBe(false);
    expect(undo(history)).toBe(history);
    history = redo(redo(history));
    expect(show(history.present)).toBe('~a2 a3 a1');
    expect(canRedo(history)).toBe(false);
    expect(redo(history)).toBe(history);
  });

  it('drops what could be redone once a new step is taken', () => {
    let history = createHistory(file(3));
    history = commit(history, reverseEntries(history.present));
    history = undo(history);
    history = commit(history, turnEntries(history.present, ['p0']));
    expect(canRedo(history)).toBe(false);
    expect(show(history.present)).toBe('a1@90 a2 a3');
  });

  it('records nothing for an operation that changed nothing', () => {
    const history = createHistory(file(3));
    expect(commit(history, moveEntries(history.present, ['p0'], 0))).toBe(history);
  });

  it('keeps a change of selection out of the steps', () => {
    let history = createHistory(file(3));
    history = commit(history, selectOnly(history.present, 'p1'));
    expect(canUndo(history)).toBe(false);
    expect(chosen(history.present)).toEqual(['p1']);
    history = commit(history, removeEntries(history.present, ['p1']));
    history = commit(history, selectNone(history.present));
    expect(history.past).toHaveLength(1);
    expect(show(undo(history).present)).toBe('a1 a2 a3');
  });

  it('replaces the present without a step while a move is in progress', () => {
    const start = createHistory(file(3));
    let history = replacePresent(start, moveEntries(start.present, ['p0'], 1));
    history = replacePresent(history, moveEntries(history.present, ['p0'], 2));
    expect(canUndo(history)).toBe(false);
    // Dropping records the whole move as one step from where it began.
    const dropped = commit(start, history.present);
    expect(show(undo(dropped).present)).toBe('a1 a2 a3');
    expect(replacePresent(start, start.present)).toBe(start);
  });

  it('forgets the oldest steps beyond the limit', () => {
    let history = createHistory(file(2));
    for (let step = 0; step < MAX_HISTORY + 25; step += 1) {
      history = commit(history, turnEntries(history.present, ['p0']));
    }
    expect(history.past).toHaveLength(MAX_HISTORY);
    for (let step = 0; step < MAX_HISTORY + 25; step += 1) history = undo(history);
    expect(canUndo(history)).toBe(false);
  });
});
