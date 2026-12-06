import type * as PdfLibModule from 'pdf-lib';
import type { PDFDict, PDFDocument, PDFObject, PDFRef } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { withSuffix } from '@/lib/files';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * One bookmark in the editor, in reading order. `depth` 0 is the top level;
 * an entry belongs to the closest entry above it that is one level up.
 */
export type Entry = {
  /** Stable identity for the interface. */
  key: number;
  /** Position of the bookmark this came from in the file's own outline, or null for a new one. */
  source: number | null;
  title: string;
  /** 1-based page, or null for a bookmark that points elsewhere (kept as it was). */
  page: number | null;
  depth: number;
  /** Shows its nested bookmarks when the file opens. */
  open: boolean;
};

export type Outline = {
  entries: Entry[];
  pageCount: number;
  /** The file asks readers to open the bookmarks panel. */
  showPanel: boolean;
  /** The outline had more than `MAX_BOOKMARKS` items, or looped. */
  truncated: boolean;
};

export type WriteOptions = { showPanel: boolean };

export const MAX_BOOKMARKS = 10_000;
export const MAX_DEPTH = 32;
export const MAX_TITLE = 1000;

type PdfLib = typeof PdfLibModule;

const N = {
  outlines: code`Outlines`,
  first: code`First`,
  last: code`Last`,
  next: code`Next`,
  prev: code`Prev`,
  parent: code`Parent`,
  count: code`Count`,
  title: code`Title`,
  dest: code`Dest`,
  action: code`A`,
  subtype: code`S`,
  goTo: code`GoTo`,
  d: code`D`,
  names: code`Names`,
  dests: code`Dests`,
  kids: code`Kids`,
  pageMode: code`PageMode`,
  useOutlines: code`UseOutlines`,
  color: code`C`,
  style: code`F`,
  xyz: code`XYZ`,
  type: code`Type`,
};

async function open(bytes: Uint8Array): Promise<{ lib: PdfLib; pdf: PDFDocument }> {
  const lib = await import('pdf-lib');
  try {
    return { lib, pdf: await lib.PDFDocument.load(bytes, { updateMetadata: false }) };
  } catch (cause) {
    if (/encrypt/i.test(cause instanceof Error ? cause.message : String(cause))) {
      throw new ToolError(s.encrypted, { detail: s.encryptedHelp, cause });
    }
    throw new ToolError(s.couldNotRead, { detail: s.damaged, cause });
  }
}

function textOf(lib: PdfLib, object: PDFObject | undefined): string | null {
  if (object instanceof lib.PDFString || object instanceof lib.PDFHexString) {
    return object.decodeText();
  }
  if (object instanceof lib.PDFName) return object.decodeText();
  return null;
}

type Item = { ref: PDFRef | null; dict: PDFDict; depth: number };

/**
 * The outline's items in reading order, each once, however the file links
 * them. Stops at `MAX_BOOKMARKS` items or `MAX_DEPTH` levels.
 */
function outlineItems(lib: PdfLib, pdf: PDFDocument): { items: Item[]; truncated: boolean } {
  const root = pdf.catalog.lookup(lib.PDFName.of(N.outlines));
  const items: Item[] = [];
  if (!(root instanceof lib.PDFDict)) return { items, truncated: false };
  const seen = new Set<PDFDict>([root]);
  let truncated = false;
  // Depth-first without recursion: a stack of "next sibling to visit" pointers.
  const stack: { link: PDFObject | undefined; depth: number }[] = [
    { link: root.get(lib.PDFName.of(N.first)), depth: 0 },
  ];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (!top) break;
    const link = top.link;
    const ref = link instanceof lib.PDFRef ? link : null;
    const dict = link === undefined ? undefined : pdf.context.lookup(link);
    if (!(dict instanceof lib.PDFDict) || seen.has(dict)) {
      if (dict instanceof lib.PDFDict) truncated = true;
      stack.pop();
      continue;
    }
    if (items.length >= MAX_BOOKMARKS) {
      truncated = true;
      break;
    }
    seen.add(dict);
    items.push({ ref, dict, depth: top.depth });
    top.link = dict.get(lib.PDFName.of(N.next));
    const first = dict.get(lib.PDFName.of(N.first));
    if (first !== undefined) {
      if (top.depth + 1 < MAX_DEPTH) stack.push({ link: first, depth: top.depth + 1 });
      else truncated = true;
    }
  }
  return { items, truncated };
}

