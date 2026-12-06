/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a PDF dictionary name or operator (XObject, Resources, BI), not text anyone reads. */
/*
 * What a page that is kept may bring with it.
 *
 * A PDF page lists the pictures, forms and patterns it may draw in a
 * resources dictionary, and many writers give every page the same one: page 1
 * then "has" the photograph that only page 2 draws. Copying page 1 would copy
 * that photograph into the redacted file, where no viewer shows it and any
 * extraction tool finds it.
 *
 * So before a kept page is copied, its resources are cut down to what its own
 * drawing instructions name. The names are read from the content streams with
 * a tokenizer that leans the safe way: a name anywhere in the instructions
 * counts as used, so nothing a page draws is ever dropped, and a page whose
 * instructions cannot be read in full is not cut down at all: it is reported
 * as unverifiable, and the tool flattens it instead of trusting it.
 */
import type * as PdfLib from 'pdf-lib';
import type { PDFContext, PDFDict, PDFObject, PDFPageLeaf, PDFStream } from 'pdf-lib';

type Lib = typeof PdfLib;

/** A page's drawing instructions could not be read in full, so it cannot be checked. */
export class Unverifiable extends Error {
  constructor() {
    super('unverifiable');
    this.name = 'Unverifiable';
  }
}

/** The resource kinds that can hold content of another page: pictures, forms, patterns, states and fonts. */
const CONTENT_KINDS = ['XObject', 'Pattern', 'Shading', 'Properties', 'ExtGState', 'Font'];

/** Entries on a kept stream that describe the file or the program that made it. */
const STREAM_PRIVATE = ['Metadata', 'PieceInfo', 'LastModified'];

const WHITE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
// ( ) < > [ ] { } / %
const DELIMITER = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

/**
 * A name as its bytes, one character each, with `#xx` escapes undone. Names in
 * the instructions and names in a dictionary are both brought to this form
 * before they are compared, so an escape or a byte above 127 written two ways
 * still matches.
 */
export function plainName(written: string): string {
  return written.replace(/#([0-9a-fA-F]{2})/g, (_escape, pair: string) =>
    String.fromCharCode(Number.parseInt(pair, 16)),
  );
}

/**
 * Every name (`/Im1`, `/GS0`) in a content stream, without its slash and with
 * `#xx` escapes decoded. Strings and comments are skipped, since a slash
 * inside one is text, not a name. Throws `Unverifiable` for a stream with an
 * inline image: its binary data has no reliable end, so what follows it
 * cannot be read with certainty.
 */
export function contentNames(bytes: Uint8Array): Set<string> {
  const names = new Set<string>();
  const end = bytes.length;
  let at = 0;
  while (at < end) {
    const byte = bytes[at]!;
    if (WHITE.has(byte)) {
      at += 1;
    } else if (byte === 0x25) {
      // A comment runs to the end of the line.
      while (at < end && bytes[at] !== 0x0a && bytes[at] !== 0x0d) at += 1;
    } else if (byte === 0x28) {
      // A literal string: parentheses nest, and a backslash takes the next byte with it.
      let depth = 1;
      at += 1;
      while (at < end && depth > 0) {
        const inner = bytes[at]!;
        if (inner === 0x5c) at += 1;
        else if (inner === 0x28) depth += 1;
        else if (inner === 0x29) depth -= 1;
        at += 1;
      }
    } else if (byte === 0x3c && bytes[at + 1] === 0x3c) {
      // "<<" opens a dictionary, whose keys and values are read like anything else.
      at += 2;
    } else if (byte === 0x3c) {
      // A hex string.
      while (at < end && bytes[at] !== 0x3e) at += 1;
      at += 1;
    } else if (byte === 0x2f) {
      let stop = at + 1;
      while (stop < end && !WHITE.has(bytes[stop]!) && !DELIMITER.has(bytes[stop]!)) stop += 1;
      let written = '';
      for (let index = at + 1; index < stop; index += 1) {
        written += String.fromCharCode(bytes[index]!);
      }
      names.add(plainName(written));
      at = stop;
    } else if (DELIMITER.has(byte)) {
      at += 1;
    } else {
      let stop = at;
      while (stop < end && !WHITE.has(bytes[stop]!) && !DELIMITER.has(bytes[stop]!)) stop += 1;
      // "BI" as a whole word begins an inline image.
      if (stop - at === 2 && byte === 0x42 && bytes[at + 1] === 0x49) throw new Unverifiable();
      at = stop;
    }
  }
  return names;
}

