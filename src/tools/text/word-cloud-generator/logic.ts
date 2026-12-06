import { contrastRatio } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { STOP_WORDS } from './stop-words';
import { s } from './strings';

export type WordCount = { word: string; count: number };

export type Counted = {
  /** The words for the cloud, most frequent first, at most `maxWords`. */
  words: WordCount[];
  /** Every word occurrence read (text mode) or the sum of the counts (list mode). */
  total: number;
  /** Different words that passed the filters, before `maxWords` was applied. */
  distinct: number;
};

export type CountOptions = Pick<
  Options,
  'source' | 'stopWords' | 'numbers' | 'minCount' | 'maxWords' | 'exclude'
>;

/** Most lines a pasted list may have. */
export const MAX_LIST_LINES = 100_000;

/** Whether a folded word is one of the common English words the filter leaves out. */
export function isStopWord(folded: string): boolean {
  return STOP_WORDS.has(folded.replace(/’/g, "'"));
}

/*
 * Control characters, bidi marks, embeddings, overrides and isolates, the byte
 * order mark and lone surrogates never belong in a word drawn on its own: a
 * stray right-to-left override would reorder what follows it, and most of
 * them are not allowed in an SVG file at all. Joiners (ZWJ, ZWNJ) stay: emoji
 * sequences and Persian or Indic words need them.
 */
const INVISIBLE = /[\p{Cc}\p{Cs}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu;

/** A word as it is counted: composed, without invisible characters, trimmed. */
export function cleanWord(word: string): string {
  return word.normalize('NFC').replace(INVISIBLE, '').trim();
}

/** Case folding for counting: "The" and "the" are one word. */
export function foldWord(word: string): string {
  return cleanWord(word).toLowerCase();
}

const NUMBER = /^[\p{N}]+(?:[.,:/'’][\p{N}]+)*$/u;

/** The person's own words to leave out, folded. */
export function parseExclusions(text: string): Set<string> {
  return new Set(
    text
      .split(/[\s,;]+/u)
      .map(foldWord)
      .filter((word) => word !== ''),
  );
}

/** Counts the words of a text, or reads a pasted list, and applies the filters. */
export function countWords(text: string, options: CountOptions): Counted {
  const counts = options.source === 'list' ? readList(text) : countText(text, options);
  const exclude = parseExclusions(options.exclude);
  const minCount = Math.max(1, Number.isFinite(options.minCount) ? options.minCount : 1);
  const kept: WordCount[] = [];
  let total = 0;
  for (const [key, entry] of counts) {
    total += entry.count;
    if (exclude.has(key) || entry.count < minCount) continue;
    kept.push(entry);
  }
  kept.sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
  const maxWords = Math.max(1, Math.round(options.maxWords));
  return { words: kept.slice(0, maxWords), total, distinct: kept.length };
}

/** Counts word-like segments with Intl.Segmenter, so any script is split correctly. */
function countText(text: string, options: CountOptions): Map<string, WordCount> {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    throw new ToolError(s.noSegmenter);
  }
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  const counts = new Map<string, WordCount>();
  for (const part of segmenter.segment(text)) {
    if (!part.isWordLike) continue;
    const word = foldWord(part.segment);
    if (word === '') continue;
    if (options.numbers && NUMBER.test(word)) continue;
    if (options.stopWords && isStopWord(word)) continue;
    const entry = counts.get(word);
    if (entry) entry.count += 1;
    else counts.set(word, { word, count: 1 });
  }
  return counts;
}

/**
 * Reads "word, count" lines. The count follows the last comma or tab, so a
 * phrase may contain commas. The same word twice (in any case) adds up; the
 * spelling of its first line is kept.
 */
export function readList(text: string): Map<string, WordCount> {
  const counts = new Map<string, WordCount>();
  const lines = text.split(/\r\n?|\n/);
  if (lines.length > MAX_LIST_LINES) throw new ToolError(s.tooManyLines(MAX_LIST_LINES));
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    const cut = Math.max(line.lastIndexOf(','), line.lastIndexOf('\t'));
    const word = cleanWord(cut < 0 ? '' : line.slice(0, cut));
    const countText = cut < 0 ? '' : line.slice(cut + 1).trim();
    const count = /^\d+(?:\.\d+)?$/.test(countText) ? Number(countText) : Number.NaN;
    if (word === '' || !(count > 0) || !Number.isFinite(count)) {
      throw new ToolError(s.badListLine(index + 1), { detail: s.badListDetail });
    }
    const key = word.toLowerCase();
    const entry = counts.get(key);
    if (entry) entry.count += count;
    else counts.set(key, { word, count });
  });
  return counts;
}