/** Every named destination of the file, by name: the name tree and the older /Dests dictionary. */
function namedDestinations(lib: PdfLib, pdf: PDFDocument): Map<string, PDFObject> {
  const found = new Map<string, PDFObject>();
  const names = pdf.catalog.lookup(lib.PDFName.of(N.names));
  const tree = names instanceof lib.PDFDict ? names.lookup(lib.PDFName.of(N.dests)) : undefined;
  const pending: PDFObject[] = tree ? [tree] : [];
  const seen = new Set<PDFObject>();
  while (pending.length > 0 && found.size < 200_000) {
    const node = pending.pop();
    if (!(node instanceof lib.PDFDict) || seen.has(node)) continue;
    seen.add(node);
    const pairs = node.lookup(lib.PDFName.of(N.names));
    if (pairs instanceof lib.PDFArray) {
      for (let at = 0; at + 1 < pairs.size(); at += 2) {
        const key = textOf(lib, pairs.lookup(at));
        const value = pairs.lookup(at + 1);
        if (key !== null && value !== undefined && !found.has(key)) found.set(key, value);
      }
    }
    const kids = node.lookup(lib.PDFName.of(N.kids));
    if (kids instanceof lib.PDFArray) {
      for (let at = 0; at < kids.size(); at += 1) {
        const kid = kids.lookup(at);
        if (kid !== undefined) pending.push(kid);
      }
    }
  }
  const old = pdf.catalog.lookup(lib.PDFName.of(N.dests));
  if (old instanceof lib.PDFDict) {
    for (const [key, value] of old.entries()) {
      const name = key.decodeText();
      const resolved = pdf.context.lookup(value);
      if (resolved !== undefined && !found.has(name)) found.set(name, resolved);
    }
  }
  return found;
}

/** The 1-based page an item points at, or null when it points anywhere else. */
function targetPage(
  lib: PdfLib,
  pdf: PDFDocument,
  item: PDFDict,
  pageOfRef: Map<PDFObject, number>,
  named: () => Map<string, PDFObject>,
): number | null {
  let target = item.lookup(lib.PDFName.of(N.dest));
  if (target === undefined) {
    const action = item.lookup(lib.PDFName.of(N.action));
    if (!(action instanceof lib.PDFDict)) return null;
    if (textOf(lib, action.lookup(lib.PDFName.of(N.subtype))) !== N.goTo) return null;
    target = action.lookup(lib.PDFName.of(N.d));
  }
  for (let hops = 0; hops < 4 && target !== undefined; hops += 1) {
    if (target instanceof lib.PDFArray) {
      const first = target.get(0);
      if (first instanceof lib.PDFRef) return pageOfRef.get(first) ?? null;
      if (first instanceof lib.PDFNumber) {
        const index = first.asNumber();
        return Number.isInteger(index) && index >= 0 && index < pdf.getPageCount()
          ? index + 1
          : null;
      }
      return null;
    }
    if (target instanceof lib.PDFDict) {
      target = target.lookup(lib.PDFName.of(N.d));
      continue;
    }
    const name = textOf(lib, target);
    if (name === null) return null;
    const resolved = named().get(name);
    target = resolved === undefined ? undefined : pdf.context.lookup(resolved);
  }
  return null;
}

function cleanTitle(text: string): string {
  // Line breaks and other controls in a title only confuse readers' sidebars.
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
}

