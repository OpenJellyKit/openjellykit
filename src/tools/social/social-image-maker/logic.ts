import { code } from '@/lib/strings';
import { s } from './strings';

export type Rect = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

export type Guide =
  | { shape: 'rect'; tone: 'keep' | 'covered'; rect: Rect; label: string; note: string }
  | { shape: 'circle'; cx: number; cy: number; r: number; label: string; note: string };

export type SizePreset = Size & {
  label: string;
  /** Where text and logos should sit; the whole canvas when absent. */
  safe?: Rect;
  guides: readonly Guide[];
};

/**
 * Commonly recommended sizes and the parts of them each platform crops or
 * covers. The zones are approximate by nature: platforms move their
 * interface around, so they are kept here in one place to revise.
 */
export const SIZES = {
  'instagram-square': {
    label: s.instagramSquare,
    width: 1080,
    height: 1080,
    guides: [
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 135, y: 0, width: 810, height: 1080 },
        label: s.guideGridCrop,
        note: s.guideGridCropNote,
      },
    ],
  },
  'instagram-portrait': {
    label: s.instagramPortrait,
    width: 1080,
    height: 1350,
    guides: [
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 33.75, y: 0, width: 1012.5, height: 1350 },
        label: s.guideGridCrop,
        note: s.guideGridCropNote,
      },
    ],
  },
  'instagram-story': {
    label: s.instagramStory,
    width: 1080,
    height: 1920,
    safe: { x: 0, y: 250, width: 1080, height: 1330 },
    guides: [
      {
        shape: 'rect',
        tone: 'covered',
        rect: { x: 0, y: 0, width: 1080, height: 250 },
        label: s.guideStoryTop,
        note: s.guideStoryTopNote,
      },
      {
        shape: 'rect',
        tone: 'covered',
        rect: { x: 0, y: 1580, width: 1080, height: 340 },
        label: s.guideStoryBottom,
        note: s.guideStoryBottomNote,
      },
    ],
  },
  'x-post': { label: s.xPost, width: 1600, height: 900, guides: [] },
  'x-header': {
    label: s.xHeader,
    width: 1500,
    height: 500,
    guides: [
      {
        shape: 'circle',
        cx: 190,
        cy: 480,
        r: 140,
        label: s.guideAvatar,
        note: s.guideAvatarNote,
      },
    ],
  },
  'facebook-post': { label: s.facebookPost, width: 1200, height: 630, guides: [] },
  'facebook-cover': {
    label: s.facebookCover,
    width: 1640,
    height: 624,
    safe: { x: 265, y: 0, width: 1110, height: 624 },
    guides: [
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 265, y: 0, width: 1110, height: 624 },
        label: s.guideMobileCover,
        note: s.guideMobileCoverNote,
      },
    ],
  },
  'linkedin-post': { label: s.linkedinPost, width: 1200, height: 627, guides: [] },
  'linkedin-banner': {
    label: s.linkedinBanner,
    width: 1584,
    height: 396,
    guides: [
      {
        shape: 'circle',
        cx: 230,
        cy: 380,
        r: 150,
        label: s.guideAvatar,
        note: s.guideAvatarNote,
      },
    ],
  },
  'youtube-thumbnail': {
    label: s.youtubeThumbnail,
    width: 1280,
    height: 720,
    guides: [
      {
        shape: 'rect',
        tone: 'covered',
        rect: { x: 1120, y: 632, width: 140, height: 68 },
        label: s.guideTimestamp,
        note: s.guideTimestampNote,
      },
    ],
  },
  'youtube-banner': {
    label: s.youtubeBanner,
    width: 2560,
    height: 1440,
    safe: { x: 507, y: 508.5, width: 1546, height: 423 },
    guides: [
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 0, y: 508.5, width: 2560, height: 423 },
        label: s.guideYoutubeDesktop,
        note: s.guideYoutubeDesktopNote,
      },
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 352.5, y: 508.5, width: 1855, height: 423 },
        label: s.guideYoutubeTablet,
        note: s.guideYoutubeTabletNote,
      },
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 507, y: 508.5, width: 1546, height: 423 },
        label: s.guideYoutubeAll,
        note: s.guideYoutubeAllNote,
      },
    ],
  },
  'pinterest-pin': { label: s.pinterestPin, width: 1000, height: 1500, guides: [] },
  'link-preview': {
    label: s.linkPreview,
    width: 1200,
    height: 630,
    guides: [
      {
        shape: 'rect',
        tone: 'keep',
        rect: { x: 285, y: 0, width: 630, height: 630 },
        label: s.guideSquareCrop,
        note: s.guideSquareCropNote,
      },
    ],
  },
} as const satisfies Record<string, SizePreset>;

