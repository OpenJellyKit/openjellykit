/**
 * The page model: the pages of one or more PDFs as a list a person can
 * rearrange before anything is written. Every operation is a pure function
 * that returns a new list (or the same one when nothing changed, which is how
 * the history knows not to record a step). Nothing here touches a PDF: the
 * list is turned into a file by `writeDocuments` in index.ts.
 */

/** A clockwise turn in quarter circles. */
export type Turn = 0 | 90 | 180 | 270;

export type PageEntry = {
  /** Unique within the list, and stable for the life of the entry. */
  readonly id: string;
  /** The file the page comes from; null for a blank page added here. */
  readonly source: string | null;
  /** Zero-based page in that file; -1 for a blank page. */
  readonly pageIndex: number;
  /** The turn the person added, on top of whatever rotation the page has in its file. */
  readonly rotation: Turn;
  /** Marked as deleted. It stays in the list, so it can be shown and brought back. */
  readonly removed: boolean;
  /** A new part starts at this page when the list is saved as several files. */
  readonly splitBefore: boolean;
  /** Size in points of a blank page. */
  readonly blank?: { readonly width: number; readonly height: number };
};

export type PageList = {
  readonly pages: readonly PageEntry[];
  readonly selected: ReadonlySet<string>;
  /** Where a range selection starts from. */
  readonly anchor: string | null;
  /** Source ids in the order their files were added. */
  readonly sources: readonly string[];
  /** How many ids have been handed out. */
  readonly minted: number;
};

/** Which pages an operation that works on "all" of something considers. */
export type Scope = 'all' | 'live';

/**
 * What a page number means. `position`: where the page sits now among the
 * pages that are kept. `original`: the page's number in its own file, for
 * views where nothing moves.
 */
export type Numbering = 'position' | 'original';

const NO_SELECTION: ReadonlySet<string> = new Set();

export function emptyPages(): PageList {
  return { pages: [], selected: NO_SELECTION, anchor: null, sources: [], minted: 0 };
}

function isTurn(value: number): value is Turn {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

function addTurn(rotation: Turn, turn: number): Turn {
  const next = (((rotation + Math.round(turn / 90) * 90) % 360) + 360) % 360;
  return isTurn(next) ? next : 0;
}

function idSet(ids: Iterable<string>): Set<string> {
  return ids instanceof Set ? (ids as Set<string>) : new Set(ids);
}

/** The pages that will be written: everything not marked as deleted, in order. */
export function livePages(list: PageList): PageEntry[] {
  return list.pages.filter((page) => !page.removed);
}

function inScope(list: PageList, scope: Scope): readonly PageEntry[] {
  return scope === 'live' ? livePages(list) : list.pages;
}

/**
 * Adds the pages of a file to the end of the list. A source that is already
 * there, or a page count that is not a whole number of at least 1, changes
 * nothing.
 */
export function addSource(list: PageList, source: string, pageCount: number): PageList {
  if (list.sources.includes(source) || !Number.isInteger(pageCount) || pageCount < 1) return list;
  const added: PageEntry[] = [];
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    added.push({
      id: `p${list.minted + pageIndex}`,
      source,
      pageIndex,
      rotation: 0,
      removed: false,
      splitBefore: false,
    });
  }
  return {
    ...list,
    pages: [...list.pages, ...added],
    sources: [...list.sources, source],
    minted: list.minted + pageCount,
  };
}

/** Where the pages with `ids` go: `index` counts the pages that are not moving. */
export function moveEntries(list: PageList, ids: Iterable<string>, index: number): PageList {
  const moving = idSet(ids);
  const moved = list.pages.filter((page) => moving.has(page.id));
  if (moved.length === 0) return list;
  const rest = list.pages.filter((page) => !moving.has(page.id));
  const at = Math.min(rest.length, Math.max(0, Math.trunc(Number.isFinite(index) ? index : 0)));
  const pages = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  if (pages.every((page, position) => page === list.pages[position])) return list;
  return { ...list, pages };
}

/**
 * Moves pages so they sit just before the page `before` (null: at the end),
 * keeping their order among themselves. A target that is itself moving stands
 * for the first page after it that is not.
 */
export function moveBefore(list: PageList, ids: Iterable<string>, before: string | null): PageList {
  const moving = idSet(ids);
  const rest = list.pages.filter((page) => !moving.has(page.id));
  const from = before === null ? -1 : list.pages.findIndex((page) => page.id === before);
  const target = from < 0 ? undefined : list.pages.slice(from).find((page) => !moving.has(page.id));
  // No such page, or everything from it onwards is moving: the end.
  return moveEntries(list, moving, target ? rest.indexOf(target) : rest.length);
}