/** Reads the PDF's bookmarks. A file without an outline gives an empty list. */
export async function readOutline(bytes: Uint8Array): Promise<Outline> {
  const { lib, pdf } = await open(bytes);
  const pageOfRef = new Map<PDFObject, number>(
    pdf.getPages().map((page, index) => [page.ref, index + 1]),
  );
  let names: Map<string, PDFObject> | null = null;
  const named = () => (names ??= namedDestinations(lib, pdf));
  const { items, truncated } = outlineItems(lib, pdf);
  const entries = items.map((item, index): Entry => {
    const count = item.dict.lookup(lib.PDFName.of(N.count));
    return {
      key: index,
      source: index,
      title: cleanTitle(textOf(lib, item.dict.lookup(lib.PDFName.of(N.title))) ?? ''),
      page: targetPage(lib, pdf, item.dict, pageOfRef, named),
      depth: item.depth,
      open: count instanceof lib.PDFNumber && count.asNumber() > 0,
    };
  });
  const mode = textOf(lib, pdf.catalog.lookup(lib.PDFName.of(N.pageMode)));
  return { entries, pageCount: pdf.getPageCount(), showPanel: mode === N.useOutlines, truncated };
}

export type EntryProblem = { on: 'title' | 'page'; message: string };

/** Why an entry cannot be saved, and which of its inputs is at fault, or null. */
export function entryProblem(entry: Entry, pageCount: number): EntryProblem | null {
  if (entry.title.trim() === '') return { on: 'title', message: s.blankTitle };
  if ([...entry.title].length > MAX_TITLE) {
    return { on: 'title', message: s.titleTooLong(MAX_TITLE) };
  }
  if (entry.page === null && entry.source !== null) return null;
  if (
    entry.page === null ||
    !Number.isInteger(entry.page) ||
    entry.page < 1 ||
    entry.page > pageCount
  ) {
    return { on: 'page', message: s.badPage(pageCount) };
  }
  return null;
}

type Node = { entry: Entry; children: Node[] };

/** Nests a list by depth. A depth more than one below the entry above is read as one below. */
export function buildTree(entries: readonly Entry[]): Node[] {
  const roots: Node[] = [];
  const path: Node[] = [];
  for (const entry of entries) {
    const depth = Math.min(Math.max(0, entry.depth), path.length);
    path.length = depth;
    const node: Node = { entry, children: [] };
    const parent = path[depth - 1];
    if (parent) parent.children.push(node);
    else roots.push(node);
    path.push(node);
  }
  return roots;
}

/** How many descendants show when this node is open: its children, and theirs while open. */
function visibleBelow(node: Node): number {
  let total = 0;
  for (const child of node.children) {
    total += 1;
    if (child.entry.open) total += visibleBelow(child);
  }
  return total;
}

/**
 * Writes `entries` as the PDF's outline, replacing the old one entirely (its
 * items are removed from the file, so deleted titles do not linger). A
 * bookmark whose page did not change keeps its original destination, zoom
 * included; one pointing elsewhere keeps its original action.
 */
