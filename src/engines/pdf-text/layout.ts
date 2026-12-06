/**
 * Rebuilding readable text from positioned runs. A PDF has no words, lines or
 * paragraphs: only strings drawn at coordinates. Everything here is a
 * heuristic, chosen to be right for ordinary single-column documents and
 * predictable for everything else.
 */

/** One string as pdf.js reports it, in PDF user space (y grows upwards). */
export type TextRun = {
  text: string;
  /** Left end of the baseline. */
  x: number;
  /** Baseline. */
  y: number;
  /** Advance width of the whole string. */
  width: number;
  /** Font size after scaling, in points. */
  size: number;
  /** pdf.js saw the end of a line after this run. */
  eol: boolean;
  /** Written right to left. */
  rtl: boolean;
  /** Drawn along the x axis (not rotated). */
  horizontal: boolean;
};

export type TextLine = { text: string; x: number; y: number; size: number };

export type TextBlock = { text: string; size: number; lines: TextLine[] };

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Text content items from pdf.js (`page.getTextContent().items`) as runs.
 * Marked-content markers, which have no string, are dropped; a run with a
 * broken transform keeps its text at the origin.
 */
export function toRuns(items: readonly unknown[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.str !== 'string') continue;
    const transform = Array.isArray(record.transform) ? (record.transform as unknown[]) : [];
    const [a, b, c, d, e, f] = transform;
    const ok = [a, b, c, d, e, f].every(isNumber);
    const scaleX = ok ? Math.hypot(a as number, b as number) : 0;
    runs.push({
      text: record.str,
      x: ok ? (e as number) : 0,
      y: ok ? (f as number) : 0,
      width: isNumber(record.width) ? Math.abs(record.width) : 0,
      size: ok ? Math.hypot(c as number, d as number) : 0,
      eol: record.hasEOL === true,
      rtl: record.dir === 'rtl',
      horizontal: ok && scaleX > 0 && Math.abs(b as number) <= scaleX * 0.05 && (a as number) > 0,
    });
  }
  return runs;
}

const blankLines = /\n{3,}/g;

