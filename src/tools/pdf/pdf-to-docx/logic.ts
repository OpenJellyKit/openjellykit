/**
 * PDF to Word: the parts that can be wrong, kept free of the DOM. The page
 * structure is worked out in structure.ts; this module finds where images sit
 * in a page's drawing operations, prepares their pixels, and writes the .docx.
 */
import { ToolError } from '@/lib/errors';
import { baseName, replaceExtension } from '@/lib/files';
import { code } from '@/lib/strings';
import { cleanText, pageList, type DocumentModel, type ParagraphBlock } from './structure';
import { s } from './strings';

export {
  buildDocument,
  cleanText,
  fontStyle,
  usableRuns,
  type DocumentModel,
  type PageContent,
  type PlacedImage,
  type StyledRun,
} from './structure';

/** The most pages read from one file. */
export const MAX_PAGES = 2000;
/** The most images placed in one document, and the most bytes they may take together. */
export const MAX_IMAGES = 400;
export const MAX_IMAGE_BYTES = 120 * 1024 * 1024;
/** Images are scaled down to at most this many pixels on their longer side. */
export const MAX_IMAGE_SIDE = 2000;

export function checkPageCount(pages: number): void {
  if (pages > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(pages, MAX_PAGES), { detail: s.tooManyPagesHelp });
  }
}

// ---------------------------------------------------------------------------
// Where images are drawn

/** An affine transform [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `outer` after `inner`: a point goes through `inner` first. */
export function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [p, q, r, t, u, v] = inner;
  return [
    a * p + c * q,
    b * p + d * q,
    a * r + c * t,
    b * r + d * t,
    a * u + c * v + e,
    b * u + d * v + f,
  ];
}

function asMatrix(value: unknown): Matrix | null {
  if (value === null || typeof value !== 'object' || !('length' in value)) return null;
  const list = value as ArrayLike<unknown>;
  if (list.length !== 6) return null;
  const numbers: number[] = [];
  for (let index = 0; index < 6; index += 1) {
    const item = list[index];
    if (typeof item !== 'number' || !Number.isFinite(item)) return null;
    numbers.push(item);
  }
  return numbers as unknown as Matrix;
}

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** The page area an image covers: the unit square through the transform. */
export function unitSquareBox(m: Matrix): Box {
  const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]];
  const ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// ---------------------------------------------------------------------------
// Pages whose text runs sideways or upside down

/**
 * The quarter turns (0 to 3, anticlockwise) most of a page's text is written
 * at, counted in characters. A landscape page is often stored as a portrait
 * page with its text drawn turned and a rotation applied when it is shown;
 * read as stored, all of its text would look like one margin note.
 */
export function textQuarterTurns(items: readonly unknown[]): number {
  const weights = [0, 0, 0, 0];
  for (const item of items) {
    if (item === null || typeof item !== 'object') continue;
    const { str, transform } = item as { str?: unknown; transform?: unknown };
    const matrix = asMatrix(transform);
    if (typeof str !== 'string' || !matrix) continue;
    const angle = Math.atan2(matrix[1], matrix[0]) / (Math.PI / 2);
    const turns = Math.round(angle);
    if (Math.abs(angle - turns) > 0.05) continue;
    const index = ((turns % 4) + 4) % 4;
    weights[index] = (weights[index] ?? 0) + str.trim().length;
  }
  let best = 0;
  for (let turns = 1; turns < 4; turns += 1) {
    if ((weights[turns] ?? 0) > (weights[best] ?? 0)) best = turns;
  }
  return best;
}

const QUARTER_COS = [1, 0, -1, 0];
const QUARTER_SIN = [0, 1, 0, -1];

/** The rotation that levels text written `turns` quarter turns anticlockwise. */
export function levelMatrix(turns: number): Matrix {
  const index = ((-turns % 4) + 4) % 4;
  const cos = QUARTER_COS[index] ?? 1;
  const sin = QUARTER_SIN[index] ?? 0;
  return [cos, sin, -sin, cos, 0, 0];
}

