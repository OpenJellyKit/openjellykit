/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a PDF dictionary name (Annots, Dests, Kids), not text anyone reads. */
import type { PDFDict, PDFDocument, PDFObject, PDFPage, PDFRef } from 'pdf-lib';

/** Copies the pages at `indices` (0-based, repeats allowed) into `target`, ready for `addPage`. */
export type PageCopier = (target: PDFDocument, indices: readonly number[]) => PDFPage[];

/**
 * Prepares to copy pages out of `source`. Use this instead of
 * `PDFDocument.copyPages`.
 *
 * pdf-lib's copier follows every reference it meets. A link to page 9, a form
 * field that also appears on page 9, or a note pointing back at its own page
 * all lead to a page object, and the copier answers by copying that page again
 * in full: an orphan no viewer shows, with all its text and images in the file.
 * Links then point at the orphans instead of the real pages.
 *
 * This copier knows which pages were asked for. A reference to one of them
 * becomes a reference to its copy, so links keep working. Anything that belongs
 * to another page, or to the document as a whole, is left behind.
 *
 * `source` is modified along the way, so load it for this purpose only.
 *
 * pdf/split-pdf and pdf/merge-pdf still carry their own copies of this file
 * from before this engine existed. Keep all three identical until they move
 * onto the engine.
 */