export type Scale = Options['scale'];

/**
 * Font size for each word, from `largest` for the most frequent down to
 * `smallest` for the least, along the chosen scale. Equal counts give equal
 * sizes; a single count gives every word the largest size.
 */
export function fontSizes(
  counts: number[],
  scale: Scale,
  largest: number,
  smallest: number,
): number[] {
  const f = scale === 'log' ? Math.log : scale === 'sqrt' ? Math.sqrt : (value: number) => value;
  const values = counts.map((count) => f(Math.max(count, Number.MIN_VALUE)));
  const low = Math.min(...values);
  const high = Math.max(...values);
  return values.map((value) => {
    const t = high > low ? (value - low) / (high - low) : 1;
    return Math.round(smallest + t * (largest - smallest));
  });
}

/** Largest and smallest font size, in pixels, for a picture and the "largest word" option. */
export function sizeRange(width: number, height: number, largestPercent: number) {
  const largest = Math.max(12, Math.round((Math.min(width, height) * largestPercent) / 100));
  const smallest = Math.max(10, Math.round(largest / 6));
  return { largest, smallest: Math.min(smallest, largest) };
}

const MIXED_ANGLES = [-60, -30, 0, 30, 60] as const;

/** The angle of one word, in degrees. "Some" turns about a quarter of the words upright. */
export function rotationFor(mode: Options['rotation'], random: () => number): number {
  if (mode === 'none') return 0;
  if (mode === 'some') return random() < 0.25 ? -90 : 0;
  return MIXED_ANGLES[Math.floor(random() * MIXED_ANGLES.length)] ?? 0;
}

/** The colors of each palette. Chosen for this tool. */
export const PALETTES: Record<Options['palette'], readonly string[]> = {
  ocean: ['#0b3954', '#087e8b', '#16697a', '#3a7ca5', '#1d4e89'],
  sunset: ['#9e2a2b', '#c8553d', '#b5651d', '#540b0e', '#d1495b'],
  forest: ['#283618', '#606c38', '#386641', '#4f772d', '#8a5a19'],
  berry: ['#5f0f40', '#9a031e', '#7b2cbf', '#c9184a', '#3c096c'],
  ink: ['#111111', '#333333', '#555555'],
  chalk: ['#ffffff', '#e8e8e8', '#cccccc'],
};

/**
 * Whether some colors of the palette are hard to read on the background: a
 * contrast below 3 to 1, the least WCAG asks of large text.
 */
export function lowContrast(palette: Options['palette'], background: string | null): boolean {
  if (background === null || !HEX_COLOR.test(background)) return false;
  return PALETTES[palette].some((color) => contrastRatio(color, background) < 3);
}

export function colorFor(palette: Options['palette'], random: () => number): string {
  const colors = PALETTES[palette];
  return colors[Math.floor(random() * colors.length)] ?? colors[0] ?? '#000000';
}

/** System font stacks only: no font file is embedded or fetched. */
export const FONT_STACKS: Record<Options['font'], string> = {
  sans: code`system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`,
  serif: code`Georgia, Cambria, 'Times New Roman', Times, serif`,
  mono: code`ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace`,
};

/** The picture's size in pixels, from the size option. */
export function pictureSize(size: Options['size']): { width: number; height: number } {
  const [width, height] = size.split('x').map(Number);
  return { width: width || 1200, height: height || 630 };
}