export type FixedSizeId = keyof typeof SIZES;
export type SizeId = FixedSizeId | 'custom';

export const MIN_SIDE = 100;
export const MAX_SIDE = 4096;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function isFixedSize(id: string): id is FixedSizeId {
  return Object.hasOwn(SIZES, id);
}

/** The preset for a size id, or a bare custom size with no zones. */
export function resolveSize(id: SizeId, width: number, height: number): SizePreset {
  if (id !== 'custom' && isFixedSize(id)) return SIZES[id];
  return {
    label: s.customSize,
    width: Math.round(clamp(width, MIN_SIDE, MAX_SIDE)),
    height: Math.round(clamp(height, MIN_SIDE, MAX_SIDE)),
    guides: [],
  };
}

export function fileNameFor(id: SizeId, size: Size): string {
  return code`${id}-${size.width}x${size.height}`;
}

export const ZIP_NAME = code`social-images.zip`;

// ---------------------------------------------------------------- text layout

export type FontWeight = 'bold' | 'normal';
/** Width in pixels of `text` at `px`, as the canvas would draw it. */
export type Measure = (text: string, px: number, weight: FontWeight) => number;

function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/** Splits a word that is wider than the line into pieces that fit. */
function breakWord(word: string, maxWidth: number, fits: (text: string) => boolean): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const g of graphemes(word)) {
    if (current && !fits(current + g)) {
      pieces.push(current);
      current = g;
    } else {
      current += g;
    }
  }
  if (current) pieces.push(current);
  return maxWidth > 0 ? pieces : [word];
}

/**
 * Greedy word wrap. Explicit line breaks are kept; runs of spaces collapse.
 * A word too long for a line (a URL, or text in a script without spaces) is
 * broken between characters.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  px: number,
  weight: FontWeight,
  measure: Measure,
): string[] {
  const fits = (candidate: string) => measure(candidate, px, weight) <= maxWidth;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (fits(word)) {
        line = word;
      } else {
        const pieces = breakWord(word, maxWidth, fits);
        lines.push(...pieces.slice(0, -1));
        line = pieces.at(-1) ?? '';
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type Align = 'left' | 'center' | 'right';
export type VAlign = 'top' | 'middle' | 'bottom';

export type DesignText = {
  headline: string;
  subtitle: string;
  smallPrint: string;
  /** 100 is the natural size. */
  textSize: number;
  align: Align;
  valign: VAlign;
  /** Width over height of the logo, or null for no logo. */
  logoAspect: number | null;
  logoCorner: Corner;
  /** Logo height as a percentage of the shorter side of the content area. */
  logoSize: number;
};

export type Line = { text: string; x: number; y: number };
export type TextBlock = { lines: Line[]; px: number };

export type Layout = {
  content: Rect;
  headline: TextBlock;
  subtitle: TextBlock;
  smallPrint: TextBlock;
  smallPrintAlign: Align;
  logo: Rect | null;
  /** True when some text had to be cut off. */
  overflow: boolean;
};

const HEADLINE_LEADING = 1.15;
const SUBTITLE_LEADING = 1.35;
const MIN_FIT = 0.35;

export function inset(rect: Rect, by: number): Rect {
  const dx = Math.min(by, rect.width / 2);
  const dy = Math.min(by, rect.height / 2);
  return {
    x: rect.x + dx,
    y: rect.y + dy,
    width: rect.width - 2 * dx,
    height: rect.height - 2 * dy,
  };
}

/**
 * Keeps the lines that fit in `maxLines`, marking the cut with an ellipsis.
 * The last line gives up characters until the ellipsis fits beside them.
 */
function truncate(lines: string[], maxLines: number, fits: (text: string) => boolean): string[] {
  if (lines.length <= maxLines) return lines;
  if (maxLines <= 0) return [];
  const kept = lines.slice(0, maxLines);
  const parts = graphemes(kept[maxLines - 1] ?? '');
  while (parts.length > 0 && !fits(`${parts.join('')}…`)) parts.pop();
  kept[maxLines - 1] = `${parts.join('').trimEnd()}…`;
  return kept;
}

