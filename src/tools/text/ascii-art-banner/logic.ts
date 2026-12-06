import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { charCount } from '@/lib/text';
import { FONTS, type FontId } from './fonts';
import type { Options } from './options';
import { s } from './strings';

/** Most characters drawn at once; a banner is a heading, not a document. */
export const MAX_CHARS = 500;
/** Most input lines drawn at once. */
export const MAX_LINES = 20;

export type Banner = {
  /** The finished banner, ready to copy. Empty when there was nothing to draw. */
  art: string;
  /** Characters the font has no letter for, each once, in the order they first appear. */
  missing: string[];
  /** The text the banner spells, for people who cannot see the drawing. */
  reading: string;
  lines: number;
  columns: number;
};

/** A font as the drawing step needs it: whether it has a letter, and how to draw a line. */
export type BannerFont = {
  /** Height of one row of letters, in lines. */
  height: number;
  hasGlyph: (codePoint: number) => boolean;
  draw: (line: string, layout: Options['layout'], width: number | undefined) => string;
};

const loadFiglet = lazyLib(async () => (await import('figlet')).default);
const loaded = new Map<FontId, Promise<BannerFont>>();

/** Loads a font once (its own small chunk) and keeps it for the rest of the visit. */
export function loadFont(id: FontId): Promise<BannerFont> {
  let pending = loaded.get(id);
  if (!pending) {
    pending = (async (): Promise<BannerFont> => {
      const [figlet, source] = await Promise.all([loadFiglet(), FONTS[id].load()]);
      const metadata = figlet.parseFont(id, source.default);
      const glyphs = figlet.figFonts[id];
      const hardBlank = metadata.hardBlank ?? '$';
      const height = metadata.height ?? 1;
      return {
        height,
        hasGlyph: (codePoint) => glyphHasInk(glyphs?.[codePoint], hardBlank),
        draw: (line, layout, width) =>
          figlet.textSync(line, {
            font: id,
            horizontalLayout: HORIZONTAL[layout],
            ...(width === undefined ? {} : { width, whitespaceBreak: true }),
          }),
      };
    })().catch((error: unknown) => {
      loaded.delete(id);
      throw new ToolError(s.fontFailed, { cause: error });
    });
    loaded.set(id, pending);
  }
  return pending;
}

/**
 * Whether a font's drawing of a character shows anything. A font may list a
 * character it lacks as an empty drawing, which would otherwise vanish silently.
 */
export function glyphHasInk(rows: unknown, hardBlank: string): boolean {
  if (!Array.isArray(rows)) return false;
  return rows.some((row) => typeof row === 'string' && row.split(hardBlank).join('').trim() !== '');
}

const HORIZONTAL = {
  default: 'default',
  full: 'full',
  fitted: 'fitted',
  // eslint-disable-next-line toolbox/no-hardcoded-strings -- the library's name for a layout, not words
  smush: 'controlled smushing',
  // eslint-disable-next-line toolbox/no-hardcoded-strings -- the library's name for a layout, not words
  universal: 'universal smushing',
} as const;

/** Draws `text` as a banner in the chosen font. */
export async function makeBanner(text: string, options: Options): Promise<Banner> {
  const lines = splitInput(text);
  if (lines.length === 0) return { art: '', missing: [], reading: '', lines: 0, columns: 0 };
  const font = await loadFont(options.font);
  return drawBanner(lines, font, options);
}

/**
 * Checks the input against the limits and splits it into lines. Tabs and other
 * spaces become plain spaces, and the text is composed (NFC) so that an accent
 * typed as two code points finds the font's accented letter if it has one.
 */
export function splitInput(text: string): string[] {
  if (charCount(text) > MAX_CHARS) throw new ToolError(s.tooLong(MAX_CHARS));
  const normal = text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]/gu, ' ');
  if (normal.trim() === '') return [];
  const lines = normal.split('\n');
  // Blank lines at either end draw nothing worth keeping.
  while (lines.length > 0 && (lines[0] ?? '').trim() === '') lines.shift();
  while (lines.length > 0 && (lines.at(-1) ?? '').trim() === '') lines.pop();
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  return lines;
}

