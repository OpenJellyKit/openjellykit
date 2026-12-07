/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a PDF dictionary name (Width, Filter, SMask), not text anyone reads. */
/**
 * The lossless part: walking a document's object graph, dropping what nothing
 * refers to, merging identical streams, and the optional removals, each of
 * which deletes one named kind of thing and reports how many it found.
 */
import type {
  PDFContext,
  PDFDict as PDFDictType,
  PDFDocument,
  PDFObject,
  PDFRef as PDFRefType,
} from 'pdf-lib';
import type * as PdfLibModule from 'pdf-lib';

export type PdfLib = typeof PdfLibModule;

/** Push without spreading: an array in a PDF can be longer than the argument limit. */
function pushAll<T>(target: T[], items: readonly T[]): void {
  for (const item of items) target.push(item);
}

/** The objects held directly inside `object` (not through references). */
function directChildren(lib: PdfLib, object: PDFObject): PDFObject[] {
  if (object instanceof lib.PDFDict) return object.values();
  if (object instanceof lib.PDFArray) return object.asArray();
  if (object instanceof lib.PDFStream) return object.dict.values();
  return [];
}

/** Every dictionary in the document, stream dictionaries and nested ones included. */
export function forEachDict(
  lib: PdfLib,
  context: PDFContext,
  visit: (dict: PDFDictType) => void,
): void {
  for (const [, root] of context.enumerateIndirectObjects()) {
    const pending: PDFObject[] = [root];
    for (let object = pending.pop(); object !== undefined; object = pending.pop()) {
      if (object instanceof lib.PDFDict) visit(object);
      else if (object instanceof lib.PDFStream) visit(object.dict);
      pushAll(pending, directChildren(lib, object));
    }
  }
}

/** References reachable from the trailer. */
export function reachableRefs(lib: PdfLib, context: PDFContext): Set<PDFRefType> {
  const seen = new Set<PDFRefType>();
  const { Root, Info } = context.trailerInfo;
  const pending: PDFObject[] = [];
  if (Root) pending.push(Root);
  if (Info) pending.push(Info);
  for (let object = pending.pop(); object !== undefined; object = pending.pop()) {
    if (object instanceof lib.PDFRef) {
      if (seen.has(object)) continue;
      seen.add(object);
      const target = context.lookup(object);
      if (target) pending.push(target);
      continue;
    }
    pushAll(pending, directChildren(lib, object));
  }
  return seen;
}

/** Deletes every object nothing reachable refers to. Returns how many. */
export function sweepUnreachable(lib: PdfLib, context: PDFContext): number {
  const keep = reachableRefs(lib, context);
  let removed = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!keep.has(ref)) {
      context.delete(ref);
      removed += 1;
    }
  }
  return removed;
}

/** Replaces references by others everywhere in the document. */
function rewriteRefs(lib: PdfLib, context: PDFContext, map: Map<PDFRefType, PDFRefType>): void {
  const swap = (value: PDFObject | undefined): PDFObject | undefined =>
    value instanceof lib.PDFRef ? map.get(value) : undefined;
  for (const [, root] of context.enumerateIndirectObjects()) {
    const pending: PDFObject[] = [root];
    for (let object = pending.pop(); object !== undefined; object = pending.pop()) {
      const dict =
        object instanceof lib.PDFStream
          ? object.dict
          : object instanceof lib.PDFDict
            ? object
            : null;
      if (dict) {
        for (const [key, value] of dict.entries()) {
          const next = swap(value);
          if (next) dict.set(key, next);
          else pending.push(value);
        }
      } else if (object instanceof lib.PDFArray) {
        for (let i = 0; i < object.size(); i += 1) {
          const value = object.get(i);
          const next = swap(value);
          if (next) object.set(i, next);
          else pending.push(value);
        }
      }
    }
  }
}

function fnv1a(bytes: Uint8Array, seed = 0x811c9dc5): number {
  let hash = seed;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i] ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Finds streams whose dictionary (Length aside) and bytes are identical, keeps
 * one of each, and points every reference at it. Returns how many were merged.
 */
