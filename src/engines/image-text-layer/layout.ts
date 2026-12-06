import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

/** Width in pixels of `text` drawn at `fontSize` pixels. */
export type Measure = (text: string, fontSize: number) => number;

export type TextAlign = 'left' | 'center' | 'right';

/** Where a block sits in an area: 0 is flush left/top, 1 flush right/bottom, 0.5 centred. */
export type Anchor = Point;

export const POSITIONS = [
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
] as const;
export type Position = (typeof POSITIONS)[number];

const ANCHOR_OF: Record<Position, Anchor> = {
  'top-left': { x: 0, y: 0 },
  top: { x: 0.5, y: 0 },
  'top-right': { x: 1, y: 0 },
  left: { x: 0, y: 0.5 },
  center: { x: 0.5, y: 0.5 },
  right: { x: 1, y: 0.5 },
  'bottom-left': { x: 0, y: 1 },
  bottom: { x: 0.5, y: 1 },
  'bottom-right': { x: 1, y: 1 },
};

export function anchorOf(position: Position): Anchor {
  return ANCHOR_OF[position];
}

/** Most stamps `tileCenters` will return; past this, drawing would stall the page. */
export const MAX_TILES = 4000;

let segmenter: Intl.Segmenter | null | undefined;

/** User-perceived characters, so an emoji or an accented letter is never split in two. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
  }
  if (!segmenter) return Array.from(text);
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

function breakWord(word: string, maxWidth: number, fontSize: number, measure: Measure): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const g of graphemes(word)) {
    if (piece && measure(piece + g, fontSize) > maxWidth) {
      pieces.push(piece);
      piece = g;
    } else {
      piece += g;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/**
 * Lines of `text` no wider than `maxWidth` at `fontSize`. Line breaks in the text are kept (a blank
 * line stays blank), runs of spaces between words count as one, and a word too long for a line is
 * broken between characters. Empty text gives no lines.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: Measure,
): string[] {
  if (text.trim() === '') return [];
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const word of paragraph.split(/[ \t]+/)) {
      if (!word) continue;
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word, fontSize) <= maxWidth) {
        line = word;
        continue;
      }
      const pieces = breakWord(word, maxWidth, fontSize, measure);
      line = pieces.pop() ?? '';
      lines.push(...pieces);
    }
    lines.push(line);
  }
  return lines;
}

export type TextBlock = {
  lines: string[];
  fontSize: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  width: number;
  height: number;
};

/** The size of `lines` set at `fontSize`: the widest line by the line count times the leading. */
export function measureBlock(
  lines: string[],
  fontSize: number,
  lineHeight: number,
  measure: Measure,
): TextBlock {
  let width = 0;
  for (const line of lines) width = Math.max(width, measure(line, fontSize));
  return { lines, fontSize, lineHeight, width, height: lines.length * fontSize * lineHeight };
}

/** Wraps `text` to `maxWidth` at a fixed size and measures the result. */
export function layoutText(
  text: string,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  measure: Measure,
): TextBlock {
  return measureBlock(wrapText(text, maxWidth, fontSize, measure), fontSize, lineHeight, measure);
}

export type FitOptions = {
  minSize: number;
  maxSize: number;
  lineHeight: number;
};

export type FittedBlock = TextBlock & { fits: boolean };

/**
 * The largest whole-pixel font size, between `minSize` and `maxSize`, at which `text` wraps into
 * `box`. When even `minSize` overflows, the block at `minSize` is returned with `fits: false`.
 */
export function fitText(
  text: string,
  box: Size,
  options: FitOptions,
  measure: Measure,
): FittedBlock {
  const min = Math.max(1, Math.floor(options.minSize));
  const max = Math.max(min, Math.floor(options.maxSize));
  const at = (size: number) => layoutText(text, box.width, size, options.lineHeight, measure);
  const fits = (block: TextBlock) => block.height <= box.height && block.width <= box.width;
  let best = at(min);
  if (!fits(best)) return { ...best, fits: false };
  let low = min;
  let high = max;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const block = at(mid);
    if (fits(block)) {
      best = block;
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return { ...best, fits: true };
}

/**
 * Top-left corner for a block of `block` size placed in `area` at `anchor`, `margin` pixels in from
 * every edge. Anchor 0 is flush with the margin on the left/top, 1 on the right/bottom.
 */
export function placeBlock(area: Size, block: Size, anchor: Anchor, margin = 0): Point {
  return {
    x: margin + anchor.x * (area.width - 2 * margin - block.width),
    y: margin + anchor.y * (area.height - 2 * margin - block.height),
  };
}

/** The size of the box that holds `size` turned by `degrees`. */
export function rotatedBounds(size: Size, degrees: number): Size {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    width: size.width * cos + size.height * sin,
    height: size.width * sin + size.height * cos,
  };
}

/**
 * Centres for a stamp repeated over `area`, each turned by `degrees` about its own centre, with
 * `gap` pixels between their bounding boxes and every other row shifted by half a step (a brick
 * pattern). The grid is centred on the area and covers it to the edges; only stamps that touch the
 * area are returned. Throws a `ToolError` past `MAX_TILES`.
 */
export function tileCenters(area: Size, stamp: Size, gap: number, degrees = 0): Point[] {
  const bounds = rotatedBounds(stamp, degrees);
  if (!(bounds.width > 0 && bounds.height > 0)) throw new ToolError(s.nothingToTile);
  const stepX = bounds.width + Math.max(0, gap);
  const stepY = bounds.height + Math.max(0, gap);
  const halfCols = Math.ceil((area.width / 2 + bounds.width) / stepX);
  const halfRows = Math.ceil((area.height / 2 + bounds.height) / stepY);
  const estimate = (2 * halfCols + 2) * (2 * halfRows + 1);
  if (estimate > MAX_TILES * 4) {
    throw new ToolError(s.tooManyTiles(formatNumber(estimate)), { detail: s.tooManyTilesDetail });
  }
  const cx = area.width / 2;
  const cy = area.height / 2;
  const centers: Point[] = [];
  for (let row = -halfRows; row <= halfRows; row++) {
    const shift = Math.abs(row) % 2 === 1 ? stepX / 2 : 0;
    for (let col = -halfCols - 1; col <= halfCols; col++) {
      const x = cx + col * stepX + shift;
      const y = cy + row * stepY;
      const touches =
        x + bounds.width / 2 > 0 &&
        x - bounds.width / 2 < area.width &&
        y + bounds.height / 2 > 0 &&
        y - bounds.height / 2 < area.height;
      if (touches) centers.push({ x, y });
    }
  }
  if (centers.length > MAX_TILES) {
    throw new ToolError(s.tooManyTiles(formatNumber(centers.length)), {
      detail: s.tooManyTilesDetail,
    });
  }
  return centers;
}
