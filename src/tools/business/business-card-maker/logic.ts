import type { QrMatrix } from '@/engines/qr-matrix';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/*
 * Everything here is in millimetres, with the origin at the top-left corner of
 * the trimmed card. The bleed extends past it on every side (negative
 * coordinates and beyond the width). Drawing scales millimetres to pixels; the
 * PDF scales them to points.
 */

export const MM_PER_INCH = 25.4;
export const POINTS_PER_MM = 72 / MM_PER_INCH;
/** Text and logos stay this far inside the cut line. */
export const SAFE_MM = 4;
/** Resolution of the sides placed in the PDF. */
export const PRINT_DPI = 600;
/** Resolution of the preview and the PNG download. */
export const PREVIEW_DPI = 300;

const SIZES = {
  us: { width: 88.9, height: 50.8 },
  eu: { width: 85, height: 55 },
  jp: { width: 91, height: 55 },
  au: { width: 90, height: 55 },
} as const;

const BLEEDS = { none: 0, mm3: 3, eighth: MM_PER_INCH / 8 } as const;

export type CardGeometry = { width: number; height: number; bleed: number };

export function cardGeometry(
  options: Pick<Options, 'cardSize' | 'orientation' | 'bleed'>,
): CardGeometry {
  const size = SIZES[options.cardSize];
  const portrait = options.orientation === 'portrait';
  return {
    width: portrait ? size.height : size.width,
    height: portrait ? size.width : size.height,
    bleed: BLEEDS[options.bleed],
  };
}

/** Pixel size of a side with its bleed at a resolution. */
export function pixelSize(geometry: CardGeometry, dpi: number): { width: number; height: number } {
  const scale = dpi / MM_PER_INCH;
  return {
    width: Math.round((geometry.width + geometry.bleed * 2) * scale),
    height: Math.round((geometry.height + geometry.bleed * 2) * scale),
  };
}

export type FontFace = 'sans' | 'serif';
export type Weight = 'normal' | 'bold';

/** Width in millimetres of `text` set at `size` millimetres. */
export type Measure = (text: string, size: number, weight: Weight, font: FontFace) => number;

export type DrawOp =
  | { kind: 'rect'; x: number; y: number; width: number; height: number; color: string }
  | {
      kind: 'text';
      text: string;
      x: number;
      y: number;
      size: number;
      weight: Weight;
      align: 'left' | 'center';
      color: string;
      /** The text is squeezed to this width if it is still wider at its smallest size. */
      maxWidth: number;
    }
  | { kind: 'qr'; matrix: QrMatrix; x: number; y: number; size: number; color: string };

export type SideLayout = { ops: DrawOp[]; warnings: string[] };

export function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/iu.test(value) ? value.toLowerCase() : fallback;
}

/** Black or white, whichever has more contrast on the color. */
export function contrastOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

/**
 * The largest size, from `size` down to `min`, at which `text` fits `width`.
 * `squeezed` is true when it does not fit even at `min`.
 */
export function fitText(
  text: string,
  width: number,
  size: number,
  min: number,
  weight: Weight,
  font: FontFace,
  measure: Measure,
): { size: number; squeezed: boolean } {
  let current = size;
  while (current > min && measure(text, current, weight, font) > width) current *= 0.94;
  current = Math.max(min, current);
  return { size: current, squeezed: measure(text, current, weight, font) > width + 0.01 };
}