export function mergeDuplicateStreams(lib: PdfLib, context: PDFContext): number {
  const length = lib.PDFName.of('Length');
  const groups = new Map<string, { ref: PDFRefType; dict: string; bytes: Uint8Array }[]>();
  const map = new Map<PDFRefType, PDFRefType>();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof lib.PDFRawStream)) continue;
    const dict = object.dict
      .entries()
      .filter(([key]) => key !== length)
      .map(([key, value]) => `${key.toString()} ${value.toString()}`)
      .join(' ');
    const bytes = object.contents;
    const key = `${bytes.length}:${fnv1a(bytes)}:${dict.length}`;
    const group = groups.get(key) ?? [];
    const twin = group.find((other) => other.dict === dict && sameBytes(other.bytes, bytes));
    if (twin) map.set(ref, twin.ref);
    else group.push({ ref, dict, bytes });
    groups.set(key, group);
  }
  if (map.size === 0) return 0;
  rewriteRefs(lib, context, map);
  for (const ref of map.keys()) context.delete(ref);
  return map.size;
}

/** Entries in a name tree (pairs in Names, through Kids), cycle-safe. */
function nameTreeSize(lib: PdfLib, context: PDFContext, root: PDFObject | undefined): number {
  const seen = new Set<PDFObject>();
  let count = 0;
  const pending: (PDFObject | undefined)[] = [root];
  while (pending.length > 0) {
    const node = context.lookup(pending.pop());
    if (!(node instanceof lib.PDFDict) || seen.has(node)) continue;
    seen.add(node);
    const names = node.lookup(lib.PDFName.of('Names'));
    if (names instanceof lib.PDFArray) count += Math.floor(names.size() / 2);
    const kids = node.lookup(lib.PDFName.of('Kids'));
    if (kids instanceof lib.PDFArray) pushAll(pending, kids.asArray());
  }
  return count;
}

function catalogNames(lib: PdfLib, document: PDFDocument): PDFDictType | undefined {
  const names = document.catalog.lookup(lib.PDFName.of('Names'));
  return names instanceof lib.PDFDict ? names : undefined;
}

/** The document information dictionary and the catalog's XMP stream. */
export function removeMetadata(lib: PdfLib, document: PDFDocument): boolean {
  const context = document.context;
  const hadInfo = context.trailerInfo.Info !== undefined;
  context.trailerInfo.Info = undefined;
  const hadXmp = document.catalog.delete(lib.PDFName.of('Metadata'));
  return hadInfo || hadXmp;
}

/** Embedded page thumbnails (/Thumb). Returns how many pages had one. */
export function removeThumbnails(lib: PdfLib, document: PDFDocument): number {
  let count = 0;
  for (const page of document.getPages()) {
    if (page.node.delete(lib.PDFName.of('Thumb'))) count += 1;
  }
  return count;
}

/**
 * Attached files: the EmbeddedFiles name tree, the catalog's associated files
 * and file attachment annotations. Returns how many files and annotations.
 */
