/**
 * PDF page geometry: the boxes of a page, sides as a person sees them on a
 * rotated page, fitting one size into another, and rewriting a page's size
 * without re-rendering it. See README.md for the API and its rules.
 *
 * pdf-lib is imported inside the functions that need it, so importing this
 * module costs a page nothing until a page is actually changed.
 */
import type { PDFPage } from 'pdf-lib';
import { normalizeRotation } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** A rectangle in PDF user space: lower-left corner, then width and height, in points. */
export type Box = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };
/** Amounts per side of a page, in points. */
export type Sides = { top: number; right: number; bottom: number; left: number };
export type LengthUnit = 'mm' | 'in' | 'pt';

/** Points (1/72 inch) in one of each unit. */
export const POINTS_PER: Record<LengthUnit, number> = { mm: 72 / 25.4, in: 72, pt: 1 };
/** The largest page side PDF allows without a UserUnit: 200 inches. */
export const MAX_PAGE_SIDE = 14_400;
/** The smallest page side PDF allows. */
export const MIN_PAGE_SIDE = 3;

/** A length in points. */
export function toPoints(value: number, unit: LengthUnit): number {
  return value * POINTS_PER[unit];
}

/** Points to millimetres, rounded to one decimal, for messages. */
export function pointsToMm(points: number): number {
  return Math.round((points / POINTS_PER.mm) * 10) / 10;
}

/** A length typed by a person: finite and not negative, or a ToolError naming it. */
export function checkLength(value: number, what: string): number {
  if (!Number.isFinite(value)) throw new ToolError(s.notANumber(what));
  if (value < 0) throw new ToolError(s.negative(what));
  return value;
}

/** Throws a ToolError when a page of this size could not be written. */
export function checkPageSize(size: Size): void {
  const { width, height } = size;
  if (width > MAX_PAGE_SIDE + 1e-6 || height > MAX_PAGE_SIDE + 1e-6) {
    throw new ToolError(s.pageTooLarge(pointsToMm(width), pointsToMm(height)), {
      detail: s.pageTooLargeDetail,
    });
  }
  if (!(width >= MIN_PAGE_SIDE - 1e-6) || !(height >= MIN_PAGE_SIDE - 1e-6)) {
    throw new ToolError(s.pageTooSmall(pointsToMm(width), pointsToMm(height)), {
      detail: s.pageTooSmallDetail,
    });
  }
}

/** The same rectangle with a positive width and height, whichever corners it was written from. */
export function normalizeBox(box: Box): Box {
  return {
    x: Math.min(box.x, box.x + box.width),
    y: Math.min(box.y, box.y + box.height),
    width: Math.abs(box.width),
    height: Math.abs(box.height),
  };
}