/** Trims each line's end, drops leading and trailing blank lines, and keeps at most one blank line in a row. */
export function tidyText(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t ]+$/u, ''))
    .join('\n')
    .replace(blankLines, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

/**
 * The text in the order the file draws it, with line breaks where pdf.js saw
 * them. This is what a PDF reader copies, and it usually follows columns.
 */
export function streamText(runs: readonly TextRun[]): string {
  let text = '';
  for (const run of runs) {
    text += run.text;
    if (run.eol) text += '\n';
  }
  return tidyText(text);
}

const startsWithSpace = /^\s/u;
const endsWithSpace = /\s$/u;

function joinRuns(runs: TextRun[], size: number, rtl: boolean): string {
  const ordered = [...runs].sort((p, q) => (rtl ? q.x - p.x : p.x - q.x));
  let text = '';
  let previous: TextRun | null = null;
  for (const run of ordered) {
    if (previous) {
      // Fake bold draws the same string twice, a hair apart.
      if (run.text === previous.text && Math.abs(run.x - previous.x) < size * 0.2) continue;
      const gap = rtl ? previous.x - (run.x + run.width) : run.x - (previous.x + previous.width);
      if (gap > size * 0.15 && !endsWithSpace.test(text) && !startsWithSpace.test(run.text)) {
        text += ' ';
      }
    }
    text += run.text;
    previous = run;
  }
  return text.replace(/\s+/gu, ' ').trim();
}

/** The size most of a line's characters are set in. */
function dominantSize(runs: readonly TextRun[]): number {
  let best = 0;
  let bestLength = -1;
  for (const run of runs) {
    if (run.text.length > bestLength) {
      best = run.size;
      bestLength = run.text.length;
    }
  }
  return best;
}

/**
 * Groups runs into lines by their baselines, top of the page first, and
 * orders each line left to right (right to left when most of it is written
 * that way). Runs whose baselines are within 45% of the font size share a
 * line, so superscripts and subscripts stay put. Gaps wider than about a
 * sixth of the font size become spaces. Rotated runs become lines of their
 * own. Two columns side by side read across, not down: use `streamText` for
 * those.
 */
export function layoutLines(runs: readonly TextRun[]): TextLine[] {
  const usable = runs.filter((run) => run.text.trim() !== '' && run.size > 0);
  usable.sort((p, q) => q.y - p.y || p.x - q.x);
  const groups: { y: number; size: number; runs: TextRun[] }[] = [];
  for (const run of usable) {
    const last = groups.at(-1);
    if (
      run.horizontal &&
      last &&
      last.runs[0]?.horizontal &&
      Math.abs(last.y - run.y) <= Math.max(last.size, run.size) * 0.45
    ) {
      last.runs.push(run);
      last.size = Math.max(last.size, run.size);
    } else {
      groups.push({ y: run.y, size: run.size, runs: [run] });
    }
  }
  const lines: TextLine[] = [];
  for (const group of groups) {
    const size = dominantSize(group.runs);
    let rtlChars = 0;
    let allChars = 0;
    for (const run of group.runs) {
      allChars += run.text.length;
      if (run.rtl) rtlChars += run.text.length;
    }
    const text = joinRuns(group.runs, size, rtlChars * 2 > allChars);
    if (text === '') continue;
    const x = group.runs.reduce((least, run) => Math.min(least, run.x), Infinity);
    lines.push({ text, x, y: group.y, size });
  }
  return lines;
}

function similarSize(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * 0.1;
}

const hyphenEnd = /\p{L}-$/u;

/** Joins a paragraph's lines, closing words split by a hyphen at a line end. */
function joinLines(lines: readonly TextLine[]): string {
  let text = '';
  let previous = '';
  for (const line of lines) {
    // Test the line just added, not the whole paragraph: an end-anchored
    // pattern scans the whole string, which is quadratic on a long block.
    if (text === '') text = line.text;
    else if (hyphenEnd.test(previous)) text += line.text;
    else text += ` ${line.text}`;
    previous = line.text;
  }
  return text;
}

/**
 * Groups consecutive lines into paragraphs: a line joins the one above it
 * when it is set in a similar size and starts within 1.7 line heights below
 * it. A change of size, a wider gap, or a line that is not below the last
 * one starts a new block.
 */
export function groupBlocks(lines: readonly TextLine[]): TextBlock[] {
  const blocks: TextBlock[] = [];
  let current: TextLine[] = [];
  const flush = () => {
    if (current.length === 0) return;
    blocks.push({ text: joinLines(current), size: dominantLineSize(current), lines: current });
    current = [];
  };
  for (const line of lines) {
    const previous = current.at(-1);
    if (previous) {
      const drop = previous.y - line.y;
      const size = Math.max(previous.size, line.size);
      if (!similarSize(previous.size, line.size) || drop <= 0 || drop > size * 1.7) flush();
    }
    current.push(line);
  }
  flush();
  return blocks;
}

function dominantLineSize(lines: readonly TextLine[]): number {
  let best = 0;
  let bestLength = -1;
  for (const line of lines) {
    if (line.text.length > bestLength) {
      best = line.size;
      bestLength = line.text.length;
    }
  }
  return best;
}

/** Lines rebuilt from positions, with a blank line between paragraphs. */
export function layoutText(runs: readonly TextRun[]): string {
  return tidyText(
    groupBlocks(layoutLines(runs))
      .map((block) => block.lines.map((line) => line.text).join('\n'))
      .join('\n\n'),
  );
}

const roundSize = (size: number) => Math.round(size * 2) / 2;

/**
 * The size most of the text is set in, weighted by characters and rounded to
 * half a point. Zero when there is no text.
 */
export function bodySize(blocks: readonly TextBlock[]): number {
  const weights = new Map<number, number>();
  for (const block of blocks) {
    const size = roundSize(block.size);
    weights.set(size, (weights.get(size) ?? 0) + block.text.length);
  }
  let best = 0;
  let bestWeight = 0;
  for (const [size, weight] of weights) {
    if (weight > bestWeight || (weight === bestWeight && size < best)) {
      best = size;
      bestWeight = weight;
    }
  }
  return best;
}

export type HeadingOptions = {
  /** How much larger than body text a heading is set. Default 1.15. */
  ratio?: number;
  /** Longest heading, in characters. Default 200. */
  maxCharacters?: number;
  /** Most lines a heading runs to. Default 3. */
  maxLines?: number;
  /** Deepest level given. Default 3. */
  levels?: number;
};

/**
 * A heading level for each block (1 is the largest), or 0 for body text. A
 * block is a heading when it is set clearly larger than the body size and is
 * short. The distinct heading sizes across all the blocks given, largest
 * first, become levels 1, 2, 3; smaller ones share the last level. Pass every
 * page's blocks at once so levels agree across the document.
 */
export function headingLevels(
  blocks: readonly TextBlock[],
  options: HeadingOptions = {},
): number[] {
  const ratio = options.ratio ?? 1.15;
  const maxCharacters = options.maxCharacters ?? 200;
  const maxLines = options.maxLines ?? 3;
  const deepest = Math.max(1, options.levels ?? 3);
  const body = bodySize(blocks);
  if (body <= 0) return blocks.map(() => 0);
  const isHeading = blocks.map(
    (block) =>
      block.size >= body * ratio &&
      block.lines.length <= maxLines &&
      [...block.text].length <= maxCharacters,
  );
  const sizes = [
    ...new Set(blocks.filter((_, index) => isHeading[index]).map((b) => roundSize(b.size))),
  ].sort((p, q) => q - p);
  return blocks.map((block, index) =>
    isHeading[index] ? Math.min(deepest, sizes.indexOf(roundSize(block.size)) + 1) : 0,
  );
}