/** True when a DecodeParms dictionary asks for a predictor pdf-lib does not apply. */
function usesPredictor(lib: Lib, params: PDFObject | undefined): boolean {
  if (params instanceof lib.PDFDict) {
    const predictor = params.lookup(lib.PDFName.of('Predictor'));
    return predictor instanceof lib.PDFNumber && predictor.asNumber() > 1;
  }
  if (params instanceof lib.PDFArray) {
    for (let index = 0; index < params.size(); index += 1) {
      if (usesPredictor(lib, params.lookup(index))) return true;
    }
  }
  return false;
}

/** The decoded bytes of a stream as a file holds it, or `Unverifiable` when its filter is unknown. */
function decoded(lib: Lib, stream: PDFStream): Uint8Array {
  if (!(stream instanceof lib.PDFRawStream)) throw new Unverifiable();
  // External stream data or a Flate/LZW predictor cannot be decoded faithfully by pdf-lib.
  if (stream.dict.lookup(lib.PDFName.of('F')) !== undefined) throw new Unverifiable();
  if (usesPredictor(lib, stream.dict.lookup(lib.PDFName.of('DecodeParms')))) {
    throw new Unverifiable();
  }
  try {
    return lib.decodePDFRawStream(stream).decode();
  } catch {
    throw new Unverifiable();
  }
}

/** A dictionary key in the form `contentNames` gives names in. */
function plain(name: PdfLib.PDFName): string {
  // asString is the name as a file writes it: a slash, then its bytes with escapes.
  return plainName(name.asString().slice(1));
}

type State = {
  lib: Lib;
  context: PDFContext;
  stripMetadata: boolean;
  /** Forms, patterns and Type 3 fonts already cut down: each is done once. */
  done: Set<PDFObject>;
  /** Streams or fonts whose instructions could not be read: every page using one is unverifiable. */
  failed: Set<PDFObject>;
  /** The names a stream's own instructions use, read once. */
  names: Map<PDFStream, Set<string>>;
};

function namesOf(state: State, stream: PDFStream): Set<string> {
  let names = state.names.get(stream);
  if (!names) {
    names = contentNames(decoded(state.lib, stream));
    state.names.set(stream, names);
  }
  return names;
}

function isForm(lib: Lib, value: PDFObject | undefined): value is PDFStream {
  return (
    value instanceof lib.PDFStream &&
    value.dict.lookup(lib.PDFName.of('Subtype')) === lib.PDFName.of('Form')
  );
}

function isTilingPattern(lib: Lib, value: PDFObject | undefined): value is PDFStream {
  if (!(value instanceof lib.PDFStream)) return false;
  const type = value.dict.lookup(lib.PDFName.of('PatternType'));
  return type instanceof lib.PDFNumber && type.asNumber() === 1;
}

function isType3Font(lib: Lib, value: PDFObject | undefined): value is PDFDict {
  return (
    value instanceof lib.PDFDict &&
    value.lookup(lib.PDFName.of('Subtype')) === lib.PDFName.of('Type3')
  );
}

/** The glyph streams of a Type 3 font, or `Unverifiable` if any entry is not a stream. */
function charProcsOf(lib: Lib, context: PDFContext, font: PDFDict): PDFStream[] {
  const procs = font.lookup(lib.PDFName.of('CharProcs'));
  if (!(procs instanceof lib.PDFDict)) return [];
  const streams: PDFStream[] = [];
  for (const [, entry] of procs.entries()) {
    const target = context.lookup(entry);
    if (target instanceof lib.PDFStream) streams.push(target);
    else if (target !== undefined) throw new Unverifiable();
  }
  return streams;
}

/** The soft-mask form of an ExtGState dictionary, if it has one. */
function softMaskForm(lib: Lib, stateDict: PDFDict): PDFStream | undefined {
  const smask = stateDict.lookup(lib.PDFName.of('SMask'));
  if (!(smask instanceof lib.PDFDict)) return undefined;
  const group = smask.lookup(lib.PDFName.of('G'));
  return isForm(lib, group) ? group : undefined;
}

function stripStreamPrivate(state: State, stream: PDFStream): void {
  if (!state.stripMetadata) return;
  for (const key of STREAM_PRIVATE) stream.dict.delete(state.lib.PDFName.of(key));
}

/**
 * The resources `used` needs out of `resources`, as a new dictionary: the
 * content kinds hold only the entries named, every other kind is carried over
 * as it is. Forms, tiling patterns, soft masks and Type 3 fonts among the kept
 * entries are cut down in turn. One with no resources of its own draws with
 * the ones it is used under, so its names are added to `used` before anything
 * is cut.
 */
