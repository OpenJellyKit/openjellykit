import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import { MAX_SIDE, type Options } from './options';
import { s } from './strings';

/** Generic families only: nothing is downloaded and every system has one. */
export const FONT_FAMILY = code`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
/** Average advance of a sans-serif glyph, as a share of the font size (a conservative guess). */
const GLYPH_WIDTH = 0.6;
/** The label never takes more than this share of the width or height. */
const MAX_WIDTH_SHARE = 0.9;
const MAX_HEIGHT_SHARE = 0.3;

/** Width and height rounded to whole pixels, or a `ToolError` when they are not 1 to 4096. */
export function checkedSize(width: number, height: number): { width: number; height: number } {
  const w = Math.round(width);
  const h = Math.round(height);
  const ok = (value: number) => Number.isFinite(value) && value >= 1 && value <= MAX_SIDE;
  if (!ok(w) || !ok(h)) throw new ToolError(s.badSize(MAX_SIDE));
  return { width: w, height: h };
}

/** The words on the image: what the person typed, or its size. */
export function placeholderLabel(label: string, width: number, height: number): string {
  return label.trim() || s.dimensions(width, height);
}

/**
 * A font size that lets the label fill most of the width without being taller than a third of
 * the image, times the person's scale (a percentage). At least 1 pixel.
 */
export function labelFontSize(label: string, width: number, height: number, scale = 100): number {
  const byWidth = (width * MAX_WIDTH_SHARE) / Math.max(GLYPH_WIDTH, labelEms(label));
  const byHeight = height * MAX_HEIGHT_SHARE;
  // A larger scale may not pass the width: the SVG is never measured, so it would overflow.
  return Math.max(1, Math.min(byWidth, Math.min(byWidth, byHeight) * (scale / 100)));
}

/** Wide East Asian characters and emoji take a full em; other glyphs about `GLYPH_WIDTH`. */
const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꥠ-꥿가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u;

/** The label's estimated width in ems, one grapheme at a time. */
function labelEms(label: string): number {
  if (typeof Intl === 'undefined' || !('Segmenter' in Intl)) {
    return charCount(label) * GLYPH_WIDTH;
  }
  let ems = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
    label,
  )) {
    ems += WIDE.test(segment) ? 1 : GLYPH_WIDTH;
  }
  return ems;
}

/** The canvas font shorthand at `px` pixels. */
export function canvasFont(px: number): string {
  return code`${Math.round(px * 100) / 100}px ${FONT_FAMILY}`;
}

/** Shrinks a font size so that text measured at it fits the image across. Never grows it. */
export function shrinkToWidth(fontSize: number, measured: number, width: number): number {
  const room = width * MAX_WIDTH_SHARE;
  return measured > room && measured > 0 ? Math.max(1, (fontSize * room) / measured) : fontSize;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Characters XML 1.0 does not allow at all, even escaped. */
function stripInvalidXml(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '');
}

/** The placeholder as an SVG document that scales to any size. */
export function placeholderSvg(options: Options): string {
  const { width, height } = checkedSize(options.width, options.height);
  const label = stripInvalidXml(placeholderLabel(options.label, width, height));
  const size = Math.round(labelFontSize(label, width, height, options.textSize) * 100) / 100;
  const outline = options.border
    ? code`\n  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="none" stroke="${options.textColor}"/>`
    : '';
  return code`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${options.background}"/>${outline}
  <text x="50%" y="50%" fill="${options.textColor}" font-family="${escapeXml(FONT_FAMILY)}" font-size="${size}" text-anchor="middle" dominant-baseline="central">${escapeXml(label)}</text>
</svg>
`;
}

/** A download name such as placeholder-1200x630. */
export function fileStem(width: number, height: number): string {
  return code`placeholder-${width}x${height}`;
}
