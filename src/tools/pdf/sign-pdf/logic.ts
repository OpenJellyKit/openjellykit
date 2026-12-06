import { detectBackground, removeBackground } from '@/engines/image-keying';
import type { InkPoint, StrokeStyle } from '@/engines/ink-strokes';
import {
  centeredMark,
  clampMark,
  fractionRatio,
  markToPageRect,
  type Mark,
  type Point,
  type Size,
} from '@/engines/page-marks';
import { readGeometry } from '@/engines/pdf-page-geometry';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/* ------------------------------------------------------------------------ */
/* Ink and the pad                                                           */
/* ------------------------------------------------------------------------ */

/** The three inks, as `#rrggbb`: what a pen on paper looks like, and what prints well. */
export const INKS: Record<Options['ink'], string> = {
  black: '#111111',
  navy: '#1b2a6b',
  grey: '#4a4a4a',
};

/** The pad's own units. It keeps this shape at every size on screen. */
export const PAD = { width: 1000, height: 400 } as const;
/** Clear space kept around the ink of a drawn signature, in pad units. */
export const PAD_MARGIN = 10;
/** Points kept in one stroke; a stroke held down for minutes stops growing. */
export const MOST_POINTS = 20_000;
/** How tall a drawn or typed signature's picture is, in pixels: sharp at any size on a page. */
export const SIGNATURE_PIXELS_HIGH = 320;
/** The widest picture made, so a long name still fits a canvas every phone can draw. */
export const SIGNATURE_PIXELS_WIDE = 2400;

/** The pen for a thickness of 1 to 8: 2.5 to 13 pad units at its widest. */
export function penStyle(thickness: number): StrokeStyle {
  const level = Math.min(8, Math.max(1, Number.isFinite(thickness) ? thickness : 3));
  return {
    size: 1 + 1.5 * level,
    thinnest: 0.4,
    widthFrom: 'auto',
    // About three pad widths a second: a quick flourish thins the line as a pen does.
    fastSpeed: 2.5,
  };
}

export type ScreenRect = { left: number; top: number; width: number; height: number };

/**
 * A pointer position on screen as a point of the pad, held inside it. Null
 * when the pad has no size or the position is not a number.
 */
export function padPoint(
  clientX: number,
  clientY: number,
  rect: ScreenRect,
  time: number,
  pressure?: number,
): InkPoint | null {
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  if (![clientX, clientY, time].every((value) => Number.isFinite(value))) return null;
  const x = Math.min(PAD.width, Math.max(0, ((clientX - rect.left) / rect.width) * PAD.width));
  const y = Math.min(PAD.height, Math.max(0, ((clientY - rect.top) / rect.height) * PAD.height));
  return pressure !== undefined && Number.isFinite(pressure)
    ? { x, y, time, pressure }
    : { x, y, time };
}

/** The pixel size of a picture of `box` (pad units or any other), `high` pixels tall at most. */
export function pictureSize(
  box: Size,
  high: number = SIGNATURE_PIXELS_HIGH,
  wide: number = SIGNATURE_PIXELS_WIDE,
): Size & { scale: number } {
  const scale = Math.min(high / box.height, wide / box.width);
  return {
    width: Math.max(1, Math.round(box.width * scale)),
    height: Math.max(1, Math.round(box.height * scale)),
    scale,
  };
}

/* ------------------------------------------------------------------------ */
/* A typed signature                                                         */
/* ------------------------------------------------------------------------ */

/** Longest typed signature, in characters as people count them. */
export const MOST_NAME_CHARACTERS = 80;

export type TypedStyle = {
  /** A CSS font-family list of fonts that ship with operating systems; nothing is downloaded. */
  family: string;
  italic: boolean;
  weight: number;
};

/*
 * Handwriting-like fonts differ from one operating system to the next, so each
 * style names several, most characteristic first, and ends in a generic family
 * every browser has.
 */
