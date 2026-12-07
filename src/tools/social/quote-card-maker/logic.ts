import { contrastRatio, parseHexColor } from '@/engines/css-color';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Align = 'left' | 'center';
export type Family = 'serif' | 'sans' | 'mono';
/** Measures the width of `text` at `px` in the given font. Injected so layout is testable. */
export type Measure = (text: string, font: string) => number;

export const SIZES: Record<Options['size'], Size> = {
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
  landscape: { width: 1600, height: 900 },
  link: { width: 1200, height: 630 },
};

type StyleSpec = {
  family: Family;
  weight: number;
  italic: boolean;
  upper: boolean;
  align: Align;
  /** above: a big mark over the text; corner: a big mark in the top left; bar: an accent bar; inline: “ ” around the text. */
  marks: 'above' | 'corner' | 'bar' | 'inline';
  lineHeight: number;
  /** Largest quote size as a share of the card's width, at 100%. */
  scale: number;
};

export const STYLES: Record<Options['style'], StyleSpec> = {
  classic: {
    family: 'serif',
    weight: 400,
    italic: true,
    upper: false,
    align: 'center',
    marks: 'above',
    lineHeight: 1.3,
    scale: 0.075,
  },
  modern: {
    family: 'sans',
    weight: 700,
    italic: false,
    upper: false,
    align: 'left',
    marks: 'bar',
    lineHeight: 1.2,
    scale: 0.07,
  },
  editorial: {
    family: 'serif',
    weight: 400,
    italic: false,
    upper: false,
    align: 'left',
    marks: 'corner',
    lineHeight: 1.3,
    scale: 0.07,
  },
  typewriter: {
    family: 'mono',
    weight: 400,
    italic: false,
    upper: false,
    align: 'left',
    marks: 'inline',
    lineHeight: 1.45,
    scale: 0.055,
  },
  poster: {
    family: 'sans',
    weight: 800,
    italic: false,
    upper: true,
    align: 'center',
    marks: 'above',
    lineHeight: 1.1,
    scale: 0.085,
  },
};

const STACKS: Record<Family, string> = {
  serif: code`Georgia, 'Times New Roman', Times, serif`,
  sans: code`system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`,
  mono: code`ui-monospace, Menlo, Consolas, 'Courier New', monospace`,
};

export function fontFor(family: Family, px: number, weight = 400, italic = false): string {
  const size = Math.max(1, Math.round(px * 10) / 10);
  return code`${italic ? 'italic ' : ''}${weight} ${size}px ${STACKS[family]}`;
}