/** The website as people type it on a card: no scheme, no www., no trailing slash. */
export function displayWebsite(value: string): string {
  return value
    .trim()
    .replace(/^https?:\/\//iu, '')
    .replace(/^www\./iu, '')
    .replace(/\/$/u, '');
}

export function qrPayload(options: Pick<Options, 'qrTarget' | 'website' | 'email'>): string {
  if (options.qrTarget === 'email') {
    const email = options.email.trim();
    return email ? code`mailto:${email}` : '';
  }
  const site = options.website.trim();
  if (!site) return '';
  return /^[a-z][a-z0-9+.-]*:/iu.test(site) ? site : code`https://${site}`;
}

type Line = {
  text: string;
  label: string;
  size: number;
  min: number;
  weight: Weight;
  color: string;
};

function placeLines(
  lines: Line[],
  options: { x: number; width: number; align: 'left' | 'center'; font: FontFace },
  startY: number,
  gap: number,
  measure: Measure,
  ops: DrawOp[],
  warnings: string[],
): number {
  let y = startY;
  for (const line of lines) {
    const fit = fitText(
      line.text,
      options.width,
      line.size,
      line.min,
      line.weight,
      options.font,
      measure,
    );
    if (fit.squeezed) warnings.push(s.tooLong(line.label));
    y += fit.size;
    ops.push({
      kind: 'text',
      text: line.text,
      x: options.x,
      y,
      size: fit.size,
      weight: line.weight,
      align: options.align,
      color: line.color,
      maxWidth: options.width,
    });
    y += gap;
  }
  return y;
}

/** Total height `placeLines` would use, at the lines' full sizes. */
function blockHeight(lines: Line[], gap: number): number {
  return lines.reduce((total, line) => total + line.size + gap, 0) - (lines.length > 0 ? gap : 0);
}

export function layoutFront(options: Options, measure: Measure): SideLayout {
  const geometry = cardGeometry(options);
  const { width, height, bleed } = geometry;
  const background = safeColor(options.background, '#ffffff');
  const ink = safeColor(options.textColor, '#1f2933');
  const accent = safeColor(options.accent, '#1d4e89');
  const font = options.font;
  const ops: DrawOp[] = [
    {
      kind: 'rect',
      x: -bleed,
      y: -bleed,
      width: width + bleed * 2,
      height: height + bleed * 2,
      color: background,
    },
  ];
  const warnings: string[] = [];

  const identity: Line[] = [];
  const name = options.name.trim();
  const title = options.jobTitle.trim();
  const company = options.company.trim();
  if (name)
    identity.push({ text: name, label: s.name, size: 4.4, min: 2.6, weight: 'bold', color: ink });
  if (title)
    identity.push({
      text: title,
      label: s.jobTitle,
      size: 2.8,
      min: 2,
      weight: 'normal',
      color: ink,
    });

  const contacts: Line[] = [];
  const contactLine = (text: string, label: string) =>
    contacts.push({ text, label, size: 2.5, min: 1.9, weight: 'normal', color: ink });
  if (options.phone.trim()) contactLine(options.phone.trim(), s.phone);
  if (options.email.trim()) contactLine(options.email.trim(), s.email);
  if (options.website.trim()) contactLine(displayWebsite(options.website), s.website);
  if (options.address.trim()) contactLine(options.address.trim(), s.address);

  const companyLine: Line[] = company
    ? [{ text: company, label: s.company, size: 3.1, min: 2.2, weight: 'bold', color: accent }]
    : [];

  if (options.frontLayout === 'left') {
    const bar = 3;
    ops.push({
      kind: 'rect',
      x: -bleed,
      y: -bleed,
      width: bleed + bar,
      height: height + bleed * 2,
      color: accent,
    });
    const x = bar + SAFE_MM + 1;
    const textWidth = width - x - SAFE_MM;
    const column = { x, width: textWidth, align: 'left' as const, font };
    placeLines(companyLine, column, SAFE_MM, 0, measure, ops, warnings);
    const contactHeight = blockHeight(contacts, 1.1);
    const contactTop = height - SAFE_MM - contactHeight;
    const identityHeight = blockHeight(identity, 1.2);
    const companyBottom = SAFE_MM + (companyLine[0]?.size ?? 0);
    // Centre the name between the company line and the contact block.
    const identityTop = Math.max(
      companyBottom + 2,
      companyBottom + (contactTop - companyBottom - identityHeight) / 2,
    );
    placeLines(identity, column, identityTop, 1.2, measure, ops, warnings);
    placeLines(contacts, column, contactTop, 1.1, measure, ops, warnings);
  } else {
    const column = { x: width / 2, width: width - SAFE_MM * 2, align: 'center' as const, font };
    const all = [...companyLine, ...identity];
    const contactHeight = blockHeight(contacts, 1.1);
    const contactTop = height - SAFE_MM - contactHeight;
    const topHeight = blockHeight(all, 1.4);
    const top = Math.max(SAFE_MM, (contactTop - 2 - topHeight) / 2);
    const after = placeLines(all, column, top, 1.4, measure, ops, warnings);
    if (contacts.length > 0) {
      const ruleY = Math.min(after + 0.6, contactTop - 1.6);
      ops.push({ kind: 'rect', x: width / 2 - 6, y: ruleY, width: 12, height: 0.5, color: accent });
    }
    placeLines(contacts, column, contactTop, 1.1, measure, ops, warnings);
  }
  return { ops, warnings };
}

export type EncodeQr = (payload: string, level: 'M') => QrMatrix;

export function layoutBack(options: Options, measure: Measure, encode?: EncodeQr): SideLayout {
  const { width, height, bleed } = cardGeometry(options);
  const background = safeColor(options.background, '#ffffff');
  const ink = safeColor(options.textColor, '#1f2933');
  const accent = safeColor(options.accent, '#1d4e89');
  const full = { x: -bleed, y: -bleed, width: width + bleed * 2, height: height + bleed * 2 };
  const ops: DrawOp[] = [];
  const warnings: string[] = [];
  const column = {
    x: width / 2,
    width: width - SAFE_MM * 2,
    align: 'center' as const,
    font: options.font,
  };
  const company = options.company.trim();
  const tagline = options.tagline.trim();

  if (options.backStyle === 'none') {
    ops.push({ kind: 'rect', ...full, color: background });
    warnings.push(s.blankBack);
    return { ops, warnings };
  }

  if (options.backStyle === 'logo') {
    ops.push({ kind: 'rect', ...full, color: accent });
    const onAccent = contrastOn(accent);
    const lines: Line[] = [];
    if (company)
      lines.push({
        text: company,
        label: s.company,
        size: 5,
        min: 2.8,
        weight: 'bold',
        color: onAccent,
      });
    if (tagline)
      lines.push({
        text: tagline,
        label: s.tagline,
        size: 2.7,
        min: 2,
        weight: 'normal',
        color: onAccent,
      });
    const top = (height - blockHeight(lines, 2)) / 2;
    placeLines(lines, column, top, 2, measure, ops, warnings);
    return { ops, warnings };
  }

  ops.push({ kind: 'rect', ...full, color: background });
  const payload = qrPayload(options);
  const lines: Line[] = [];
  if (company)
    lines.push({ text: company, label: s.company, size: 2.8, min: 2, weight: 'bold', color: ink });
  const textHeight = blockHeight(lines, 0) + (lines.length > 0 ? 2.5 : 0);
  if (!payload) {
    warnings.push(s.qrNeedsTarget);
    placeLines(lines, column, (height - textHeight) / 2, 0, measure, ops, warnings);
    return { ops, warnings };
  }
  const available = Math.min(width - SAFE_MM * 2, height - SAFE_MM * 2 - textHeight) - 3;
  const size = Math.max(10, Math.min(available, 26));
  const top = (height - size - textHeight) / 2;
  const x = (width - size) / 2;
  if (encode) {
    const matrix = encode(payload, 'M');
    // Dark modules on a white quiet zone, whatever the card's colors: phones read that best.
    ops.push({
      kind: 'rect',
      x: x - 1.5,
      y: top - 1.5,
      width: size + 3,
      height: size + 3,
      color: '#ffffff',
    });
    ops.push({ kind: 'qr', matrix, x, y: top, size, color: '#000000' });
  }
  placeLines(lines, column, top + size + 2.5, 0, measure, ops, warnings);
  return { ops, warnings };
}

export type PdfLine = { x1: number; y1: number; x2: number; y2: number };
export type Box = { x: number; y: number; width: number; height: number };

export type PdfPlan = {
  pageWidth: number;
  pageHeight: number;
  /** Where the side's image goes: the trim box plus bleed. */
  image: Box;
  bleedBox: Box;
  trimBox: Box;
  marks: PdfLine[];
};

const MARK_LENGTH_MM = 5;
const MARK_GAP_MM = 1.5;
const SLUG_MM = 2;

/**
 * Page layout of a print PDF in points (origin bottom-left, as PDF has it):
 * the side with its bleed, centred on a page with room for crop marks when
 * they are wanted. The marks start outside the bleed, so they never print on
 * the card.
 */
export function planPdf(geometry: CardGeometry, cropMarks: boolean): PdfPlan {
  const pt = (mm: number) => mm * POINTS_PER_MM;
  const offset = geometry.bleed + MARK_GAP_MM;
  const margin = cropMarks ? offset + MARK_LENGTH_MM + SLUG_MM : geometry.bleed;
  const trim: Box = {
    x: pt(margin),
    y: pt(margin),
    width: pt(geometry.width),
    height: pt(geometry.height),
  };
  const b = pt(geometry.bleed);
  const bleedBox: Box = {
    x: trim.x - b,
    y: trim.y - b,
    width: trim.width + 2 * b,
    height: trim.height + 2 * b,
  };
  const marks: PdfLine[] = [];
  if (cropMarks) {
    const gap = pt(offset);
    const length = pt(MARK_LENGTH_MM);
    const xs = [trim.x, trim.x + trim.width];
    const ys = [trim.y, trim.y + trim.height];
    for (const x of xs)
      for (const y of ys) {
        const outX = x === trim.x ? -1 : 1;
        const outY = y === trim.y ? -1 : 1;
        marks.push({ x1: x + outX * gap, y1: y, x2: x + outX * (gap + length), y2: y });
        marks.push({ x1: x, y1: y + outY * gap, x2: x, y2: y + outY * (gap + length) });
      }
  }
  return {
    pageWidth: pt(geometry.width + margin * 2),
    pageHeight: pt(geometry.height + margin * 2),
    image: bleedBox,
    bleedBox,
    trimBox: trim,
    marks,
  };
}