export const TYPED_STYLES: Record<Options['style'], TypedStyle> = {
  script: {
    family: code`"Snell Roundhand", "Apple Chancery", "Segoe Script", "Lucida Handwriting", "URW Chancery L", "Z003", cursive`,
    italic: false,
    weight: 400,
  },
  hand: {
    family: code`"Bradley Hand", "Segoe Print", "Ink Free", "Noteworthy", "Comic Sans MS", "Comic Neue", cursive`,
    italic: false,
    weight: 400,
  },
  serif: {
    family: code`"Baskerville", "Palatino Linotype", "Book Antiqua", "Palatino", Georgia, "Times New Roman", serif`,
    italic: true,
    weight: 500,
  },
  clean: {
    family: code`"Helvetica Neue", "Segoe UI", "Roboto", Arial, sans-serif`,
    italic: true,
    weight: 300,
  },
};

/** The canvas `font` for a style at a size in pixels. */
export function typedFont(style: Options['style'], pixels: number): string {
  const { family, italic, weight } = TYPED_STYLES[style];
  return code`${italic ? 'italic ' : ''}${weight} ${pixels}px ${family}`;
}

/** A typed name made ready to draw: one line, no stray spaces. Throws when empty or too long. */
export function cleanName(text: string): string {
  const name = text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (name === '') throw new ToolError(s.noNameTyped);
  if ([...name].length > MOST_NAME_CHARACTERS) {
    throw new ToolError(s.nameTooLong(MOST_NAME_CHARACTERS));
  }
  return name;
}

/* ------------------------------------------------------------------------ */
/* The date                                                                  */
/* ------------------------------------------------------------------------ */

const two = (value: number) => String(value).padStart(2, '0');

/** A day as it is written under a signature, in the person's own time zone. */
export function formatDate(date: Date, format: Options['dateFormat']): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  switch (format) {
    case 'iso':
      return code`${year}-${two(month)}-${two(day)}`;
    case 'dayFirst':
      return code`${two(day)}/${two(month)}/${year}`;
    case 'monthFirst':
      return code`${two(month)}/${two(day)}/${year}`;
    default:
      return s.longDate(day, month, year);
  }
}

/* ------------------------------------------------------------------------ */
/* An uploaded picture                                                       */
/* ------------------------------------------------------------------------ */

/** Largest signature picture taken, in bytes. A scan of a signature is far smaller. */
export const MOST_IMAGE_BYTES = 25 * 1024 * 1024;
/** Longest side an uploaded picture is worked on at. */
export const WORK_SIDE = 1600;

/** Refuses a picture over `MOST_IMAGE_BYTES`, before anything is read. */
export function checkImageFile(name: string, bytes: number): void {
  if (bytes > MOST_IMAGE_BYTES) {
    throw new ToolError(s.imageTooLarge(name), { detail: s.imageTooLargeDetail });
  }
}