function cut(state: State, resources: PDFDict | undefined, used: Set<string>): PDFDict {
  const { lib, context } = state;
  const result = context.obj({});
  if (!resources) return result;
  const kind = (key: string) => {
    const value = resources.lookup(lib.PDFName.of(key));
    return value instanceof lib.PDFDict ? value : undefined;
  };

  // Forms, tiling patterns, soft masks and Type 3 fonts that borrow these resources widen `used`.
  const borrowed = new Set<PDFObject>();
  for (let grew = true; grew;) {
    grew = false;
    const addFrom = (stream: PDFStream) => {
      for (const inner of namesOf(state, stream)) {
        if (!used.has(inner)) {
          used.add(inner);
          grew = true;
        }
      }
    };
    const objects = kind('XObject');
    if (objects) {
      for (const [name, entry] of objects.entries()) {
        if (!used.has(plain(name))) continue;
        const value = context.lookup(entry);
        if (!isForm(lib, value) || borrowed.has(value)) continue;
        if (value.dict.lookup(lib.PDFName.of('Resources')) instanceof lib.PDFDict) continue;
        borrowed.add(value);
        addFrom(value);
      }
    }
    const patterns = kind('Pattern');
    if (patterns) {
      for (const [name, entry] of patterns.entries()) {
        if (!used.has(plain(name))) continue;
        const value = context.lookup(entry);
        if (!isTilingPattern(lib, value) || borrowed.has(value)) continue;
        if (value.dict.lookup(lib.PDFName.of('Resources')) instanceof lib.PDFDict) continue;
        borrowed.add(value);
        addFrom(value);
      }
    }
    const states = kind('ExtGState');
    if (states) {
      for (const [name, entry] of states.entries()) {
        if (!used.has(plain(name))) continue;
        const value = context.lookup(entry);
        if (!(value instanceof lib.PDFDict)) continue;
        const group = softMaskForm(lib, value);
        if (!group || borrowed.has(group)) continue;
        if (group.dict.lookup(lib.PDFName.of('Resources')) instanceof lib.PDFDict) continue;
        borrowed.add(group);
        addFrom(group);
      }
    }
    const fonts = kind('Font');
    if (fonts) {
      for (const [name, entry] of fonts.entries()) {
        if (!used.has(plain(name))) continue;
        const value = context.lookup(entry);
        if (!isType3Font(lib, value) || borrowed.has(value)) continue;
        if (value.lookup(lib.PDFName.of('Resources')) instanceof lib.PDFDict) continue;
        borrowed.add(value);
        for (const proc of charProcsOf(lib, context, value)) addFrom(proc);
      }
    }
  }

  for (const [key, value] of resources.entries()) {
    const name = plain(key);
    const entries = CONTENT_KINDS.includes(name) ? kind(name) : undefined;
    if (!entries) {
      result.set(key, value);
      continue;
    }
    const kept = context.obj({});
    for (const [entryName, entry] of entries.entries()) {
      if (!used.has(plain(entryName))) continue;
      kept.set(entryName, entry);
      const target = context.lookup(entry);
      if (target instanceof lib.PDFStream) stripStreamPrivate(state, target);
      if (isForm(lib, target) || isTilingPattern(lib, target)) {
        cutStream(state, target);
      } else if (name === 'ExtGState' && target instanceof lib.PDFDict) {
        const group = softMaskForm(lib, target);
        if (group) {
          stripStreamPrivate(state, group);
          cutStream(state, group);
        }
      } else if (name === 'Font' && isType3Font(lib, target)) {
        cutType3(state, target);
      }
    }
    result.set(key, kept);
  }
  return result;
}

/** Cuts a form or tiling pattern's own resources down to what its instructions name. */
function cutStream(state: State, stream: PDFStream): void {
  const { lib } = state;
  if (state.failed.has(stream)) throw new Unverifiable();
  if (state.done.has(stream)) return;
  state.done.add(stream);
  stripStreamPrivate(state, stream);
  const own = stream.dict.lookup(lib.PDFName.of('Resources'));
  // Without resources of its own it draws with its user's, which `cut` has already widened.
  if (!(own instanceof lib.PDFDict)) return;
  try {
    const used = new Set(namesOf(state, stream));
    stream.dict.set(lib.PDFName.of('Resources'), cut(state, own, used));
  } catch (error) {
    state.failed.add(stream);
    throw error;
  }
}

