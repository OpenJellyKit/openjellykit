import { intersect, normalizeRotate, type Box } from '@/engines/pdf-geometry';
import { openPdf, pdfFileName, savePdf, type PDFDocument } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * A PDF transformation matrix [a b c d e f]: a point (x, y) goes to
 * (a·x + c·y + e, b·x + d·y + f).
 */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that applies `first`, then `then`. */
export function multiply(first: Matrix, then: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [A, B, C, D, E, F] = then;
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ];
}

export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * From a box's own coordinates (origin at its lower-left corner, `width` ×
 * `height` before rotation) to where readers show it: `/Rotate` turns the page
 * clockwise, and the displayed page again has its origin at its lower left.
 */
export function displayMatrix(rotation: 0 | 90 | 180 | 270, width: number, height: number): Matrix {
  switch (rotation) {
    case 0:
      return IDENTITY;
    case 90:
      return [0, -1, 1, 0, 0, width];
    case 180:
      return [-1, 0, 0, -1, width, height];
    case 270:
      return [0, 1, -1, 0, height, 0];
  }
}

export function displayedSize(
  rotation: 0 | 90 | 180 | 270,
  width: number,
  height: number,
): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

export type Sheet = { box: Box; rotation: 0 | 90 | 180 | 270 };

/**
 * Where to draw the letterhead (a form whose own box runs from 0, 0 to its
 * width and height) on a target page, so that both appear upright as readers
 * show them. `fit` scales it to fit the page, keeping its proportions, and
 * centres it; `stretch` fills the page exactly; `actual` keeps its size and
 * pins its top-left corner to the page's.
 */
export function placementMatrix(
  letterhead: { width: number; height: number; rotation: 0 | 90 | 180 | 270 },
  target: Sheet,
  placement: Options['placement'],
): Matrix {
  const source = displayedSize(letterhead.rotation, letterhead.width, letterhead.height);
  const page = displayedSize(target.rotation, target.box.width, target.box.height);
  let fit: Matrix;
  if (placement === 'stretch') {
    fit = [page.width / source.width, 0, 0, page.height / source.height, 0, 0];
  } else if (placement === 'actual') {
    fit = [1, 0, 0, 1, 0, page.height - source.height];
  } else {
    const k = Math.min(page.width / source.width, page.height / source.height);
    fit = [k, 0, 0, k, (page.width - source.width * k) / 2, (page.height - source.height * k) / 2];
  }
  const toDisplay = displayMatrix(letterhead.rotation, letterhead.width, letterhead.height);
  const fromDisplay = invert(displayMatrix(target.rotation, target.box.width, target.box.height));
  const toPage: Matrix = [1, 0, 0, 1, target.box.x, target.box.y];
  return multiply(multiply(multiply(toDisplay, fit), fromDisplay), toPage);
}

/** Zero-based indices of the pages that get the letterhead. */
export function pagesFor(count: number, which: Options['pages']): number[] {
  const all = Array.from({ length: count }, (_, index) => index);
  if (which === 'first') return all.slice(0, 1);
  if (which === 'rest') return all.slice(1);
  return all;
}

/** "Letter.pdf" -> "Letter-letterhead.pdf". */
export function outputName(documentName: string): string {
  return pdfFileName(documentName, 'letterhead');
}

/** The visible area of a page: its crop box within its media box. */
function visibleBox(page: ReturnType<PDFDocument['getPage']>): Box {
  const media = page.getMediaBox();
  return intersect(page.getCropBox(), media) ?? media;
}

export type LetterheadInput = { name: string; data: Uint8Array };

/**
 * Draws the first page of `letterhead` on the chosen pages of `document`,
 * behind or in front of what is there. The letterhead is embedded once, as a
 * form, and drawn by reference on each page: its text and drawings stay
 * vectors, and the file grows by one copy of it however many pages use it.
 */
export async function applyLetterhead(
  document: LetterheadInput,
  letterhead: LetterheadInput,
  options: Options,
  hooks: { signal?: AbortSignal; onPage?: (done: number, total: number) => void } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const lib = await import('pdf-lib');
  const target = await openPdf(document.data, { name: document.name });
  const source = await openPdf(letterhead.data, { name: letterhead.name });
  hooks.signal?.throwIfAborted();
  const indices = pagesFor(target.getPageCount(), options.pages);
  if (indices.length === 0) {
    throw new ToolError(s.noPagesSelected, { detail: s.noPagesSelectedDetail });
  }
  const sourcePage = source.getPage(0);
  const drawn = sourcePage.node.Contents();
  if (drawn === undefined || (drawn instanceof lib.PDFArray && drawn.size() === 0)) {
    throw new ToolError(s.blankLetterhead(letterhead.name), { detail: s.blankLetterheadDetail });
  }
  const box = visibleBox(sourcePage);
  const form = await target.embedPage(sourcePage, {
    left: box.x,
    bottom: box.y,
    right: box.x + box.width,
    top: box.y + box.height,
  });
  const sourceShape = {
    width: box.width,
    height: box.height,
    rotation: normalizeRotate(sourcePage.getRotation().angle),
  };
  indices.forEach((index, done) => {
    hooks.signal?.throwIfAborted();
    const page = target.getPage(index);
    const sheet: Sheet = {
      box: visibleBox(page),
      rotation: normalizeRotate(page.getRotation().angle),
    };
    const m = placementMatrix(sourceShape, sheet, options.placement);
    const name = page.node.newXObject(code`Letterhead`, form.ref);
    const operators = [
      lib.pushGraphicsState(),
      lib.concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5]),
      lib.drawObject(name),
      lib.popGraphicsState(),
    ];
    if (options.layer === 'over') {
      // pdf-lib wraps the page's own content in q … Q first, so whatever
      // state it leaves behind cannot shift the letterhead.
      page.pushOperators(...operators);
    } else {
      page.node.normalize();
      const stream = lib.PDFContentStream.of(target.context.obj({}), operators);
      const ref = target.context.register(stream);
      const contents = page.node.Contents();
      if (contents instanceof lib.PDFArray) contents.insert(0, ref);
      else page.node.addContentStream(ref);
    }
    hooks.onPage?.(done + 1, indices.length);
  });
  hooks.signal?.throwIfAborted();
  return savePdf(target);
}