/**
 * Decides where every piece of text and the logo go. The text shrinks until
 * it fits the space left by the logo and the small print, down to about a
 * third of its natural size; past that the end is cut off and `overflow` is set.
 */
export function layoutDesign(size: SizePreset, design: DesignText, measure: Measure): Layout {
  const area = size.safe ?? { x: 0, y: 0, width: size.width, height: size.height };
  const content = inset(area, Math.round(Math.min(area.width, area.height) * 0.07));
  const unit = Math.min(content.width, content.height * 1.6);
  const scale = clamp(design.textSize, 10, 400) / 100;
  const gap = Math.max(4, unit * 0.035);

  const smallPx = design.smallPrint.trim() ? Math.max(10, unit * 0.04) : 0;

  let logo: Rect | null = null;
  if (design.logoAspect !== null && design.logoAspect > 0 && Number.isFinite(design.logoAspect)) {
    const shorter = Math.min(content.width, content.height);
    let height = (shorter * clamp(design.logoSize, 1, 100)) / 100;
    let width = height * design.logoAspect;
    if (width > content.width * 0.5) {
      width = content.width * 0.5;
      height = width / design.logoAspect;
    }
    const right = design.logoCorner.endsWith('right');
    const bottom = design.logoCorner.startsWith('bottom');
    logo = {
      x: right ? content.x + content.width - width : content.x,
      y: bottom ? content.y + content.height - height : content.y,
      width,
      height,
    };
  }

  const logoTop = logo && design.logoCorner.startsWith('top') ? logo.height : 0;
  const logoBottom = logo && design.logoCorner.startsWith('bottom') ? logo.height : 0;
  const smallBand = smallPx ? smallPx * 1.3 : 0;
  const topBand = logoTop ? logoTop + gap : 0;
  const bottomBandHeight = Math.max(logoBottom, smallBand);
  const bottomBand = bottomBandHeight ? bottomBandHeight + gap : 0;

  const textArea: Rect = {
    x: content.x,
    y: content.y + topBand,
    width: content.width,
    height: Math.max(0, content.height - topBand - bottomBand),
  };

  const headlinePx0 = unit * 0.1 * scale;
  const subtitlePx0 = Math.max(headlinePx0 * 0.45, unit * 0.03);
  const hasHeadline = design.headline.trim() !== '';
  const hasSubtitle = design.subtitle.trim() !== '';

  let fit = 1;
  let headlineLines: string[] = [];
  let subtitleLines: string[] = [];
  let hPx = headlinePx0;
  let sPx = subtitlePx0;
  const measureHeight = () =>
    (hasHeadline ? headlineLines.length * hPx * HEADLINE_LEADING : 0) +
    (hasHeadline && hasSubtitle ? hPx * 0.45 : 0) +
    (hasSubtitle ? subtitleLines.length * sPx * SUBTITLE_LEADING : 0);

  for (;;) {
    hPx = headlinePx0 * fit;
    sPx = subtitlePx0 * fit;
    headlineLines = hasHeadline
      ? wrapText(design.headline, textArea.width, hPx, 'bold', measure)
      : [];
    subtitleLines = hasSubtitle
      ? wrapText(design.subtitle, textArea.width, sPx, 'normal', measure)
      : [];
    if (measureHeight() <= textArea.height || fit <= MIN_FIT) break;
    fit = Math.max(MIN_FIT, fit * 0.92);
  }

  let overflow = false;
  if (measureHeight() > textArea.height) {
    overflow = true;
    // Give the headline the room first, then whatever is left to the subtitle.
    const headlineRoom = Math.floor(textArea.height / (hPx * HEADLINE_LEADING));
    headlineLines = truncate(
      headlineLines,
      headlineRoom,
      (text) => measure(text, hPx, 'bold') <= textArea.width,
    );
    const used =
      headlineLines.length * hPx * HEADLINE_LEADING + (headlineLines.length ? hPx * 0.45 : 0);
    const subtitleRoom = Math.floor((textArea.height - used) / (sPx * SUBTITLE_LEADING));
    subtitleLines = truncate(
      subtitleLines,
      Math.max(0, subtitleRoom),
      (text) => measure(text, sPx, 'normal') <= textArea.width,
    );
  }

  const blockHeight = measureHeight();
  const startY =
    design.valign === 'top'
      ? textArea.y
      : design.valign === 'bottom'
        ? textArea.y + textArea.height - blockHeight
        : textArea.y + (textArea.height - blockHeight) / 2;
  const x =
    design.align === 'left'
      ? textArea.x
      : design.align === 'right'
        ? textArea.x + textArea.width
        : textArea.x + textArea.width / 2;

  let y = startY;
  const place = (lines: string[], px: number, leading: number): Line[] =>
    lines.map((text) => {
      const line = { text, x, y: y + (px * leading) / 2 };
      y += px * leading;
      return line;
    });
  const headline = { lines: place(headlineLines, hPx, HEADLINE_LEADING), px: hPx };
  if (headlineLines.length && subtitleLines.length) y += hPx * 0.45;
  const subtitle = { lines: place(subtitleLines, sPx, SUBTITLE_LEADING), px: sPx };

  const smallPrint: TextBlock = { lines: [], px: smallPx };
  const smallAlign = smallPrintAlign(design, logoBottom > 0);
  if (smallPx) {
    const fitsLine = truncateToWidth(
      design.smallPrint.replace(/\s+/g, ' ').trim(),
      content.width - (logoBottom ? (logo?.width ?? 0) + gap : 0),
      smallPx,
      measure,
    );
    smallPrint.lines.push({
      text: fitsLine,
      x:
        smallAlign === 'left'
          ? content.x
          : smallAlign === 'right'
            ? content.x + content.width
            : content.x + content.width / 2,
      y: content.y + content.height - smallBand / 2,
    });
  }

  return { content, headline, subtitle, smallPrint, smallPrintAlign: smallAlign, logo, overflow };
}