/** Cuts a Type 3 font's own resources down to what its glyph streams name. */
function cutType3(state: State, font: PDFDict): void {
  const { lib, context } = state;
  if (state.failed.has(font)) throw new Unverifiable();
  if (state.done.has(font)) return;
  state.done.add(font);
  const own = font.lookup(lib.PDFName.of('Resources'));
  if (!(own instanceof lib.PDFDict)) return;
  try {
    const used = new Set<string>();
    for (const proc of charProcsOf(lib, context, font)) {
      for (const name of namesOf(state, proc)) used.add(name);
    }
    font.set(lib.PDFName.of('Resources'), cut(state, own, used));
  } catch (error) {
    state.failed.add(font);
    throw error;
  }
}

/** Cuts every appearance stream on the page's annotations, and widens `used` for any that borrow. */
function pruneAnnotations(state: State, page: PDFPageLeaf, used: Set<string>): void {
  const { lib, context } = state;
  const annots = context.lookup(page.get(lib.PDFName.of('Annots')));
  if (!(annots instanceof lib.PDFArray)) return;
  const handleStream = (stream: PDFStream) => {
    stripStreamPrivate(state, stream);
    if (stream.dict.lookup(lib.PDFName.of('Resources')) instanceof lib.PDFDict) {
      cutStream(state, stream);
    } else {
      for (const name of namesOf(state, stream)) used.add(name);
    }
  };
  for (let index = 0; index < annots.size(); index += 1) {
    const annot = annots.lookup(index);
    if (!(annot instanceof lib.PDFDict)) continue;
    const da = annot.lookup(lib.PDFName.of('DA'));
    if (da instanceof lib.PDFString || da instanceof lib.PDFHexString) {
      for (const name of contentNames(new TextEncoder().encode(da.decodeText()))) used.add(name);
    }
    const ap = annot.lookup(lib.PDFName.of('AP'));
    if (ap instanceof lib.PDFDict) {
      for (const [, entry] of ap.entries()) {
        const target = context.lookup(entry);
        if (target instanceof lib.PDFStream) {
          handleStream(target);
        } else if (target instanceof lib.PDFDict) {
          for (const [, sub] of target.entries()) {
            const stream = context.lookup(sub);
            if (stream instanceof lib.PDFStream) handleStream(stream);
          }
        }
      }
    }
    const mk = annot.lookup(lib.PDFName.of('MK'));
    if (mk instanceof lib.PDFDict) {
      for (const key of ['I', 'RI', 'IX']) {
        const icon = mk.lookup(lib.PDFName.of(key));
        if (isForm(lib, icon)) {
          handleStream(icon);
        } else if (icon instanceof lib.PDFStream) {
          stripStreamPrivate(state, icon);
        }
      }
    }
  }
}

export type Pruner = {
  /**
   * Gives the page a resources dictionary of its own holding only what it
   * draws. Throws `Unverifiable`, leaving the page's own entry as it was, when
   * its instructions cannot be read in full.
   */
  prune(page: PDFPageLeaf): void;
};

/** A pruner for one document. Forms shared between pages are cut down once. */
export function createPruner(
  lib: Lib,
  context: PDFContext,
  options: { stripMetadata?: boolean } = {},
): Pruner {
  const state: State = {
    lib,
    context,
    stripMetadata: options.stripMetadata ?? false,
    done: new Set(),
    failed: new Set(),
    names: new Map(),
  };
  return {
    prune(page) {
      const contents = context.lookup(page.get(lib.PDFName.of('Contents')));
      const streams: PDFStream[] = [];
      if (contents instanceof lib.PDFStream) streams.push(contents);
      else if (contents instanceof lib.PDFArray) {
        for (let index = 0; index < contents.size(); index += 1) {
          const part = contents.lookup(index);
          if (part instanceof lib.PDFStream) streams.push(part);
          else if (part !== undefined) throw new Unverifiable();
        }
      } else if (contents !== undefined) throw new Unverifiable();

      const used = new Set<string>();
      for (const stream of streams) for (const name of namesOf(state, stream)) used.add(name);
      pruneAnnotations(state, page, used);
      const inherited = page.getInheritableAttribute(lib.PDFName.of('Resources'));
      const resources = context.lookup(inherited);
      const pruned = cut(state, resources instanceof lib.PDFDict ? resources : undefined, used);
      page.set(lib.PDFName.of('Resources'), pruned);
    },
  };
}