/** Splits a word that is wider than the line into pieces that fit, by code point. */
function breakWord(word: string, maxWidth: number, width: (t: string) => number): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const char of Array.from(word)) {
    if (current && width(current + char) > maxWidth) {
      pieces.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/** Greedy word wrap. Line breaks in the text are kept; blank lines collapse to one break. */
export function wrapText(text: string, maxWidth: number, width: (t: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (width(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (width(word) <= maxWidth) {
        line = word;
      } else {
        const pieces = breakWord(word, maxWidth, width);
        line = pieces.pop() ?? '';
        lines.push(...pieces);
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export type TextLine = { text: string; x: number; y: number };

export type Layout = {
  style: StyleSpec;
  quoteFont: string;
  quotePx: number;
  lines: TextLine[];
  bylineFont: string;
  bylinePx: number;
  byline: TextLine[];
  /** A large opening mark: its anchor (text drawn with the style's alignment) and size. */
  mark: { x: number; y: number; px: number; font: string } | null;
  bar: { x: number; y: number; width: number; height: number } | null;
  overflow: boolean;
};

export type LayoutInput = Pick<
  Options,
  'quote' | 'author' | 'detail' | 'style' | 'textSize' | 'quoteMarks'
>;

/**
 * Where everything goes. The quote is set as large as the style and the text
 * size allow, then made smaller step by step until it fits in the space left
 * by the margins, the mark and the byline. Lines are given by their baseline-
 * free top (`y` is the top of the line box) and their alignment anchor.
 */
export function layoutCard(size: Size, input: LayoutInput, measure: Measure): Layout {
  const style = STYLES[input.style];
  const { width, height } = size;
  const pad = Math.round(Math.min(width, height) * 0.09);
  const innerWidth = width - pad * 2;
  const innerHeight = height - pad * 2;
  const marks = input.quoteMarks ? style.marks : null;
  const barWidth = marks === 'bar' ? Math.max(6, Math.round(width * 0.012)) : 0;
  const barGap = marks === 'bar' ? Math.round(width * 0.035) : 0;
  const textLeft = pad + barWidth + barGap;
  const textWidth = innerWidth - barWidth - barGap;
  const anchorX = style.align === 'center' ? width / 2 : textLeft;

  let quote = input.quote.trim();
  if (style.upper) quote = quote.toUpperCase();
  if (marks === 'inline' && quote) quote = s.wrapped(quote);

  const bylineText =
    input.author.trim() || input.detail.trim()
      ? s.byline(input.author.trim(), input.detail.trim())
      : '';
  const bylineFamily: Family = style.family === 'mono' ? 'mono' : 'sans';
  const bylinePx = Math.max(14, Math.round(width * 0.03));
  const bylineFont = fontFor(bylineFamily, bylinePx, 600);
  const bylineLines = bylineText
    ? wrapText(bylineText, textWidth, (t) => measure(t, bylineFont))
    : [];
  const bylineHeight = bylineLines.length * bylinePx * 1.3;
  const bylineGap = bylineLines.length ? Math.round(bylinePx * 1.6) : 0;

  const maxPx = Math.max(12, width * style.scale * (input.textSize / 100));
  const minPx = Math.max(12, width * 0.022);
  let px = maxPx;
  let lines: string[] = [];
  let markHeight = 0;
  let overflow = false;
  for (;;) {
    const font = fontFor(style.family, px, style.weight, style.italic);
    lines = wrapText(quote, textWidth, (t) => measure(t, font));
    markHeight = marks === 'above' || marks === 'corner' ? px * 1.6 : 0;
    const total = markHeight + lines.length * px * style.lineHeight + bylineGap + bylineHeight;
    if (total <= innerHeight) break;
    if (px <= minPx) {
      overflow = true;
      break;
    }
    px = Math.max(minPx, px * 0.94);
  }

  const lineHeight = px * style.lineHeight;
  const blockHeight = markHeight + lines.length * lineHeight + bylineGap + bylineHeight;
  let y = pad + Math.max(0, (innerHeight - blockHeight) / 2);
  const markPx = px * 2.6;
  const mark =
    marks === 'above' || marks === 'corner'
      ? {
          x: marks === 'corner' ? textLeft : anchorX,
          y,
          px: markPx,
          font: fontFor(style.family === 'mono' ? 'serif' : style.family, markPx, 700),
        }
      : null;
  y += markHeight;
  const textTop = y;
  const textLines = lines.map((text, i) => ({ text, x: anchorX, y: y + i * lineHeight }));
  y += lines.length * lineHeight + bylineGap;
  const byline = bylineLines.map((text, i) => ({ text, x: anchorX, y: y + i * bylinePx * 1.3 }));
  const bar =
    marks === 'bar' && lines.length > 0
      ? { x: pad, y: textTop, width: barWidth, height: lines.length * lineHeight }
      : null;

  return {
    style,
    quoteFont: fontFor(style.family, px, style.weight, style.italic),
    quotePx: px,
    lines: textLines,
    bylineFont,
    bylinePx,
    byline,
    mark,
    bar,
    overflow,
  };
}

export type Rect = { x: number; y: number; width: number; height: number };

/** Where to draw an image so it covers the card, centred, keeping its shape. */
export function coverRect(image: Size, card: Size): Rect {
  const scale = Math.max(card.width / image.width, card.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (card.width - width) / 2, y: (card.height - height) / 2, width, height };
}

/** The lowest contrast between the text and the background colors, or null with a photo. */
export function weakestContrast(text: string, backgrounds: readonly string[]): number {
  const ink = parseHexColor(text);
  return Math.min(...backgrounds.map((bg) => contrastRatio(ink, parseHexColor(bg))));
}

export function fileNameFor(size: Options['size']): string {
  const { width, height } = SIZES[size];
  return code`quote-card-${width}x${height}`;
}