export type Placed = {
  text: string;
  count: number;
  /** Center of the text on its baseline, relative to the picture's center. */
  x: number;
  y: number;
  size: number;
  rotate: number;
  color: string;
  /**
   * Drawn smaller than its count calls for, because it did not fit at that
   * size. Its size no longer shows how often it appears, so the page says so.
   */
  smaller: boolean;
};

export type Shape = Options['shape'];

/**
 * Whether a point (relative to the picture's center) lies inside the shape
 * that fills a picture of this size. Spiral and rectangle are bounded by the
 * picture itself.
 */
export function insideShape(shape: Shape, x: number, y: number, width: number, height: number) {
  const a = width / 2;
  const b = height / 2;
  switch (shape) {
    case 'ellipse':
      return (x / a) ** 2 + (y / b) ** 2 <= 1;
    case 'circle': {
      const r = Math.min(a, b);
      return x * x + y * y <= r * r;
    }
    case 'diamond':
      return Math.abs(x) / a + Math.abs(y) / b <= 1;
    default:
      return Math.abs(x) <= a && Math.abs(y) <= b;
  }
}

/** Whether a whole box lies inside the shape: for these convex shapes, its four corners do. */
export function boxInsideShape(
  shape: Shape,
  box: { x0: number; y0: number; x1: number; y1: number },
  width: number,
  height: number,
): boolean {
  return (
    insideShape(shape, box.x0, box.y0, width, height) &&
    insideShape(shape, box.x1, box.y0, width, height) &&
    insideShape(shape, box.x0, box.y1, width, height) &&
    insideShape(shape, box.x1, box.y1, width, height)
  );
}

/** Text that is safe inside an XML element or a double-quoted attribute. */
export function escapeXml(text: string): string {
  return text
    .replace(INVISIBLE, '')
    .replace(/[￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export type PictureStyle = {
  width: number;
  height: number;
  /** A #rrggbb color, or null for a transparent background. */
  background: string | null;
  font: Options['font'];
  bold: boolean;
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** The cloud as an SVG document, built as text with every word escaped. */
export function buildSvg(words: Placed[], style: PictureStyle): string {
  const { width, height } = style;
  const family = escapeXml(FONT_STACKS[style.font]);
  const weight = style.bold ? 'bold' : 'normal';
  const lines = [
    code`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (style.background && HEX_COLOR.test(style.background)) {
    lines.push(
      code`<rect width="${width}" height="${height}" fill="${style.background.toLowerCase()}"/>`,
    );
  }
  lines.push(
    code`<g transform="translate(${width / 2} ${height / 2})" font-family="${family}" font-weight="${weight}" text-anchor="middle">`,
  );
  for (const word of words) {
    const fill = HEX_COLOR.test(word.color) ? word.color : '#000000';
    const transform =
      word.rotate === 0
        ? code`translate(${round(word.x)} ${round(word.y)})`
        : code`translate(${round(word.x)} ${round(word.y)}) rotate(${word.rotate})`;
    lines.push(
      code`<text transform="${transform}" font-size="${word.size}" fill="${fill}">${escapeXml(word.text)}</text>`,
    );
  }
  lines.push(code`</g>`, code`</svg>`);
  return `${lines.join('\n')}\n`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The text alternative to the picture: every word of the cloud with its count
 * and whether it was drawn, most frequent first.
 */
export function wordTable(words: WordCount[], placed: Placed[]): string[][] {
  const drawn = new Map(placed.map((word) => [word.text, word]));
  return words.map((word) => {
    const shown = drawn.get(word.word);
    return [
      word.word,
      formatNumber(word.count, Number.isInteger(word.count) ? 0 : 2),
      !shown ? s.noDidNotFit : shown.smaller ? s.yesSmaller : s.yes,
    ];
  });
}

/** A short description of the picture for people who cannot see it. */
export function pictureAlt(placed: Placed[]): string {
  const top = [...placed]
    .sort((a, b) => b.size - a.size || b.count - a.count)
    .slice(0, 5)
    .map((word) => word.text)
    .join(', ');
  return s.pictureAlt(placed.length, top);
}