/** The drawing step, separate from loading so it can be tested with any font. */
export function drawBanner(lines: string[], font: BannerFont, options: Options): Banner {
  const missing: string[] = [];
  const kept = lines.map((line) => {
    let out = '';
    for (const char of line) {
      const codePoint = char.codePointAt(0) ?? 0;
      if (char === ' ' || font.hasGlyph(codePoint)) {
        out += char;
      } else if (!missing.includes(char)) {
        missing.push(char);
      }
    }
    return out;
  });
  if (kept.every((line) => line.trim() === '')) {
    if (missing.length > 0) throw new ToolError(s.nothingDrawable);
    return { art: '', missing, reading: '', lines: 0, columns: 0 };
  }

  const width = options.wrap ? Math.max(20, Math.round(options.width)) : undefined;
  // Each input line becomes one or more blocks of `font.height` rows.
  const blocks: string[][] = [];
  for (const line of kept) {
    const rows = font.draw(line, options.layout, width).replace(/\r/g, '').split('\n');
    for (let start = 0; start < rows.length; start += font.height) {
      blocks.push(rows.slice(start, start + font.height).map((row) => row.trimEnd()));
    }
  }

  const rows = alignBlocks(blocks, options.align);
  const art = wrapInComment(rows, options.comment);
  const artLines = art.split('\n');
  return {
    art,
    missing,
    reading: kept.join(' ').replace(/\s+/gu, ' ').trim(),
    lines: artLines.length,
    columns: Math.max(...artLines.map(columnsOf)),
  };
}

/** Width of a row in columns: one per code point, as in a monospace font. */
export function columnsOf(row: string): number {
  let count = 0;
  for (const char of row) if (char) count += 1;
  return count;
}

/**
 * Aligns each block (one row of letters) within the widest block, trims the
 * spaces at the end of every line, and drops blank lines above and below.
 */
export function alignBlocks(blocks: string[][], align: Options['align']): string[] {
  const widths = blocks.map((block) => Math.max(0, ...block.map(columnsOf)));
  const widest = Math.max(0, ...widths);
  const rows: string[] = [];
  blocks.forEach((block, index) => {
    const spare = widest - (widths[index] ?? 0);
    const shift = align === 'right' ? spare : align === 'center' ? Math.floor(spare / 2) : 0;
    const pad = ' '.repeat(shift);
    for (const row of block) rows.push(row === '' ? '' : (pad + row).trimEnd());
  });
  while (rows.length > 0 && (rows[0] ?? '').trim() === '') rows.shift();
  while (rows.length > 0 && (rows.at(-1) ?? '').trim() === '') rows.pop();
  return rows;
}

/**
 * Puts comment marks around the banner. Inside a block comment, a closing mark
 * drawn by the letters themselves would end the comment early, so it is split
 * with a space.
 */
export function wrapInComment(rows: string[], style: Options['comment']): string {
  switch (style) {
    case 'slash':
      return rows.map((row) => (row === '' ? '//' : `// ${row}`)).join('\n');
    case 'hash':
      return rows.map((row) => (row === '' ? '#' : `# ${row}`)).join('\n');
    case 'block':
      return ['/*', ...rows.map((row) => row.replace(/\*\//g, '* /')), '*/'].join('\n');
    case 'html':
      return ['<!--', ...rows.map((row) => row.replace(/--(?=!?>)/g, '- -')), '-->'].join('\n');
    default:
      return rows.join('\n');
  }
}

/** How a left-out character is listed: itself if it can be seen, its code point if not. */
export function describeChar(char: string): string {
  const codePoint = char.codePointAt(0) ?? 0;
  if (/^[\p{L}\p{N}\p{P}\p{S}]$/u.test(char)) return char;
  return s.codePoint(codePoint.toString(16).toUpperCase().padStart(4, '0'));
}