export async function writeOutline(
  bytes: Uint8Array,
  entries: readonly Entry[],
  options: WriteOptions,
): Promise<Uint8Array> {
  if (entries.length > MAX_BOOKMARKS) throw new ToolError(s.tooMany(MAX_BOOKMARKS));
  const { lib, pdf } = await open(bytes);
  const pages = pdf.getPages();
  if (pages.length === 0 && entries.length > 0) throw new ToolError(s.noPages);
  for (const entry of entries) {
    const problem = entryProblem(entry, pages.length);
    if (problem) throw new ToolError(problem.message);
  }
  const pageOfRef = new Map<PDFObject, number>(pages.map((page, index) => [page.ref, index + 1]));
  let names: Map<string, PDFObject> | null = null;
  const named = () => (names ??= namedDestinations(lib, pdf));
  const { items: sources } = outlineItems(lib, pdf);
  const name = (key: string) => lib.PDFName.of(key);
  const context = pdf.context;

  const write = (nodes: Node[], parent: PDFRef): { first?: PDFRef; last?: PDFRef } => {
    const refs = nodes.map(() => context.nextRef());
    nodes.forEach((node, index) => {
      const { entry } = node;
      const source = entry.source === null ? undefined : sources[entry.source];
      const dict = context.obj({});
      dict.set(name(N.title), lib.PDFHexString.fromText(entry.title.trim()));
      dict.set(name(N.parent), parent);
      const previous = refs[index - 1];
      const next = refs[index + 1];
      if (previous) dict.set(name(N.prev), previous);
      if (next) dict.set(name(N.next), next);
      const keepTarget =
        source !== undefined &&
        (entry.page === null || targetPage(lib, pdf, source.dict, pageOfRef, named) === entry.page);
      if (keepTarget && source) {
        for (const key of [N.dest, N.action]) {
          const value = source.dict.get(name(key));
          if (value !== undefined) dict.set(name(key), value);
        }
      } else if (entry.page !== null) {
        const page = pages[entry.page - 1];
        if (page) {
          const box = page.getCropBox();
          dict.set(
            name(N.dest),
            context.obj([page.ref, name(N.xyz), null, box.y + box.height, null]),
          );
        }
      }
      if (source) {
        for (const key of [N.color, N.style]) {
          const value = source.dict.get(name(key));
          if (value !== undefined) dict.set(name(key), value);
        }
      }
      const self = refs[index];
      if (!self) return;
      if (node.children.length > 0) {
        const { first, last } = write(node.children, self);
        if (first) dict.set(name(N.first), first);
        if (last) dict.set(name(N.last), last);
        const count = visibleBelow(node);
        dict.set(name(N.count), lib.PDFNumber.of(entry.open ? count : -count));
      }
      context.assign(self, dict);
    });
    return { first: refs[0], last: refs[refs.length - 1] };
  };

  const oldRoot = pdf.catalog.get(name(N.outlines));
  for (const source of sources) if (source.ref) context.delete(source.ref);
  if (oldRoot instanceof lib.PDFRef) context.delete(oldRoot);

  const tree = buildTree(entries);
  if (tree.length === 0) {
    pdf.catalog.delete(name(N.outlines));
  } else {
    const rootRef = context.nextRef();
    const root = context.obj({});
    root.set(name(N.type), name(N.outlines));
    const { first, last } = write(tree, rootRef);
    if (first) root.set(name(N.first), first);
    if (last) root.set(name(N.last), last);
    root.set(
      name(N.count),
      lib.PDFNumber.of(
        tree.reduce((sum, node) => sum + 1 + (node.entry.open ? visibleBelow(node) : 0), 0),
      ),
    );
    context.assign(rootRef, root);
    pdf.catalog.set(name(N.outlines), rootRef);
  }

  const mode = textOf(lib, pdf.catalog.lookup(name(N.pageMode)));
  if (options.showPanel && tree.length > 0) pdf.catalog.set(name(N.pageMode), name(N.useOutlines));
  else if (mode === N.useOutlines) pdf.catalog.delete(name(N.pageMode));

  return pdf.save({ updateFieldAppearances: false });
}

/* Editing a flat list in place of a tree. Each function returns a new list. */

/** The index just past the entry's nested entries. */
export function subtreeEnd(entries: readonly Entry[], index: number): number {
  const depth = entries[index]?.depth ?? 0;
  let end = index + 1;
  while (end < entries.length && (entries[end]?.depth ?? 0) > depth) end += 1;
  return end;
}

function previousSibling(entries: readonly Entry[], index: number): number | null {
  const depth = entries[index]?.depth ?? 0;
  for (let at = index - 1; at >= 0; at -= 1) {
    const other = entries[at]?.depth ?? 0;
    if (other === depth) return at;
    if (other < depth) return null;
  }
  return null;
}

export function canMoveUp(entries: readonly Entry[], index: number): boolean {
  return previousSibling(entries, index) !== null;
}

