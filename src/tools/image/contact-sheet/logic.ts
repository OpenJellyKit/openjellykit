import { fitRect, planSheet, type Rect, type SheetPlan, type Size } from '@/engines/image-layout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Pages are drawn at 150 pixels per inch: sharp in print, small enough for any phone's canvas. */
export const DPI = 150;
export const MARGIN = 60;
export const GAP = 24;
export const CAPTION_HEIGHT = 40;
export const CAPTION_FONT_PX = 20;

type PageSpec = { px: Size; pt: Size };

/** Sheet sizes in inches (A4 is 210 × 297 mm). */
const INCHES: Record<'a4' | 'letter', Size> = {
  a4: { width: 210 / 25.4, height: 297 / 25.4 },
  letter: { width: 8.5, height: 11 },
};

/** The page in pixels to draw on and in PDF points (1/72 inch) to print at. */
export function pageSpec(page: Options['page']): PageSpec {
  const [paper, orientation] = page.split('-') as ['a4' | 'letter', 'portrait' | 'landscape'];
  const inches = INCHES[paper];
  const portrait = {
    px: { width: Math.round(inches.width * DPI), height: Math.round(inches.height * DPI) },
    pt: { width: inches.width * 72, height: inches.height * 72 },
  };
  if (orientation === 'portrait') return portrait;
  return {
    px: { width: portrait.px.height, height: portrait.px.width },
    pt: { width: portrait.pt.height, height: portrait.pt.width },
  };
}

export function sheetPlan(count: number, options: Options): SheetPlan {
  return planSheet(count, {
    page: pageSpec(options.page).px,
    columns: options.columns,
    margin: MARGIN,
    gap: GAP,
    captionHeight: options.captions ? CAPTION_HEIGHT : 0,
  });
}

/** Where a thumbnail goes in its cell: shrunk to fit, never enlarged, centred. */
export function thumbRect(size: Size, box: Rect): Rect {
  if (size.width <= box.width && size.height <= box.height) {
    return {
      x: box.x + Math.floor((box.width - size.width) / 2),
      y: box.y + Math.floor((box.height - size.height) / 2),
      width: size.width,
      height: size.height,
    };
  }
  return fitRect(size, box);
}

/** Characters as people see them, so an emoji or an accent is never cut in half. */
function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * The caption that fits in `maxWidth` as measured by `measure`: the whole text, or as much of its
 * start as fits followed by an ellipsis.
 */
export function fitCaption(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (measure(clean) <= maxWidth) return clean;
  const parts = graphemes(clean);
  let low = 0;
  let high = parts.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(parts.slice(0, mid).join('').trimEnd() + s.ellipsis) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low === 0 ? '' : parts.slice(0, low).join('').trimEnd() + s.ellipsis;
}

/** "contact-sheet.pdf"; PNG pages are "contact-sheet.png", or numbered when there are several. */
export function sheetName(format: Options['format'], page: number, pages: number): string {
  if (format === 'pdf' || pages === 1) return code`contact-sheet.${format}`;
  const number = String(page + 1).padStart(String(pages).length, '0');
  return code`contact-sheet-${number}.png`;
}
