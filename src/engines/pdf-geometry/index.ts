/**
 * Page geometry of a PDF: every page's boxes, rotation and user unit, and the
 * size a reader displays it at. Read with pdf-lib (loaded on first use),
 * without rendering anything. See README.md.
 */
import type * as PdfLibModule from 'pdf-lib';
import type { PDFContext, PDFDict, PDFDocument, PDFObject, PDFPageLeaf } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** A rectangle in points, normalised so width and height are never negative. */
export type Box = { x: number; y: number; width: number; height: number };

export type PageGeometry = {
  /** One-based. */
  number: number;
  /** Clockwise turn a reader applies: 0, 90, 180 or 270. */
  rotation: 0 | 90 | 180 | 270;
  /** Size of one unit in points; 1 unless the page says otherwise (PDF 1.6). */
  userUnit: number;
  /** The sheet. A page without one gets US Letter, as readers assume. */
  media: Box;
  /** The visible area, clipped to the media box. The media box when not set. */
  crop: Box;
  /** Set explicitly on the page (or inherited), rather than defaulting to the media box. */
  cropSet: boolean;
  /** Clipped to the media box; null when the page does not set one (it then equals the crop box). */
  bleed: Box | null;
  trim: Box | null;
  art: Box | null;
  /** The size a reader shows: the crop box, turned by the rotation, in points. */
  width: number;
  height: number;
};

export type PdfGeometry = {
  /** The file declares encryption. Geometry is still read where the file allows. */
  encrypted: boolean;
  pages: PageGeometry[];
};

const LETTER: Box = { x: 0, y: 0, width: 612, height: 792 };

type PdfLib = typeof PdfLibModule;

/**
 * The page objects of a document, in page order. pdf-lib's own walk follows
 * every `/Kids` entry recursively: a tree that lists one of its nodes twice at
 * each level names millions of pages in a file of 2 KB, and one that lists an
 * ancestor, or is thousands of levels deep, overflows the stack. Here each
 * node of the tree is entered once, without recursion. A page listed twice is
 * still counted twice, as readers show it.
 */
export function pageNodes(lib: PdfLib, document: PDFDocument): PDFPageLeaf[] {
  const { context } = document;
  const root = context.lookup(document.catalog.get(lib.PDFName.of(code`Pages`)));
  if (!(root instanceof lib.PDFDict)) return [];
  if (root instanceof lib.PDFPageLeaf) return [root];
  const pages: PDFPageLeaf[] = [];
  const entered = new Set<PDFObject>([root]);
  const kidsKey = lib.PDFName.of(code`Kids`);
  const kidsOf = (node: PDFDict) => {
    const value = context.lookup(node.get(kidsKey));
    return value instanceof lib.PDFArray ? value : undefined;
  };
  const stack: { kids: PdfLibModule.PDFArray | undefined; next: number }[] = [
    { kids: kidsOf(root), next: 0 },
  ];
  while (stack.length > 0) {
    const top = stack[stack.length - 1] as (typeof stack)[number];
    if (!top.kids || top.next >= top.kids.size()) {
      stack.pop();
      continue;
    }
    const kid = context.lookup(top.kids.get(top.next));
    top.next += 1;
    if (kid instanceof lib.PDFPageLeaf) pages.push(kid);
    else if (kid instanceof lib.PDFPageTree && !entered.has(kid)) {
      entered.add(kid);
      stack.push({ kids: kidsOf(kid), next: 0 });
    }
  }
  return pages;
}

/**
 * What each page-tree node inherits, by attribute: a tree thousands of levels
 * deep is then walked up once, not once for every page under it.
 */
const inheritedFrom = new WeakMap<PDFDict, Map<string, PDFObject | null>>();

/** A page attribute, from the page or the nearest ancestor that sets it. */
function inheritable(lib: PdfLib, node: PDFDict, key: string): PDFObject | undefined {
  const name = lib.PDFName.of(key);
  const walked = new Set<PDFDict>();
  let found: PDFObject | null = null;
  for (let current: PDFDict | undefined = node; current && !walked.has(current);) {
    const known = inheritedFrom.get(current)?.get(key);
    if (known !== undefined) {
      found = known;
      break;
    }
    walked.add(current);
    const value = current.get(name);
    if (value !== undefined) {
      found = value;
      break;
    }
    // A /Parent that is not a dictionary ends the walk; it does not make the page unreadable.
    const parent = current.get(lib.PDFName.of(code`Parent`));
    const resolved: PDFObject | undefined =
      parent instanceof lib.PDFRef ? current.context.lookup(parent) : parent;
    current = resolved instanceof lib.PDFDict ? resolved : undefined;
  }
  // The page itself is not remembered: only the nodes above it are shared.
  for (const ancestor of walked) {
    if (ancestor === node) continue;
    const known = inheritedFrom.get(ancestor) ?? new Map<string, PDFObject | null>();
    known.set(key, found);
    inheritedFrom.set(ancestor, known);
  }
  return found ?? undefined;
}