export function canMoveDown(entries: readonly Entry[], index: number): boolean {
  const end = subtreeEnd(entries, index);
  return end < entries.length && entries[end]?.depth === entries[index]?.depth;
}

export function canIndent(entries: readonly Entry[], index: number): boolean {
  return previousSibling(entries, index) !== null && (entries[index]?.depth ?? 0) < MAX_DEPTH - 1;
}

export function canOutdent(entries: readonly Entry[], index: number): boolean {
  return (entries[index]?.depth ?? 0) > 0;
}

/** Swaps the entry, with what is nested in it, and the sibling above. */
export function moveUp(entries: readonly Entry[], index: number): Entry[] {
  const above = previousSibling(entries, index);
  if (above === null) return [...entries];
  const end = subtreeEnd(entries, index);
  return [
    ...entries.slice(0, above),
    ...entries.slice(index, end),
    ...entries.slice(above, index),
    ...entries.slice(end),
  ];
}

/** Swaps the entry, with what is nested in it, and the sibling below. */
export function moveDown(entries: readonly Entry[], index: number): Entry[] {
  if (!canMoveDown(entries, index)) return [...entries];
  return moveUp(entries, subtreeEnd(entries, index));
}

function shift(entries: readonly Entry[], start: number, end: number, by: number): Entry[] {
  return entries.map((entry, at) =>
    at >= start && at < end ? { ...entry, depth: entry.depth + by } : entry,
  );
}

/** Nests the entry, with what is nested in it, under the sibling above. */
export function indent(entries: readonly Entry[], index: number): Entry[] {
  if (!canIndent(entries, index)) return [...entries];
  return shift(entries, index, subtreeEnd(entries, index), 1);
}

/**
 * Moves the entry, with what is nested in it, out one level: it becomes the
 * sibling just after its parent, and the entries that followed it stay where
 * they were.
 */
export function outdent(entries: readonly Entry[], index: number): Entry[] {
  if (!canOutdent(entries, index)) return [...entries];
  const depth = entries[index]?.depth ?? 0;
  let parent = index - 1;
  while (parent > 0 && (entries[parent]?.depth ?? 0) >= depth) parent -= 1;
  const end = subtreeEnd(entries, index);
  const parentEnd = subtreeEnd(entries, parent);
  const block = shift(entries, index, end, -1).slice(index, end);
  const rest = [...entries.slice(0, index), ...entries.slice(end)];
  const at = parentEnd - (end - index);
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/** Removes the entry and everything nested in it. */
export function removeEntry(entries: readonly Entry[], index: number): Entry[] {
  return [...entries.slice(0, index), ...entries.slice(subtreeEnd(entries, index))];
}

/** Adds `entry` as the next sibling of the entry at `index`, or at the end when `index` is -1. */
export function insertAfter(entries: readonly Entry[], index: number, entry: Entry): Entry[] {
  if (index < 0) return [...entries, { ...entry, depth: 0 }];
  const end = subtreeEnd(entries, index);
  const placed = { ...entry, depth: entries[index]?.depth ?? 0 };
  return [...entries.slice(0, end), placed, ...entries.slice(end)];
}

/** True when the list differs from the one the file opened with. */
export function outlineChanged(
  original: Outline,
  entries: readonly Entry[],
  showPanel: boolean,
): boolean {
  if (showPanel !== original.showPanel && (entries.length > 0 || original.showPanel)) return true;
  if (entries.length !== original.entries.length) return true;
  return entries.some((entry, index) => {
    const before = original.entries[index];
    return (
      !before ||
      before.source !== entry.source ||
      before.title !== entry.title ||
      before.page !== entry.page ||
      before.depth !== entry.depth ||
      before.open !== entry.open
    );
  });
}

/** "Guide.pdf" -> "Guide-bookmarks.pdf". */
export function outputName(pdfName: string): string {
  const name = /\.pdf$/i.test(pdfName) ? pdfName : `${pdfName || 'document'}.pdf`;
  return withSuffix(name, s.suffix);
}