/** The overlap of two boxes, or null when they do not overlap. */
export function intersectBoxes(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** Width and height as the page is shown, after its rotation. */
export function displayedSize(size: Size, rotation: number): Size {
  return normalizeRotation(rotation) % 180 === 0
    ? { width: size.width, height: size.height }
    : { width: size.height, height: size.width };
}

/**
 * Sides as a person sees them on a page turned clockwise by `rotation`, mapped
 * to the sides of the page's own (unrotated) coordinate space. On a page turned
 * 90 degrees, what shows at the top is the page's own left edge.
 */
export function unrotateSides(sides: Sides, rotation: number): Sides {
  const { top, right, bottom, left } = sides;
  switch (normalizeRotation(rotation)) {
    case 90:
      return { left: top, top: right, right: bottom, bottom: left };
    case 180:
      return { bottom: top, left: right, top: bottom, right: left };
    case 270:
      return { right: top, bottom: right, left: bottom, top: left };
    default:
      return { top, right, bottom, left };
  }
}

/** A box moved in by `sides` (negative amounts move out). Null when nothing would be left. */
export function insetBox(box: Box, sides: Sides): Box | null {
  const width = box.width - sides.left - sides.right;
  const height = box.height - sides.top - sides.bottom;
  if (!(width > 0) || !(height > 0)) return null;
  return { x: box.x + sides.left, y: box.y + sides.bottom, width, height };
}

/** How to place one size centred inside another: a uniform scale and the lower-left offset. */
export type Placement = { scale: number; x: number; y: number };

/**
 * Fits `content` inside `target` keeping its proportions, centred. With
 * `enlarge: false` content that already fits keeps its size and is only centred.
 */
export function fitInside(
  content: Size,
  target: Size,
  options: { enlarge?: boolean } = {},
): Placement {
  let scale = Math.min(target.width / content.width, target.height / content.height);
  if (options.enlarge === false) scale = Math.min(scale, 1);
  return {
    scale,
    x: (target.width - content.width * scale) / 2,
    y: (target.height - content.height * scale) / 2,
  };
}

export type PageGeometry = {
  /** The media box, normalised. */
  media: Box;
  /** What a viewer shows: the crop box clipped to the media box. */
  visible: Box;
  /** Clockwise rotation: 0, 90, 180 or 270. */
  rotation: number;
};

/** A page's boxes and rotation, inherited values included. */
export function readGeometry(page: PDFPage): PageGeometry {
  const media = normalizeBox(page.getMediaBox());
  const crop = normalizeBox(page.getCropBox());
  return {
    media,
    visible: intersectBoxes(media, crop) ?? media,
    rotation: normalizeRotation(page.getRotation().angle),
  };
}

/** PDF dictionary keys, not words. */
const PRINT_BOXES = [code`BleedBox`, code`TrimBox`, code`ArtBox`];
const POSITION_KEYS = [code`Rect`, code`QuadPoints`, code`Vertices`, code`L`, code`CL`];
const INK_LIST = code`InkList`;
const RD = code`RD`;

/**
 * Sets the crop box, the region viewers and printers show. Bleed, trim and art
 * boxes are removed so that no box disagrees with it; they then default to the
 * crop box. The content outside stays in the file, hidden.
 */
export async function setCropBox(page: PDFPage, box: Box): Promise<void> {
  const { PDFName } = await import('pdf-lib');
  page.setCropBox(box.x, box.y, box.width, box.height);
  for (const name of PRINT_BOXES) page.node.delete(PDFName.of(name));
}

/**
 * The affine map x' = scale·x + dx, y' = scale·y + dy. The identity is
 * `{ scale: 1, dx: 0, dy: 0 }`.
 */
export type Transform = { scale: number; dx: number; dy: number };

/**
 * Gives a page a new media box (and the same crop box), without re-rendering:
 * its content is clipped to `clip` (in its old coordinates), so nothing that
 * was hidden comes into view, then moved by `transform`. Annotation positions
 * (links, comments, form widgets) move with it. Bleed, trim and art boxes are
 * removed. The rotation is kept.
 */
export async function reshapePage(
  page: PDFPage,
  options: { box: Box; clip: Box; transform?: Transform },
): Promise<void> {
  const lib = await import('pdf-lib');
  const { PDFArray, PDFContentStream, PDFDict, PDFName, PDFNumber } = lib;
  const transform = options.transform ?? { scale: 1, dx: 0, dy: 0 };
  const { context } = page.doc;
  const { clip, box } = options;

  page.node.normalize();
  const contents = page.node.Contents();
  // An indirect array may be shared with other pages; wrapping it would wrap them too.
  page.node.set(
    PDFName.Contents,
    contents instanceof PDFArray ? contents.clone(context) : context.obj([]),
  );
  const start = [lib.pushGraphicsState()];
  if (transform.scale !== 1 || transform.dx !== 0 || transform.dy !== 0) {
    start.push(
      lib.concatTransformationMatrix(
        transform.scale,
        0,
        0,
        transform.scale,
        transform.dx,
        transform.dy,
      ),
    );
  }
  start.push(lib.rectangle(clip.x, clip.y, clip.width, clip.height), lib.clip(), lib.endPath());
  const startRef = context.register(PDFContentStream.of(context.obj({}), start));
  const endRef = context.register(PDFContentStream.of(context.obj({}), [lib.popGraphicsState()]));
  page.node.wrapContentStreams(startRef, endRef);

  const move = (list: unknown) => {
    if (!(list instanceof PDFArray)) return;
    for (let index = 0; index + 1 < list.size(); index += 2) {
      const x = list.lookup(index);
      const y = list.lookup(index + 1);
      if (!(x instanceof PDFNumber) || !(y instanceof PDFNumber)) continue;
      list.set(index, PDFNumber.of(transform.scale * x.asNumber() + transform.dx));
      list.set(index + 1, PDFNumber.of(transform.scale * y.asNumber() + transform.dy));
    }
  };
  const annots = page.node.Annots();
  for (let index = 0; annots && index < annots.size(); index += 1) {
    const annot = annots.lookup(index);
    if (!(annot instanceof PDFDict)) continue;
    for (const key of POSITION_KEYS) move(annot.lookup(PDFName.of(key)));
    const ink = annot.lookup(PDFName.of(INK_LIST));
    for (let stroke = 0; ink instanceof PDFArray && stroke < ink.size(); stroke += 1) {
      move(ink.lookup(stroke));
    }
    // RD holds distances, not positions: it scales but does not move.
    const rd = annot.lookup(PDFName.of(RD));
    if (rd instanceof PDFArray && transform.scale !== 1)
      rd.scalePDFNumbers(transform.scale, transform.scale);
  }

  page.setMediaBox(box.x, box.y, box.width, box.height);
  page.setCropBox(box.x, box.y, box.width, box.height);
  for (const name of PRINT_BOXES) page.node.delete(PDFName.of(name));
}