export function removeAttachments(lib: PdfLib, document: PDFDocument): number {
  const { context } = document;
  let count = 0;
  const names = catalogNames(lib, document);
  const embedded = lib.PDFName.of('EmbeddedFiles');
  if (names?.has(embedded)) {
    count += nameTreeSize(lib, context, names.get(embedded));
    names.delete(embedded);
  }
  document.catalog.delete(lib.PDFName.of('AF'));
  const subtype = lib.PDFName.of('Subtype');
  const attachment = lib.PDFName.of('FileAttachment');
  const annotsKey = lib.PDFName.of('Annots');
  for (const page of document.getPages()) {
    const annots = context.lookup(page.node.get(annotsKey));
    if (!(annots instanceof lib.PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i -= 1) {
      const annot = annots.lookup(i);
      if (annot instanceof lib.PDFDict && annot.get(subtype) === attachment) {
        annots.remove(i);
        count += 1;
      }
    }
  }
  return count;
}

function makeJavaScriptCleaner(lib: PdfLib, context: PDFContext) {
  const S = lib.PDFName.of('S');
  const JavaScript = lib.PDFName.of('JavaScript');
  const isScript = (value: PDFObject | undefined): boolean => {
    const action = context.lookup(value);
    return action instanceof lib.PDFDict && action.get(S) === JavaScript;
  };
  const single = ['OpenAction', 'A'].map((key) => lib.PDFName.of(key));
  const next = lib.PDFName.of('Next');
  const additional = lib.PDFName.of('AA');
  return (dict: PDFDictType): number => {
    let removed = 0;
    for (const key of single) {
      if (isScript(dict.get(key))) {
        dict.delete(key);
        removed += 1;
      }
    }
    const chained = dict.get(next);
    if (isScript(chained)) {
      dict.delete(next);
      removed += 1;
    } else {
      const list = context.lookup(chained);
      if (list instanceof lib.PDFArray) {
        for (let i = list.size() - 1; i >= 0; i -= 1) {
          if (isScript(list.get(i))) {
            list.remove(i);
            removed += 1;
          }
        }
      }
    }
    const triggers = context.lookup(dict.get(additional));
    if (triggers instanceof lib.PDFDict) {
      for (const [key, value] of triggers.entries()) {
        if (isScript(value)) {
          triggers.delete(key);
          removed += 1;
        }
      }
      if (triggers.keys().length === 0) dict.delete(additional);
    }
    return removed;
  };
}

/**
 * JavaScript: the document-level scripts and every action that runs a
 * script (open action, link and field actions, additional actions, chains).
 * Returns how many scripts were removed.
 */
export function removeJavaScript(lib: PdfLib, document: PDFDocument): number {
  const { context } = document;
  const JavaScript = lib.PDFName.of('JavaScript');
  let count = 0;
  const names = catalogNames(lib, document);
  if (names?.has(JavaScript)) {
    count += nameTreeSize(lib, context, names.get(JavaScript));
    names.delete(JavaScript);
  }
  const stripDict = makeJavaScriptCleaner(lib, context);
  forEachDict(lib, context, (dict) => {
    count += stripDict(dict);
  });
  return count;
}

/** Private application data (/PieceInfo) wherever it is. Returns how many. */
export function removePrivateData(lib: PdfLib, document: PDFDocument): number {
  const key = lib.PDFName.of('PieceInfo');
  let count = 0;
  forEachDict(lib, document.context, (dict) => {
    if (dict.delete(key)) count += 1;
  });
  return count;
}

/**
 * Removes JavaScript actions and/or private application data (/PieceInfo) in a
 * single pass over indirect objects when either or both are requested.
 */
export function cleanDocumentDicts(
  lib: PdfLib,
  document: PDFDocument,
  options: { removeJavaScript?: boolean; removePrivateData?: boolean },
): { scripts: number; privateData: number } {
  let scripts = 0;
  let privateData = 0;
  const doJs = Boolean(options.removeJavaScript);
  const doPrivate = Boolean(options.removePrivateData);
  if (!doJs && !doPrivate) return { scripts, privateData };

  const { context } = document;
  if (doJs) {
    const JavaScript = lib.PDFName.of('JavaScript');
    const names = catalogNames(lib, document);
    if (names?.has(JavaScript)) {
      scripts += nameTreeSize(lib, context, names.get(JavaScript));
      names.delete(JavaScript);
    }
  }
  const stripJs = doJs ? makeJavaScriptCleaner(lib, context) : null;
  const pieceInfo = doPrivate ? lib.PDFName.of('PieceInfo') : null;
  forEachDict(lib, context, (dict) => {
    if (stripJs) scripts += stripJs(dict);
    if (pieceInfo && dict.delete(pieceInfo)) privateData += 1;
  });
  return { scripts, privateData };
}