/** Small print sits opposite a bottom logo, otherwise it follows the text. */
export function smallPrintAlign(
  design: Pick<DesignText, 'align' | 'logoCorner'>,
  logoAtBottom: boolean,
): Align {
  if (!logoAtBottom) return design.align;
  return design.logoCorner === 'bottom-left' ? 'right' : 'left';
}

function truncateToWidth(text: string, maxWidth: number, px: number, measure: Measure): string {
  if (measure(text, px, 'normal') <= maxWidth) return text;
  const parts = graphemes(text);
  while (parts.length > 0 && measure(`${parts.join('')}…`, px, 'normal') > maxWidth) parts.pop();
  return parts.length ? `${parts.join('')}…` : '';
}

// ---------------------------------------------------------------- painting maths

/** The image rectangle that covers the frame, centred, cropping the overflow. */
export function coverRect(source: Size, target: Size): Rect {
  const scale = Math.max(target.width / source.width, target.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  return { x: (target.width - width) / 2, y: (target.height - height) / 2, width, height };
}

/**
 * End points of a linear gradient across a box, with CSS's meaning of the
 * angle: 0° runs bottom to top, 90° left to right, and the line is long
 * enough for the corners to take the end colors.
 */
export function gradientLine(
  size: Size,
  angleDeg: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const theta = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(theta);
  const dy = -Math.cos(theta);
  const half = (Math.abs(size.width * dx) + Math.abs(size.height * dy)) / 2;
  const cx = size.width / 2;
  const cy = size.height / 2;
  const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
  return {
    x0: round(cx - dx * half),
    y0: round(cy - dy * half),
    x1: round(cx + dx * half),
    y1: round(cy + dy * half),
  };
}

function channel(hex: string, index: number): number {
  const value = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

/** WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return 21;
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The weakest contrast the text has against any of the background colors. */
export function weakestContrast(text: string, backgrounds: readonly string[]): number {
  return Math.min(21, ...backgrounds.map((color) => contrastRatio(text, color)));
}

const FONT_STACKS = {
  sans: code`system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`,
  serif: code`Georgia, "Times New Roman", Times, serif`,
  mono: code`ui-monospace, Menlo, Consolas, "Courier New", monospace`,
} as const;

export type FontFamily = keyof typeof FONT_STACKS;

/** A CSS font shorthand for the canvas. */
export function fontFor(family: FontFamily, px: number, weight: FontWeight): string {
  const w = weight === 'bold' ? '700' : '400';
  return code`${w} ${Math.max(1, Math.round(px * 100) / 100)}px ${FONT_STACKS[family]}`;
}