/** The size to work on a picture at: the same shape, within `side`, never enlarged. */
export function workingSize(width: number, height: number, side: number = WORK_SIDE): Size {
  const scale = Math.min(1, side / Math.max(1, width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A border lighter than this (0 to 255) is paper; a darker one is left alone. */
const LIGHT_PAPER = 150;

/**
 * Makes light paper transparent, in place, and says whether it did. The
 * paper's colour is the one most common along the picture's border. A picture
 * whose border is already transparent, or dark, has no light background to
 * remove and is left as it is.
 */
export function liftPaper(data: Uint8ClampedArray, width: number, height: number): boolean {
  let paper;
  try {
    paper = detectBackground(data, width, height);
  } catch (error) {
    // The whole border is transparent already: there is no paper.
    if (error instanceof ToolError) return false;
    throw error;
  }
  const lightness = 0.299 * paper.r + 0.587 * paper.g + 0.114 * paper.b;
  if (lightness < LIGHT_PAPER) return false;
  // Paper in a scan is never one colour: the tolerance takes its grain and mild shading, and
  // the soft band keeps the grey edge of a stroke partly see-through, so ink stays smooth.
  removeBackground(data, width, height, {
    color: paper,
    mode: 'global',
    tolerance: 42,
    softness: 60,
  });
  return true;
}

export type PixelBox = { x: number; y: number; width: number; height: number };

/**
 * The smallest box holding every pixel more opaque than `threshold` (0 to
 * 255), grown by `margin` pixels and cut to the picture. Null when nothing is.
 */
export function inkBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  margin = 0,
  threshold = 8,
): PixelBox | null {
  if (data.length !== width * height * 4) return null;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if (data[row + x * 4 + 3]! <= threshold) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left || bottom < top) return null;
  const x = Math.max(0, left - margin);
  const y = Math.max(0, top - margin);
  return {
    x,
    y,
    width: Math.min(width, right + 1 + margin) - x,
    height: Math.min(height, bottom + 1 + margin) - y,
  };
}

/* ------------------------------------------------------------------------ */
/* Placing                                                                   */
/* ------------------------------------------------------------------------ */

export type PlacementKind = 'signature' | 'date';

/** One picture on one page. */
export type Placement = {
  id: string;
  kind: PlacementKind;
  /** One-based. */
  page: number;
  mark: Mark;
  /** Width over height in fractions of that page, held while resizing. */
  ratio: number;
  /** Which picture: an index into the pictures handed over with the placements. */
  image: number;
};

/** A new signature is this wide, as a share of the page, unless that makes it too tall. */
const SIGNATURE_WIDTH = 0.3;
const SIGNATURE_MOST_HIGH = 0.12;
/** Where a signature goes when no spot was pointed at: low on the page, right of centre. */
const DEFAULT_SPOT: Point = { x: 0.68, y: 0.82 };
/** A date is this tall, as a share of the page's height: about 11 points on A4. */
const DATE_HIGH = 0.013;
/** Space between a signature and its date, as a share of the page's height. */
const DATE_GAP = 0.006;

/**
 * Where a new signature goes: centred on `at` (or low on the page), 30% of the
 * page wide in its own proportions, smaller where that would be too tall, and
 * moved inside the page where it would hang over an edge.
 */
export function signatureMark(
  shown: Size,
  picture: Size,
  at: Point = DEFAULT_SPOT,
): { mark: Mark; ratio: number } {
  const ratio = fractionRatio(picture, shown);
  let width = SIGNATURE_WIDTH;
  let height = width / ratio;
  if (height > SIGNATURE_MOST_HIGH) {
    height = SIGNATURE_MOST_HIGH;
    width = height * ratio;
  }
  if (width > 1) {
    width = 1;
    height = width / ratio;
  }
  return { mark: centeredMark(at, { width, height }), ratio };
}

/**
 * Where a signature's date goes: under it, starting at its left edge; above
 * it when there is no room below.
 */
export function dateMark(
  signature: Mark,
  shown: Size,
  picture: Size,
): { mark: Mark; ratio: number } {
  const ratio = fractionRatio(picture, shown);
  let height = DATE_HIGH;
  let width = height * ratio;
  if (width > 1) {
    width = 1;
    height = width / ratio;
  }
  const below = signature.y + signature.height + DATE_GAP;
  const y = below + height <= 1 ? below : signature.y - DATE_GAP - height;
  return { mark: clampMark({ x: signature.x, y, width, height }), ratio };
}

export type Summary = { signatures: number; dates: number; pages: number };

/** How much is placed, for the line under the document. */
export function summarize(placements: readonly Pick<Placement, 'kind' | 'page'>[]): Summary {
  return {
    signatures: placements.filter((item) => item.kind === 'signature').length,
    dates: placements.filter((item) => item.kind === 'date').length,
    pages: new Set(placements.map((item) => item.page)).size,
  };
}

/** "Lease.PDF" to "Lease-signed.pdf". */
export function signedName(original: string): string {
  return pdfFileName(original, s.suffix);
}

/* ------------------------------------------------------------------------ */
/* Writing into the PDF                                                      */
/* ------------------------------------------------------------------------ */

/** Most pictures placed on one document. */
export const MOST_PLACEMENTS = 500;

export type PlacedImage = Pick<Placement, 'page' | 'mark' | 'image'>;

export type SignResult = {
  bytes: Uint8Array<ArrayBuffer>;
  /** Pictures drawn. */
  placed: number;
  /** Pages that received at least one. */
  pages: number;
  /** The file carried a digital signature, which a rewritten copy no longer verifies. */
  hadDigitalSignature: boolean;
};

/** Refuses a set of placements that cannot be written: none, too many, or one off the document. */
export function checkPlacements(
  placements: readonly PlacedImage[],
  pageCount: number,
  imageCount: number,
): void {
  if (placements.length === 0) throw new ToolError(s.nothingPlacedYet);
  if (placements.length > MOST_PLACEMENTS)
    throw new ToolError(s.tooManyPlacements(MOST_PLACEMENTS));
  for (const placement of placements) {
    if (!Number.isInteger(placement.page) || placement.page < 1 || placement.page > pageCount) {
      throw new ToolError(s.noSuchPage(placement.page, pageCount));
    }
    if (
      !Number.isInteger(placement.image) ||
      placement.image < 0 ||
      placement.image >= imageCount
    ) {
      throw new ToolError(s.missingImage);
    }
  }
}

/**
 * Draws each picture (PNG bytes, transparent around the ink) on its page of
 * the PDF, where its mark says, upright as the page is shown: the page's crop
 * box and rotation are taken into account. Nothing else in the file is
 * touched: text stays text, links stay links, the other pages are as they
 * were. A picture used several times is stored once.
 *
 * An encrypted file is refused by the page engine in words that say what to
 * do; the caller draws such a file as pictures instead.
 */
export async function signPdf(
  data: Uint8Array | ArrayBuffer,
  images: readonly Uint8Array[],
  placements: readonly PlacedImage[],
  hooks: { signal?: AbortSignal } = {},
): Promise<SignResult> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  checkPlacements(placements, document.getPageCount(), images.length);
  const lib = await import('pdf-lib');
  hooks.signal?.throwIfAborted();

  const form = document.catalog.lookup(lib.PDFName.of(code`AcroForm`));
  const flags = form instanceof lib.PDFDict ? form.lookup(lib.PDFName.of(code`SigFlags`)) : null;
  // Bit 1 of SigFlags: the document holds at least one signature.
  const hadDigitalSignature = flags instanceof lib.PDFNumber && (flags.asNumber() & 1) === 1;

  const embedded = new Map<number, Awaited<ReturnType<typeof document.embedPng>>>();
  const pages = document.getPages();
  const signed = new Set<number>();
  for (const placement of placements) {
    hooks.signal?.throwIfAborted();
    const page = pages[placement.page - 1];
    const bytes = images[placement.image];
    if (!page || !bytes) continue;
    let picture = embedded.get(placement.image);
    if (!picture) {
      picture = await document.embedPng(bytes);
      embedded.set(placement.image, picture);
    }
    if (!signed.has(placement.page)) {
      // A contents array shared with another page would carry the signature onto that page too.
      // pdf-lib's autoNormalizeCTM wraps the page's existing streams in q … Q once on drawImage,
      // isolating any unclosed transform or graphics state without adding streams on empty pages.
      const contents = page.node.get(lib.PDFName.of(code`Contents`));
      const shared = contents instanceof lib.PDFRef ? document.context.lookup(contents) : undefined;
      if (shared instanceof lib.PDFArray) {
        page.node.set(lib.PDFName.of(code`Contents`), shared.clone());
      }
      signed.add(placement.page);
    }
    const geometry = readGeometry(page);
    const rect = markToPageRect(clampMark(placement.mark), {
      ...geometry.visible,
      rotation: geometry.rotation,
    });
    page.drawImage(picture, {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      rotate: lib.degrees(rect.angle),
    });
  }
  hooks.signal?.throwIfAborted();
  return {
    bytes: await savePdf(document),
    placed: placements.length,
    pages: signed.size,
    hadDigitalSignature,
  };
}