function update(
  list: PageList,
  ids: Iterable<string>,
  change: (page: PageEntry) => PageEntry,
): PageList {
  const wanted = idSet(ids);
  let changed = false;
  const pages = list.pages.map((page) => {
    if (!wanted.has(page.id)) return page;
    const next = change(page);
    if (next !== page) changed = true;
    return next;
  });
  return changed ? { ...list, pages } : list;
}

/** Marks pages as deleted. They stay in the list until `purgeRemoved`. */
export function removeEntries(list: PageList, ids: Iterable<string>): PageList {
  return update(list, ids, (page) => (page.removed ? page : { ...page, removed: true }));
}

export function restoreEntries(list: PageList, ids: Iterable<string>): PageList {
  return update(list, ids, (page) => (page.removed ? { ...page, removed: false } : page));
}

/** Deletes the pages if any of them is still kept; brings them all back otherwise. */
export function toggleRemoved(list: PageList, ids: Iterable<string>): PageList {
  const wanted = idSet(ids);
  const anyLive = list.pages.some((page) => wanted.has(page.id) && !page.removed);
  return anyLive ? removeEntries(list, wanted) : restoreEntries(list, wanted);
}

/** Brings back every deleted page. */
export function restoreAll(list: PageList): PageList {
  return restoreEntries(
    list,
    list.pages.map((page) => page.id),
  );
}

/** Drops deleted pages from the list for good (undo still brings them back). */
export function purgeRemoved(list: PageList): PageList {
  if (!list.pages.some((page) => page.removed)) return list;
  const pages = list.pages.filter((page) => !page.removed);
  const kept = new Set(pages.map((page) => page.id));
  return {
    ...list,
    pages,
    selected: new Set([...list.selected].filter((id) => kept.has(id))),
    anchor: list.anchor !== null && kept.has(list.anchor) ? list.anchor : null,
  };
}

/** Turns pages clockwise by a multiple of 90 degrees (negative: anticlockwise). */
export function turnEntries(list: PageList, ids: Iterable<string>, turn = 90): PageList {
  return update(list, ids, (page) => {
    const rotation = addTurn(page.rotation, turn);
    return rotation === page.rotation ? page : { ...page, rotation };
  });
}

/** Puts a copy of each page right after it. The copies are what is selected afterwards. */
export function duplicateEntries(list: PageList, ids: Iterable<string>): PageList {
  const wanted = idSet(ids);
  let minted = list.minted;
  const copies: string[] = [];
  const pages: PageEntry[] = [];
  for (const page of list.pages) {
    pages.push(page);
    if (!wanted.has(page.id)) continue;
    const id = `p${minted}`;
    minted += 1;
    copies.push(id);
    pages.push({ ...page, id, removed: false, splitBefore: false });
  }
  if (copies.length === 0) return list;
  return { ...list, pages, minted, selected: new Set(copies), anchor: copies[0] ?? null };
}

/** The smallest and largest side a PDF page may have, in points. */
export const MIN_PAGE_SIDE = 3;
export const MAX_PAGE_SIDE = 14_400;

/**
 * Adds a blank page of the given size (in points) before the page `before`,
 * or at the end when it is null or not in the list. The new page is selected.
 */
export function insertBlank(
  list: PageList,
  before: string | null,
  size: { width: number; height: number },
): PageList {
  const side = (value: number): number =>
    Number.isFinite(value) ? Math.min(MAX_PAGE_SIDE, Math.max(MIN_PAGE_SIDE, value)) : 612;
  const blank: PageEntry = {
    id: `p${list.minted}`,
    source: null,
    pageIndex: -1,
    rotation: 0,
    removed: false,
    splitBefore: false,
    blank: { width: side(size.width), height: side(size.height) },
  };
  const found = before === null ? -1 : list.pages.findIndex((page) => page.id === before);
  const at = found < 0 ? list.pages.length : found;
  return {
    ...list,
    pages: [...list.pages.slice(0, at), blank, ...list.pages.slice(at)],
    minted: list.minted + 1,
    selected: new Set([blank.id]),
    anchor: blank.id,
  };
}

/**
 * Reverses the order of the pages with `ids` among themselves, leaving every
 * other page where it is. With no ids, the whole list is reversed.
 */
export function reverseEntries(list: PageList, ids?: Iterable<string>): PageList {
  const wanted = ids === undefined ? null : idSet(ids);
  const chosen = list.pages.filter((page) => wanted === null || wanted.has(page.id));
  if (chosen.length < 2) return list;
  const backwards = [...chosen].reverse();
  let next = 0;
  const pages = list.pages.map((page) => {
    if (wanted !== null && !wanted.has(page.id)) return page;
    const swapped = backwards[next];
    next += 1;
    return swapped ?? page;
  });
  return { ...list, pages };
}