/** The box around a box's four corners after a transform. */
export function transformBox(m: Matrix, box: Box): Box {
  const corners = [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x0, box.y1],
    [box.x1, box.y1],
  ] as const;
  const xs = corners.map(([x, y]) => m[0] * x + m[2] * y + m[4]);
  const ys = corners.map(([x, y]) => m[1] * x + m[3] * y + m[5]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Text items with their transforms turned by `m`; anything else as it was. */
export function transformItems<T>(items: readonly T[], m: Matrix): T[] {
  return items.map((item) => {
    if (item === null || typeof item !== 'object') return item;
    const matrix = asMatrix((item as { transform?: unknown }).transform);
    return matrix ? { ...item, transform: [...compose(m, matrix)] } : item;
  });
}

/** The operator codes this module follows, from the PDF library's `OPS`. */
export type OpCodes = {
  save: number;
  restore: number;
  transform: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  beginGroup: number;
  endGroup: number;
  paintImageXObject: number;
  paintInlineImageXObject: number;
};

export type ImageDraw =
  { kind: 'object'; id: string; box: Box } | { kind: 'inline'; image: unknown; box: Box };

/**
 * Every image a page draws, in drawing order, with the area it covers. Follows
 * the graphics state through save and restore, transforms, form XObjects and
 * transparency groups. Unbalanced restores are ignored; at most `limit`
 * images are returned.
 */
export function findImageDraws(
  fnArray: ArrayLike<number>,
  argsArray: ArrayLike<unknown>,
  ops: OpCodes,
  limit = MAX_IMAGES,
): ImageDraw[] {
  const draws: ImageDraw[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = IDENTITY;
  const push = (inner: Matrix | null) => {
    stack.push(ctm);
    if (inner) ctm = compose(ctm, inner);
  };
  const pop = () => {
    ctm = stack.pop() ?? ctm;
  };
  for (let index = 0; index < fnArray.length && draws.length < limit; index += 1) {
    const fn = fnArray[index];
    const args = argsArray[index];
    const list =
      args !== null && typeof args === 'object' && 'length' in args
        ? (args as ArrayLike<unknown>)
        : [];
    switch (fn) {
      case ops.save:
        push(null);
        break;
      case ops.restore:
      case ops.paintFormXObjectEnd:
      case ops.endGroup:
        pop();
        break;
      case ops.transform: {
        const matrix = asMatrix(list);
        if (matrix) ctm = compose(ctm, matrix);
        break;
      }
      case ops.paintFormXObjectBegin:
        push(asMatrix(list[0]));
        break;
      case ops.beginGroup: {
        const group = list[0];
        push(
          group !== null && typeof group === 'object' && 'matrix' in group
            ? asMatrix((group as { matrix: unknown }).matrix)
            : null,
        );
        break;
      }
      case ops.paintImageXObject:
        if (typeof list[0] === 'string')
          draws.push({ kind: 'object', id: list[0], box: unitSquareBox(ctm) });
        break;
      case ops.paintInlineImageXObject:
        if (list[0] !== undefined)
          draws.push({ kind: 'inline', image: list[0], box: unitSquareBox(ctm) });
        break;
      default:
        break;
    }
  }
  return draws;
}

/**
 * Whether an image is worth placing in the document: not a hairline or a dot,
 * and, on a page that has text, not a picture of the whole page lying behind
 * it (a background, or the scan under a searchable PDF's text).
 */
export function keepImage(box: Box, pageArea: number, pageHasText: boolean): boolean {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width < 6 || height < 6) return false;
  if (pageHasText && pageArea > 0 && width * height >= pageArea * 0.8) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Image pixels

/** An image as the PDF library hands it over: decoded pixels, or a bitmap. */
export type RawImage = {
  width: number;
  height: number;
  /** 1: one bit per pixel, grey. 2: RGB, 8 bits each. 3: RGBA. */
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
  bitmap?: unknown;
};

export function isRawImage(value: unknown): value is RawImage {
  if (value === null || typeof value !== 'object') return false;
  const image = value as Record<string, unknown>;
  return (
    typeof image.width === 'number' &&
    typeof image.height === 'number' &&
    Number.isInteger(image.width) &&
    Number.isInteger(image.height) &&
    image.width > 0 &&
    image.height > 0 &&
    (image.data instanceof Uint8Array ||
      image.data instanceof Uint8ClampedArray ||
      image.bitmap !== undefined)
  );
}

/** Decoded pixels as RGBA, or null when the data is shorter than the image claims. */
export function rawToRgba(image: RawImage): Uint8ClampedArray<ArrayBuffer> | null {
  const { width, height, data } = image;
  if (!data) return null;
  const pixels = width * height;
  if (!Number.isSafeInteger(pixels * 4)) return null;
  const out = new Uint8ClampedArray(pixels * 4);
  if (image.kind === 1) {
    const rowBytes = Math.ceil(width / 8);
    if (data.length < rowBytes * height) return null;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const byte = data[y * rowBytes + (x >> 3)] ?? 0;
        const value = (byte >> (7 - (x & 7))) & 1 ? 255 : 0;
        const at = (y * width + x) * 4;
        out[at] = value;
        out[at + 1] = value;
        out[at + 2] = value;
        out[at + 3] = 255;
      }
    }
    return out;
  }
  if (image.kind === 2) {
    if (data.length < pixels * 3) return null;
    for (let pixel = 0; pixel < pixels; pixel += 1) {
      out[pixel * 4] = data[pixel * 3] ?? 0;
      out[pixel * 4 + 1] = data[pixel * 3 + 1] ?? 0;
      out[pixel * 4 + 2] = data[pixel * 3 + 2] ?? 0;
      out[pixel * 4 + 3] = 255;
    }
    return out;
  }
  if (data.length < pixels * 4) return null;
  out.set(data.subarray(0, pixels * 4));
  return out;
}