export async function pageCopier(source: PDFDocument): Promise<PageCopier> {
  const {
    PDFArray,
    PDFCatalog,
    PDFDict,
    PDFHexString,
    PDFName,
    PDFNull,
    PDFPage,
    PDFPageLeaf,
    PDFPageTree,
    PDFRef,
    PDFStream,
    PDFString,
  } = await import('pdf-lib');
  const key = PDFName.of;
  const { context, catalog } = source;
  await source.flush();
  const pages = source.getPages();

  /** What each page lists in /Annots: references, as a rule. */
  const annotations = pages.map((page) => {
    const list = page.node.lookup(key('Annots'));
    return list instanceof PDFArray ? list.asArray() : [];
  });
  /** Annotation -> the pages (by index) that list it. */
  const listedOn = new Map<PDFObject, number[]>();
  for (const [index, list] of annotations.entries()) {
    for (const entry of list) listedOn.set(entry, [...(listedOn.get(entry) ?? []), index]);
  }

  // The structure tree (headings, reading order, alt text) describes every page
  // at once, so no part of it may travel with a single page.
  const structure = new Set<PDFObject>();
  const unvisited = [catalog.lookup(key('StructTreeRoot'))];
  while (unvisited.length > 0) {
    const node = unvisited.pop();
    if (!(node instanceof PDFDict) || structure.has(node)) continue;
    structure.add(node);
    const kids = node.lookup(key('K'));
    for (const kid of kids instanceof PDFArray ? kids.asArray() : [kids]) {
      unvisited.push(context.lookup(kid));
    }
  }

  const nameOf = (object: PDFObject | undefined): string | undefined =>
    object instanceof PDFName || object instanceof PDFString || object instanceof PDFHexString
      ? object.decodeText()
      : undefined;

  /** Named destinations are kept in the catalog, which is not copied, so they are read here. */
  const readNamedDestinations = (): Map<string, PDFObject> => {
    const found = new Map<string, PDFObject>();
    const byName = catalog.lookup(key('Dests'));
    if (byName instanceof PDFDict) {
      for (const [name, destination] of byName.entries()) found.set(name.decodeText(), destination);
    }
    const names = catalog.lookup(key('Names'));
    const nodes = [names instanceof PDFDict ? names.lookup(key('Dests')) : undefined];
    const seen = new Set<PDFObject>();
    while (nodes.length > 0) {
      const node = nodes.pop();
      if (!(node instanceof PDFDict) || seen.has(node)) continue;
      seen.add(node);
      const pairs = node.lookup(key('Names'));
      if (pairs instanceof PDFArray) {
        for (let at = 0; at + 1 < pairs.size(); at += 2) {
          const name = nameOf(pairs.lookup(at));
          if (name !== undefined) found.set(name, pairs.get(at + 1));
        }
      }
      const kids = node.lookup(key('Kids'));
      if (kids instanceof PDFArray)
        for (const kid of kids.asArray()) nodes.push(context.lookup(kid));
    }
    return found;
  };
  let namedDestinations: Map<string, PDFObject> | undefined;

  /**
   * The page an annotation jumps to, if it jumps to one in this document. A
   * destination given by name is replaced with the page and position the name
   * stands for, because the copy will not have the list of names.
   */
  const jumpTarget = (annotation: PDFDict): PDFObject | undefined => {
    const action = annotation.lookup(key('A'));
    const goTo = action instanceof PDFDict && action.lookup(key('S')) === key('GoTo');
    const holder = goTo ? action : annotation;
    const entry = key(goTo ? 'D' : 'Dest');
    let destination = holder.lookup(entry);
    const name = nameOf(destination);
    if (name !== undefined) {
      namedDestinations ??= readNamedDestinations();
      destination = context.lookup(namedDestinations.get(name));
      if (destination instanceof PDFDict) destination = destination.lookup(key('D'));
      if (destination instanceof PDFArray) holder.set(entry, destination);
    }
    return destination instanceof PDFArray && destination.size() > 0
      ? destination.get(0)
      : undefined;
  };

  return (target, indices) => {
    const chosen = indices.map((index) => {
      const page = pages[index];
      if (!page) throw new RangeError(`There is no page ${index + 1} to copy.`);
      return { index, page };
    });
    const wanted = new Set(indices);
    /** Source object or reference -> what stands for it in `target`. */
    const copies = new Map<PDFObject, PDFObject>();
    /** Source arrays that are copied from a version of themselves with entries left out. */
    const thinned = new Map<PDFObject, PDFObject>();

    // Give each page's copy its place before copying anything, so that whatever
    // points at a page can be pointed at the copy. A page asked for twice gets
    // a second place later; links go to the first.
    const places = new Map<number, PDFRef>();
    for (const { index, page } of chosen) {
      if (places.has(index)) continue;
      const place = target.context.nextRef();
      places.set(index, place);
      copies.set(page.ref, place);
    }

    /** Every annotation on these pages and, for a form field, each field above it. */
    const lineage = new Set<PDFDict>();
    const shown = new Map<number, PDFObject[]>();
    for (const index of wanted) {
      const kept = (annotations[index] ?? []).filter((entry) => {
        const annotation = context.lookup(entry);
        if (!(annotation instanceof PDFDict)) return false;
        const jumpsTo = jumpTarget(annotation);
        // A link to a page that is not coming along has nowhere to go.
        const dead =
          annotation.lookup(key('Subtype')) === key('Link') &&
          jumpsTo instanceof PDFRef &&
          !copies.has(jumpsTo);
        if (dead) return false;
        let node: PDFObject | undefined = annotation;
        while (node instanceof PDFDict && !lineage.has(node)) {
          lineage.add(node);
          node = node.lookup(key('Parent'));
        }
        return true;
      });
      shown.set(index, kept);
    }
    // Form fields hang from a tree, and its other branches hold the fields, and
    // so the filled-in values, of pages that were not asked for. Those are left
    // out. They leave a gap instead of closing up, because a field's export
    // values (/Opt) are matched to its children by position.
    for (const field of lineage) {
      const kids = field.lookup(key('Kids'));
      if (!(kids instanceof PDFArray)) continue;
      const withGaps = kids.asArray().map((kid) => {
        const child = context.lookup(kid);
        return child instanceof PDFDict && lineage.has(child) ? kid : PDFNull;
      });
      thinned.set(kids, context.obj(withGaps));
    }

    /** True for what a page may point at but does not own. Such things are not copied. */
    const isElsewhere = (ref: PDFObject, value: PDFObject): boolean =>
      // Another page, or the tree that holds them all. (The pages asked for
      // were given their places above and never get this far.)
      value instanceof PDFPageLeaf ||
      value instanceof PDFPageTree ||
      value instanceof PDFCatalog ||
      structure.has(value) ||
      // An annotation that sits only on pages that were not asked for.
      (listedOn.get(ref)?.every((index) => !wanted.has(index)) ?? false);

    const fill = (clone: PDFDict, original: PDFDict): void => {
      for (const [name, value] of original.entries()) {
        const copied = copy(value);
        // A null entry means the same as a missing one.
        if (copied === PDFNull) clone.delete(name);
        else clone.set(name, copied);
      }
    };

    const copy = (object: PDFObject): PDFObject => {
      const original = thinned.get(object) ?? object;
      const done = copies.get(original);
      if (done) return done;

      if (original instanceof PDFRef) {
        const value = context.lookup(original);
        if (!value || isElsewhere(original, value)) {
          copies.set(original, PDFNull);
          return PDFNull;
        }
        const ref = target.context.nextRef();
        copies.set(original, ref);
        target.context.assign(ref, copy(value));
        return ref;
      }
      if (original instanceof PDFDict) {
        const clone = original.clone(target.context);
        copies.set(original, clone);
        fill(clone, original);
        return clone;
      }
      if (original instanceof PDFArray) {
        const clone = original.clone(target.context);
        copies.set(original, clone);
        for (let at = 0; at < original.size(); at += 1) clone.set(at, copy(original.get(at)));
        return clone;
      }
      if (original instanceof PDFStream) {
        const clone = original.clone(target.context);
        copies.set(original, clone);
        fill(clone.dict, original.dict);
        return clone;
      }
      return original.clone();
    };

    return chosen.map(({ index, page }) => {
      const leaf = page.node.clone();
      // Settings a page inherits from the page tree have to be written onto it,
      // because the tree is not copied.
      for (const inherited of PDFPageLeaf.InheritableEntries) {
        const value = leaf.getInheritableAttribute(key(inherited));
        if (value && !leaf.get(key(inherited))) leaf.set(key(inherited), value);
      }
      // These point back into structures that span the document: the page tree,
      // article threads and document parts.
      for (const upward of ['Parent', 'B', 'DPart']) leaf.delete(key(upward));
      const kept = shown.get(index) ?? [];
      if (kept.length > 0) leaf.set(key('Annots'), context.obj(kept));
      else leaf.delete(key('Annots'));

      const copied = leaf.clone(target.context);
      fill(copied, leaf);
      const place = places.get(index) ?? target.context.nextRef();
      places.delete(index);
      target.context.assign(place, copied);
      return PDFPage.of(copied, place, target);
    });
  };
}