/**
 * Puts the pages back in the order of their files: files in the order they
 * were added, pages by number, a copy right after the page it was made from.
 * A blank page stays behind the page it currently follows. Turns, deletions
 * and split marks are kept.
 */
export function sortToOriginal(list: PageList): PageList {
  const order = new Map(list.sources.map((source, index) => [source, index]));
  const leading: PageEntry[] = [];
  const groups: { page: PageEntry; trailing: PageEntry[]; minted: number }[] = [];
  for (const page of list.pages) {
    if (page.source === null) {
      const group = groups.at(-1);
      if (group) group.trailing.push(page);
      else leading.push(page);
      continue;
    }
    groups.push({ page, trailing: [], minted: Number(page.id.slice(1)) });
  }
  const rank = (source: string | null): number =>
    (source === null ? undefined : order.get(source)) ?? list.sources.length;
  groups.sort(
    (a, b) =>
      rank(a.page.source) - rank(b.page.source) ||
      a.page.pageIndex - b.page.pageIndex ||
      a.minted - b.minted,
  );
  const pages = [...leading, ...groups.flatMap((group) => [group.page, ...group.trailing])];
  if (pages.every((page, position) => page === list.pages[position])) return list;
  return { ...list, pages };
}

/** Starts, or stops starting, a new part at each of the pages. */
export function toggleSplit(list: PageList, ids: Iterable<string>): PageList {
  const wanted = idSet(ids);
  const everyMarked = list.pages
    .filter((page) => wanted.has(page.id))
    .every((page) => page.splitBefore);
  return update(list, wanted, (page) =>
    page.splitBefore === !everyMarked ? page : { ...page, splitBefore: !everyMarked },
  );
}

export function clearSplits(list: PageList): PageList {
  return update(
    list,
    list.pages.map((page) => page.id),
    (page) => (page.splitBefore ? { ...page, splitBefore: false } : page),
  );
}

/**
 * The kept pages as the parts they will be saved as: a new part starts at
 * every kept page marked `splitBefore`, except the very first.
 */
export function splitParts(list: PageList): PageEntry[][] {
  const parts: PageEntry[][] = [];
  for (const page of livePages(list)) {
    const current = parts.at(-1);
    if (!current || page.splitBefore) parts.push([page]);
    else current.push(page);
  }
  return parts;
}

/* ------------------------------------------------------------------------ */
/* Selection                                                                */
/* ------------------------------------------------------------------------ */

function withSelection(list: PageList, ids: Iterable<string>, anchor: string | null): PageList {
  const known = new Set(list.pages.map((page) => page.id));
  const selected = new Set([...ids].filter((id) => known.has(id)));
  const same =
    selected.size === list.selected.size && [...selected].every((id) => list.selected.has(id));
  if (same && anchor === list.anchor) return list;
  return { ...list, selected: same ? list.selected : selected, anchor };
}

/** Selects one page and nothing else. */
export function selectOnly(list: PageList, id: string): PageList {
  return withSelection(list, [id], id);
}

/** Adds a page to the selection, or takes it out. It becomes the start of the next range. */
export function toggleSelected(list: PageList, id: string): PageList {
  const selected = new Set(list.selected);
  if (!selected.delete(id)) selected.add(id);
  return withSelection(list, selected, id);
}

/**
 * Selects every page from the anchor to `id`, both included, replacing the
 * selection. With no anchor it selects `id` alone. The anchor stays where it
 * is, so the range can be stretched again.
 */
export function selectRangeTo(list: PageList, id: string, scope: Scope = 'all'): PageList {
  const pages = inScope(list, scope);
  const to = pages.findIndex((page) => page.id === id);
  if (to < 0) return list;
  const from = pages.findIndex((page) => page.id === list.anchor);
  if (from < 0) return withSelection(list, [id], id);
  const range = pages.slice(Math.min(from, to), Math.max(from, to) + 1).map((page) => page.id);
  return withSelection(list, range, list.anchor);
}

export function selectAll(list: PageList, scope: Scope = 'all'): PageList {
  return withSelection(
    list,
    inScope(list, scope).map((page) => page.id),
    list.anchor,
  );
}

export function selectNone(list: PageList): PageList {
  return withSelection(list, [], null);
}

/** Selects every page of one file. */
export function selectSource(list: PageList, source: string, scope: Scope = 'all'): PageList {
  return withSelection(
    list,
    inScope(list, scope)
      .filter((page) => page.source === source)
      .map((page) => page.id),
    list.anchor,
  );
}