function rectangle(lib: PdfLib, context: PDFContext, value: unknown, unit: number): Box | null {
  const array = value instanceof lib.PDFRef ? context.lookup(value) : value;
  if (!(array instanceof lib.PDFArray) || array.size() !== 4) return null;
  const numbers: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const item = array.lookup(index);
    if (!(item instanceof lib.PDFNumber)) return null;
    const number = item.asNumber();
    if (!Number.isFinite(number)) return null;
    numbers.push(number * unit);
  }
  const [x1, y1, x2, y2] = numbers as [number, number, number, number];
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** The overlap of two boxes, or null when they do not overlap. */
export function intersect(a: Box, b: Box): Box | null {
  const left = Math.max(a.x, b.x);
  const bottom = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const top = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || top <= bottom) return null;
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

/** Readers ignore a /Rotate that is not a multiple of 90. */
export function normalizeRotate(value: number): 0 | 90 | 180 | 270 {
  if (!Number.isInteger(value) || value % 90 !== 0) return 0;
  return (((value % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

/** One page's geometry, from its page dictionary. */
export function pageGeometry(
  lib: PdfLib,
  context: PDFContext,
  node: PDFDict,
  number: number,
): PageGeometry {
  const name = (key: string) => lib.PDFName.of(key);
  const unitValue = node.lookup(name(code`UserUnit`));
  const userUnit =
    unitValue instanceof lib.PDFNumber && unitValue.asNumber() > 0 ? unitValue.asNumber() : 1;
  const media = rectangle(lib, context, inheritable(lib, node, code`MediaBox`), userUnit) ?? {
    ...LETTER,
    width: LETTER.width * userUnit,
    height: LETTER.height * userUnit,
  };
  const clip = (box: Box | null) => (box ? intersect(box, media) : null);
  const declaredCrop = clip(
    rectangle(lib, context, inheritable(lib, node, code`CropBox`), userUnit),
  );
  const crop = declaredCrop ?? media;
  const own = (key: string) => clip(rectangle(lib, context, node.get(name(key)), userUnit));
  const rotateValue = inheritable(lib, node, code`Rotate`);
  const rotateNumber =
    rotateValue instanceof lib.PDFRef ? context.lookup(rotateValue) : rotateValue;
  const rotation = normalizeRotate(
    rotateNumber instanceof lib.PDFNumber ? rotateNumber.asNumber() : 0,
  );
  const turned = rotation === 90 || rotation === 270;
  return {
    number,
    rotation,
    userUnit,
    media,
    crop,
    cropSet: declaredCrop !== null,
    bleed: own(code`BleedBox`),
    trim: own(code`TrimBox`),
    art: own(code`ArtBox`),
    width: turned ? crop.height : crop.width,
    height: turned ? crop.width : crop.height,
  };
}

/** Geometry of every page of a document already open with pdf-lib. */
export async function describeGeometry(
  document: PDFDocument,
  options: { signal?: AbortSignal } = {},
): Promise<PageGeometry[]> {
  const lib = await import('pdf-lib');
  const pages = pageNodes(lib, document);
  const result: PageGeometry[] = [];
  for (let index = 0; index < pages.length; index += 1) {
    if (index % 500 === 0) options.signal?.throwIfAborted();
    result.push(pageGeometry(lib, document.context, pages[index] as PDFPageLeaf, index + 1));
  }
  return result;
}

/**
 * Opens a PDF and reads the geometry of every page. Encryption does not stop
 * it, because page sizes are not encrypted; but a file that keeps its page
 * list inside encrypted streams cannot be read, and says so. A damaged file
 * or one with no pages is refused with a ToolError.
 */
export async function readGeometry(
  data: Uint8Array | ArrayBuffer,
  options: { signal?: AbortSignal } = {},
): Promise<PdfGeometry> {
  const lib = await import('pdf-lib');
  options.signal?.throwIfAborted();
  let document: PDFDocument;
  try {
    document = await lib.PDFDocument.load(data, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch (cause) {
    throw new ToolError(s.unreadable, { detail: s.mayBeDamaged, cause });
  }
  const encrypted = document.isEncrypted;
  let pages: PageGeometry[];
  try {
    pages = await describeGeometry(document, options);
  } catch (cause) {
    if (options.signal?.aborted) throw cause;
    throw encrypted
      ? new ToolError(s.encryptedUnreadable, { detail: s.encryptedHelp, cause })
      : new ToolError(s.unreadable, { detail: s.mayBeDamaged, cause });
  }
  if (pages.length === 0) {
    throw encrypted
      ? new ToolError(s.encryptedUnreadable, { detail: s.encryptedHelp })
      : new ToolError(s.noPages);
  }
  return { encrypted, pages };
}