/** Whether every pixel is fully opaque, so the image can be saved as a JPEG. */
export function isOpaque(rgba: ArrayLike<number>): boolean {
  for (let at = 3; at < rgba.length; at += 4) if (rgba[at] !== 255) return false;
  return true;
}

/** The size to store an image at: its own, scaled down to fit `maxSide`. */
export function storedSize(
  width: number,
  height: number,
  maxSide = MAX_IMAGE_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Downsamples an RGBA buffer directly to `dstWidth` × `dstHeight` using
 * premultiplied area averaging, so images larger than a browser's canvas cap
 * (notably iOS Safari's 4096 × 4096 limit) never allocate an oversized canvas.
 */
export function downsampleRgba(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);
  const scaleX = srcWidth / dstWidth;
  const scaleY = srcHeight / dstHeight;
  for (let dy = 0; dy < dstHeight; dy += 1) {
    const sy0 = dy * scaleY;
    const sy1 = (dy + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcHeight, Math.ceil(sy1));
    for (let dx = 0; dx < dstWidth; dx += 1) {
      const sx0 = dx * scaleX;
      const sx1 = (dx + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcWidth, Math.ceil(sx1));
      let r = 0;
      let g = 0;
      let b = 0;
      let alphaWeight = 0;
      let totalWeight = 0;
      for (let y = iy0; y < iy1; y += 1) {
        const wy = Math.min(y + 1, sy1) - Math.max(y, sy0);
        if (wy <= 0) continue;
        const row = y * srcWidth;
        for (let x = ix0; x < ix1; x += 1) {
          const wx = Math.min(x + 1, sx1) - Math.max(x, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const at = (row + x) * 4;
          const a = rgba[at + 3] ?? 0;
          const aw = a * w;
          r += (rgba[at] ?? 0) * aw;
          g += (rgba[at + 1] ?? 0) * aw;
          b += (rgba[at + 2] ?? 0) * aw;
          alphaWeight += aw;
          totalWeight += w;
        }
      }
      const outAt = (dy * dstWidth + dx) * 4;
      if (alphaWeight > 0) {
        out[outAt] = Math.round(r / alphaWeight);
        out[outAt + 1] = Math.round(g / alphaWeight);
        out[outAt + 2] = Math.round(b / alphaWeight);
      }
      out[outAt + 3] = totalWeight > 0 ? Math.round(alphaWeight / totalWeight) : 0;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The Word document

export type EncodedImage = { data: Uint8Array; type: 'png' | 'jpg' };

const TWIPS_PER_POINT = 20;
const PIXELS_PER_POINT = 96 / 72;
// Word accepts pages from 0.1 inch to 22 inches a side.
const MIN_PAGE_POINTS = 72;
const MAX_PAGE_POINTS = 1584;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Margins in points: an inch, or less on a small page. */
function marginFor(width: number, height: number): number {
  return Math.min(72, Math.min(width, height) / 8);
}

/** Half-points for a run, when a paragraph is set notably smaller or larger than the body. */
export function runSize(size: number, body: number): number | undefined {
  if (!(size > 0) || !(body > 0)) return undefined;
  if (Math.abs(size - body) <= body * 0.15) return undefined;
  return clamp(Math.round(size * 2), 8, 144);
}

/** "Report.pdf" becomes "Report.docx". */
export function docxFileName(pdfName: string): string {
  return replaceExtension(pdfName, 'docx');
}

/** "Report.pdf" becomes "Report-notes.txt". */
export function notesFileName(pdfName: string): string {
  return code`${baseName(pdfName)}-notes.txt`;
}

/** The plain-text note listing what did not make it into the document, or null. */
export function notesText(model: DocumentModel, skippedImages: number): string | null {
  const lines: string[] = [];
  if (skippedImages > 0) lines.push(s.notesImagesSkipped(skippedImages));
  if (model.pagesWithoutText.length > 0)
    lines.push(s.notesPagesWithoutText(pageList(model.pagesWithoutText)));
  if (lines.length === 0) return null;
  return [s.notesHeading, '', ...lines, ''].join('\n');
}

/**
 * Writes the document as a .docx: Word's own heading styles, bulleted lists,
 * bold, italic, right-to-left paragraphs, images in line with the text and
 * page breaks. The page size is the PDF's first page. The `docx` library
 * loads on the first call.
 */
export async function writeDocx(
  model: DocumentModel,
  images: readonly EncodedImage[],
  title: string,
): Promise<Uint8Array> {
  if (model.textCharacters === 0) throw new ToolError(s.noText, { detail: s.noTextHelp });
  const docx = await import('docx');
  const { Document, HeadingLevel, ImageRun, Packer, PageOrientation, Paragraph, TextRun } = docx;
  const width = clamp(model.pageWidth, MIN_PAGE_POINTS, MAX_PAGE_POINTS);
  const height = clamp(model.pageHeight, MIN_PAGE_POINTS, MAX_PAGE_POINTS);
  const margin = marginFor(width, height);
  const contentWidth = width - margin * 2;
  const contentHeight = height - margin * 2;
  const landscape = width > height;
  const headingStyles = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
  const body = model.bodySize > 0 ? clamp(model.bodySize, 6, 36) : 11;

  const paragraph = (block: ParagraphBlock) => {
    const heading = block.heading > 0 ? headingStyles[Math.min(3, block.heading) - 1] : undefined;
    const size = heading ? undefined : runSize(block.size, body);
    return new Paragraph({
      heading,
      pageBreakBefore: block.pageBreak || undefined,
      bidirectional: block.rtl || undefined,
      bullet: block.list === 'bullet' ? { level: 0 } : undefined,
      indent: block.list === 'number' ? { left: 360, hanging: 360 } : undefined,
      children: block.spans.map(
        (span) =>
          new TextRun({
            text: cleanText(span.text),
            bold: (span.bold && !heading) || undefined,
            italics: span.italic || undefined,
            rightToLeft: block.rtl || undefined,
            size,
          }),
      ),
    });
  };

  const children = model.blocks.flatMap((block) => {
    if (block.kind === 'paragraph') return [paragraph(block)];
    const image = images[block.image];
    if (!image || !(block.width > 0) || !(block.height > 0)) return [];
    const scale = Math.min(1, contentWidth / block.width, contentHeight / block.height);
    return [
      new Paragraph({
        pageBreakBefore: block.pageBreak || undefined,
        children: [
          new ImageRun({
            type: image.type,
            data: image.data,
            transformation: {
              width: Math.max(1, Math.round(block.width * scale * PIXELS_PER_POINT)),
              height: Math.max(1, Math.round(block.height * scale * PIXELS_PER_POINT)),
            },
            altText: {
              name: code`image-${block.image + 1}`,
              description: s.imageAlt(block.page),
              title: s.imageAlt(block.page),
            },
          }),
        ],
      }),
    ];
  });

  const document = new Document({
    title: cleanText(title),
    creator: '',
    lastModifiedBy: '',
    styles: { default: { document: { run: { size: Math.round(body * 2) } } } },
    sections: [
      {
        properties: {
          page: {
            size: {
              // With landscape set, the library swaps the two.
              width: Math.round((landscape ? height : width) * TWIPS_PER_POINT),
              height: Math.round((landscape ? width : height) * TWIPS_PER_POINT),
              orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: Math.round(margin * TWIPS_PER_POINT),
              bottom: Math.round(margin * TWIPS_PER_POINT),
              left: Math.round(margin * TWIPS_PER_POINT),
              right: Math.round(margin * TWIPS_PER_POINT),
            },
          },
        },
        children: children.length > 0 ? children : [new Paragraph({})],
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