/**
 * The pages that page numbers refer to, in number order: entry 0 is page 1.
 * `position` numbers the kept pages as they stand. `original` numbers the
 * pages of the files as they were, deleted ones included and blank pages left
 * out; it only makes sense while nothing has been moved or copied.
 */
export function numberedPages(list: PageList, numbering: Numbering = 'position'): PageEntry[] {
  if (numbering === 'position') return livePages(list);
  return sortToOriginal(list).pages.filter((page) => page.source !== null);
}

/** Selects the pages at the given zero-based numbers (see `numberedPages`); others are ignored. */
export function selectNumbers(
  list: PageList,
  indices: Iterable<number>,
  numbering: Numbering = 'position',
): PageList {
  const numbered = numberedPages(list, numbering);
  const ids: string[] = [];
  for (const index of indices) {
    const page = numbered[index];
    if (page) ids.push(page.id);
  }
  return withSelection(list, ids, ids[0] ?? null);
}

/** Selects pages 1, 3, 5… (`odd`) or 2, 4, 6… as they are numbered. */
export function selectParity(
  list: PageList,
  parity: 'odd' | 'even',
  numbering: Numbering = 'position',
): PageList {
  const count = numberedPages(list, numbering).length;
  const indices: number[] = [];
  for (let index = parity === 'odd' ? 0 : 1; index < count; index += 2) indices.push(index);
  return selectNumbers(list, indices, numbering);
}

/** The selected pages in list order, optionally only those still kept. */
export function selectedPages(list: PageList, scope: Scope = 'all'): PageEntry[] {
  return inScope(list, scope).filter((page) => list.selected.has(page.id));
}

/* ------------------------------------------------------------------------ */
/* Questions                                                                */
/* ------------------------------------------------------------------------ */

/** One-based position of each kept page, by id. Deleted pages have none. */
export function positions(list: PageList): Map<string, number> {
  return new Map(livePages(list).map((page, index) => [page.id, index + 1]));
}

/** True when the kept pages are no longer in the order of their files. */
export function isReordered(list: PageList): boolean {
  const real = list.pages.filter((page) => page.source !== null);
  const sorted = sortToOriginal({ ...list, pages: real }).pages;
  return real.some((page, index) => page !== sorted[index]);
}

/** True when saving would give something other than a plain copy of the first file. */
export function isChanged(list: PageList): boolean {
  if (list.sources.length > 1) return true;
  return list.pages.some(
    (page, index) =>
      page.removed ||
      page.rotation !== 0 ||
      page.source === null ||
      page.pageIndex !== index ||
      page.splitBefore,
  );
}

/** A page as the writer needs it. */
export type PlannedPage =
  { source: string; pageIndex: number; turn: Turn } | { blank: { width: number; height: number } };

/** What to write for these entries, in this order. */
export function planPages(entries: readonly PageEntry[]): PlannedPage[] {
  return entries.map((page) =>
    page.source === null
      ? { blank: page.blank ?? { width: 612, height: 792 } }
      : { source: page.source, pageIndex: page.pageIndex, turn: page.rotation },
  );
}

/* ------------------------------------------------------------------------ */
/* History                                                                  */
/* ------------------------------------------------------------------------ */

/** How many steps can be undone. Older ones are forgotten. */
export const MAX_HISTORY = 200;

export type PageHistory = {
  readonly past: readonly PageList[];
  readonly present: PageList;
  readonly future: readonly PageList[];
};

export function createHistory(present: PageList = emptyPages()): PageHistory {
  return { past: [], present, future: [] };
}

/**
 * Makes `next` the present as one undoable step. A `next` that is the present
 * records nothing; one that differs only in what is selected replaces the
 * present without a step, so undo never stops on a selection.
 */
export function commit(history: PageHistory, next: PageList): PageHistory {
  const { present } = history;
  if (next === present) return history;
  if (
    next.pages === present.pages &&
    next.sources === present.sources &&
    next.minted === present.minted
  ) {
    return { ...history, present: next };
  }
  return { past: [...history.past, present].slice(-MAX_HISTORY), present: next, future: [] };
}

/** Changes the present without a step of its own: for a move that is still in progress. */
export function replacePresent(history: PageHistory, next: PageList): PageHistory {
  return next === history.present ? history : { ...history, present: next };
}

export const canUndo = (history: PageHistory): boolean => history.past.length > 0;
export const canRedo = (history: PageHistory): boolean => history.future.length > 0;

export function undo(history: PageHistory): PageHistory {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo(history: PageHistory): PageHistory {
  const [next, ...future] = history.future;
  if (!next) return history;
  return { past: [...history.past, history.present], present: next, future };
}
