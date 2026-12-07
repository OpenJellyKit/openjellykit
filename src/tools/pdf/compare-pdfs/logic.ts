import { pixelDelta } from '@/engines/image-diff';
import { diffLines, splitLines, type DiffRow, type Segment } from '@/engines/line-diff';
import { isToolError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import { s } from './strings';

/*
 * Everything about comparing two PDFs that is arithmetic: how large the pages
 * are drawn, how two pages of different sizes share one sheet, which pages
 * count as changed at a sensitivity, how the text of the pages lines up, and
 * the report. Drawing the pages and reading their text is the tool's job
 * (pdf.js needs a browser); the pixels and the strings arrive here.
 */

export type Size = { width: number; height: number };

/* ------------------------------------------------------------------------ */
/* Pixels                                                                    */
/* ------------------------------------------------------------------------ */

export type Sensitivity = 'exact' | 'normal' | 'relaxed';

/**
 * The largest per-channel difference (0 to 255) still counted as the same.
 * Two exports of one page differ by a few levels along the edges of letters;
 * 16 is above that noise and far below any real change of ink.
 */
export const TOLERANCE: Record<Sensitivity, number> = { exact: 0, normal: 16, relaxed: 48 };

/** Pixels per PDF point pages are compared at: 144 DPI, twice a screen's nominal 72. */
export const COMPARE_SCALE = 2;
/**
 * The most pixels one compared sheet holds. An A3 page fits at full scale; a larger one is drawn
 * smaller. Three such buffers (both pages and the map) are in memory at once, 16 MB each.
 */
export const MAX_SHEET_PIXELS = 4_000_000;

export type ComparePlan = {
  /** Pixels per point both pages are drawn at. */
  scale: number;
  /** The white sheet both pages are laid on, from their top left corners. */
  width: number;
  height: number;
  /** Each page's own size in pixels, or null where that PDF has no such page. */
  a: Size | null;
  b: Size | null;
  /** Both pages exist and their sizes differ by more than half a point. */
  mismatch: boolean;
};

function checkSize(size: Size): void {
  const { width, height } = size;
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new ToolError(s.badPageSize);
  }
}

/**
 * How a pair of pages is drawn for comparing. Sizes are in points, as the pages are shown (crop
 * box, rotation applied). Both are drawn at one scale, so a point on one is a point on the other.
 */
export function comparePlan(a: Size | null, b: Size | null): ComparePlan {
  if (!a && !b) throw new ToolError(s.badPageSize);
  if (a) checkSize(a);
  if (b) checkSize(b);
  const widest = Math.max(a?.width ?? 0, b?.width ?? 0);
  const tallest = Math.max(a?.height ?? 0, b?.height ?? 0);
  const scale = Math.min(COMPARE_SCALE, Math.sqrt(MAX_SHEET_PIXELS / (widest * tallest)));
  const pixels = (size: Size | null): Size | null =>
    size && {
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
    };
  const pa = pixels(a);
  const pb = pixels(b);
  return {
    scale,
    width: Math.max(pa?.width ?? 0, pb?.width ?? 0),
    height: Math.max(pa?.height ?? 0, pb?.height ?? 0),
    a: pa,
    b: pb,
    mismatch:
      a !== null &&
      b !== null &&
      (Math.abs(a.width - b.width) > 0.5 || Math.abs(a.height - b.height) > 0.5),
  };
}

/**
 * Lays an RGBA picture on a white sheet at least as large, from the top left corner. A picture
 * already the size of the sheet is handed back as it is.
 */
export function padToWhite(data: Uint8ClampedArray, size: Size, sheet: Size): Uint8ClampedArray {
  if (
    data.length !== size.width * size.height * 4 ||
    size.width > sheet.width ||
    size.height > sheet.height
  ) {
    throw new ToolError(s.badPixels);
  }
  if (size.width === sheet.width && size.height === sheet.height) return data;
  const out = new Uint8ClampedArray(sheet.width * sheet.height * 4).fill(255);
  const row = size.width * 4;
  for (let y = 0; y < size.height; y++) {
    out.set(data.subarray(y * row, (y + 1) * row), y * sheet.width * 4);
  }
  return out;
}

/**
 * How many pixels differ by each amount: entry d counts the pixels whose difference (as the
 * image-diff engine measures it) is exactly d. From it the changed pixels at any tolerance are a
 * sum, so a change of sensitivity never draws a page again.
 */
export function deltaHistogram(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  width: number,
  height: number,
): number[] {
  const length = width * height * 4;
  if (!Number.isInteger(length) || length < 4 || a.length !== length || b.length !== length) {
    throw new ToolError(s.badPixels);
  }
  const bins = new Array<number>(256).fill(0);
  for (let i = 0; i < length; i += 4) {
    // Most pixels of two versions of a page are identical; those need no arithmetic.
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) {
      bins[0]! += 1;
    } else {
      bins[pixelDelta(a, i, b, i)]! += 1;
    }
  }
  return bins;
}

/** Pixels whose difference is over `tolerance`, from a histogram of differences. */
export function changedPixels(histogram: readonly number[], tolerance: number): number {
  let changed = 0;
  for (let delta = Math.max(0, Math.floor(tolerance)) + 1; delta < histogram.length; delta++) {
    changed += histogram[delta] ?? 0;
  }
  return changed;
}

/** "12.5%", "under 0.01%" for a change too small to round to a hundredth, "0%" for none. */
export function shareText(part: number, total: number): string {
  if (part <= 0 || total <= 0) return s.percentValue('0');
  const percent = (part / total) * 100;
  if (percent < 0.01) return s.underHundredth;
  return s.percentValue(formatNumber(percent, 2));
}

/** "612 × 792 pt", to a tenth of a point. */
export function sizeText(size: Size): string {
  return s.sizeText(formatNumber(size.width, 1), formatNumber(size.height, 1));
}

/* ------------------------------------------------------------------------ */
/* Pages                                                                     */
/* ------------------------------------------------------------------------ */

/** What comparing the pixels of one page pair found. */
export type PageScan = {
  /** Pixels on the shared sheet; 0 for a page only one PDF has. */
  total: number;
  histogram: number[];
  mismatch: boolean;
};

export type TextCount = { added: number; removed: number; changed: number };

export type PageVerdict = {
  /** One-based. */
  page: number;
  /** Which of the two PDFs has this page. */
  where: 'both' | 'a' | 'b';
  visual: 'pending' | 'same' | 'changed';
  text: 'pending' | 'same' | 'changed';
  changedPixels: number;
  totalPixels: number;
  mismatch: boolean;
  /** Something is known to differ. A page still being compared does not differ yet. */
  differs: boolean;
};

/** The state of every page, from what has been compared so far. */
export function pageVerdicts(
  pagesA: number,
  pagesB: number,
  scans: readonly (PageScan | undefined)[],
  texts: readonly TextCount[] | null,
  tolerance: number,
): PageVerdict[] {
  const verdicts: PageVerdict[] = [];
  for (let page = 1; page <= Math.max(pagesA, pagesB); page++) {
    const where = page > pagesB ? 'a' : page > pagesA ? 'b' : 'both';
    const scan = scans[page - 1];
    const count = texts?.[page - 1];
    const changed = scan ? changedPixels(scan.histogram, tolerance) : 0;
    const visual =
      where !== 'both'
        ? 'changed'
        : !scan
          ? 'pending'
          : changed > 0 || scan.mismatch
            ? 'changed'
            : 'same';
    const text = !count
      ? 'pending'
      : count.added + count.removed + count.changed > 0
        ? 'changed'
        : 'same';
    verdicts.push({
      page,
      where,
      visual,
      text,
      changedPixels: changed,
      totalPixels: scan?.total ?? 0,
      mismatch: scan?.mismatch ?? false,
      differs: visual === 'changed' || text === 'changed',
    });
  }
  return verdicts;
}

export type Summary = {
  pages: number;
  pagesA: number;
  pagesB: number;
  /** Pages known to differ in either way, extra pages included. */
  differing: number;
  visual: number;
  text: number;
  onlyA: number;
  onlyB: number;
  /** Pages both PDFs have whose pixels are not compared yet. */
  visualPending: number;
  textPending: boolean;
};

export function summarize(verdicts: readonly PageVerdict[]): Summary {
  const count = (test: (verdict: PageVerdict) => boolean) => verdicts.filter(test).length;
  const onlyA = count((v) => v.where === 'a');
  const onlyB = count((v) => v.where === 'b');
  return {
    pages: verdicts.length,
    pagesA: verdicts.length - onlyB,
    pagesB: verdicts.length - onlyA,
    differing: count((v) => v.differs),
    visual: count((v) => v.visual === 'changed'),
    text: count((v) => v.text === 'changed'),
    onlyA,
    onlyB,
    visualPending: count((v) => v.visual === 'pending'),
    textPending: verdicts.some((v) => v.text === 'pending'),
  };
}

/**
 * The verdict in a sentence. While pages are still being compared it says only that; a comparison
 * that was stopped says what is known of the pages it reached.
 */
export function headline(
  summary: Summary,
  state: 'working' | 'stopped' | 'done',
): { tone: 'info' | 'ok' | 'warn'; text: string } {
  if (state === 'working' || summary.textPending) return { tone: 'info', text: s.working };
  if (summary.visualPending > 0) return { tone: 'info', text: s.soFar(summary.differing) };
  return summary.differing === 0
    ? { tone: 'ok', text: s.allSame(summary.pages) }
    : { tone: 'warn', text: s.someDiffer(summary.differing, summary.pages) };
}

/** The words for one page's state, for its button in the page strip. */
export function verdictLabel(verdict: PageVerdict): string {
  const { page } = verdict;
  if (verdict.where === 'a') return s.pillOnlyA(page);
  if (verdict.where === 'b') return s.pillOnlyB(page);
  const visual = verdict.visual === 'changed';
  const text = verdict.text === 'changed';
  if (visual && text) return s.pillBoth(page);
  if (visual) return s.pillVisual(page);
  if (text) return s.pillText(page);
  if (verdict.visual === 'pending' || verdict.text === 'pending') return s.pillPending(page);
  return s.pillSame(page);
}

/** The pages the strip shows: all of them, or only those that differ. */
export function listedPages(verdicts: readonly PageVerdict[], changedOnly: boolean): number[] {
  return verdicts.filter((v) => !changedOnly || v.differs).map((v) => v.page);
}

/**
 * The page one step from `current` in a list of pages in ascending order, or null at its end. A
 * current page that is not in the list steps to its nearest neighbour in that direction.
 */
export function stepPage(pages: readonly number[], current: number, step: 1 | -1): number | null {
  if (step === 1) return pages.find((page) => page > current) ?? null;
  return pages.findLast((page) => page < current) ?? null;
}

/** The next page that differs after `current`, going round to the start; null when no other does. */
export function nextChangedPage(verdicts: readonly PageVerdict[], current: number): number | null {
  const changed = listedPages(verdicts, true).filter((page) => page !== current);
  return changed.find((page) => page > current) ?? changed[0] ?? null;
}

/* ------------------------------------------------------------------------ */
/* Text                                                                      */
/* ------------------------------------------------------------------------ */

/**
 * A page's text as the lines to compare: no blank lines (in text rebuilt from a page they mark a
 * gap between paragraphs, which is layout, not words) and no spaces at line ends.
 */
export function comparableText(text: string): string {
  return splitLines(text)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
    .join('\n');
}

export type TextOptions = { ignoreCase: boolean; ignoreWhitespace: boolean };

export type PageText = TextCount & { rows: DiffRow[] };

export type TextComparison = {
  /** Each page against the page of the same number. A page one PDF lacks is all added or removed. */
  pages: PageText[];
  /**
   * The two texts compared as one document, so text that moved to another page lines up. Row line
   * numbers count through the whole document. Null when they differ in too many places.
   */
  document: PageText | null;
  /** Lines of text on each page, for placing a document line on its page. */
  linesA: number[];
  linesB: number[];
};

export type TextLimits = { pageMs: number; documentMs: number };
export const TEXT_LIMITS: TextLimits = { pageMs: 1500, documentMs: 5000 };

/** Two texts that could not be lined up: everything removed, then everything added. */
function unpaired(original: string, changed: string): PageText {
  const left = splitLines(original);
  const right = splitLines(changed);
  return {
    rows: [
      ...left.map((text, index): DiffRow => ({ kind: 'remove', left: index + 1, text })),
      ...right.map((text, index): DiffRow => ({ kind: 'add', right: index + 1, text })),
    ],
    added: right.length,
    removed: left.length,
    changed: 0,
  };
}

async function lined(
  original: string,
  changed: string,
  options: TextOptions,
  timeoutMs: number,
): Promise<PageText | null> {
  try {
    return await diffLines(original, changed, { ...options, timeoutMs });
  } catch (error) {
    if (isToolError(error)) return null;
    throw error;
  }
}

/**
 * Compares the text of two PDFs, given as one string a page. Runs in a worker: the time a
 * comparison takes depends on how different the texts are.
 */
export async function compareTexts(
  pagesA: readonly string[],
  pagesB: readonly string[],
  options: TextOptions,
  limits: TextLimits = TEXT_LIMITS,
): Promise<TextComparison> {
  const pages: PageText[] = [];
  for (let index = 0; index < Math.max(pagesA.length, pagesB.length); index++) {
    const a = pagesA[index] ?? '';
    const b = pagesB[index] ?? '';
    pages.push((await lined(a, b, options, limits.pageMs)) ?? unpaired(a, b));
  }
  const linesA = pagesA.map((text) => splitLines(text));
  const linesB = pagesB.map((text) => splitLines(text));
  const document = await lined(
    linesA.flat().join('\n'),
    linesB.flat().join('\n'),
    options,
    limits.documentMs,
  );
  return {
    pages,
    document,
    linesA: linesA.map((lines) => lines.length),
    linesB: linesB.map((lines) => lines.length),
  };
}

/** Lines added, removed and changed across both PDFs. */
export function textTotals(comparison: TextComparison): TextCount {
  if (comparison.document) {
    const { added, removed, changed } = comparison.document;
    return { added, removed, changed };
  }
  const totals = { added: 0, removed: 0, changed: 0 };
  for (const page of comparison.pages) {
    totals.added += page.added;
    totals.removed += page.removed;
    totals.changed += page.changed;
  }
  return totals;
}

export type SkipRow = { kind: 'skip'; count: number };
/** A divider: the rows after it are on these pages. Null where that PDF has no part in them. */
export type PageRow = { kind: 'page'; a: number | null; b: number | null };
export type ViewRow = DiffRow | SkipRow | PageRow;

/** Unchanged lines kept next to each change when the rest are folded away. */
export const CONTEXT_LINES = 2;
/** Rows drawn at most. A comparison with more says so. */
export const MAX_ROWS = 2000;

/** Hides runs of unchanged rows, keeping `context` of them next to every change. */
export function foldRows(rows: readonly DiffRow[], context = CONTEXT_LINES): (DiffRow | SkipRow)[] {
  const keep = new Uint8Array(rows.length);
  rows.forEach((row, index) => {
    if (row.kind === 'same') return;
    const to = Math.min(rows.length - 1, index + context);
    for (let k = Math.max(0, index - context); k <= to; k++) keep[k] = 1;
  });
  const out: (DiffRow | SkipRow)[] = [];
  let hidden = 0;
  rows.forEach((row, index) => {
    if (keep[index]) {
      if (hidden > 0) out.push({ kind: 'skip', count: hidden });
      hidden = 0;
      out.push(row);
    } else {
      hidden += 1;
    }
  });
  if (hidden > 0 && out.length > 0) out.push({ kind: 'skip', count: hidden });
  return out;
}

/** The rows of one page's text. With `changesOnly`, a page without changes has none. */
export function pageRows(
  comparison: TextComparison,
  page: number,
  changesOnly: boolean,
): ViewRow[] {
  const rows = comparison.pages[page - 1]?.rows ?? [];
  return changesOnly ? foldRows(rows) : [...rows];
}

/** Where line `line` (one-based, counted through the document) sits: its page and line there. */
function placeLine(counts: readonly number[], line: number): { page: number; line: number } {
  let before = 0;
  for (let index = 0; index < counts.length; index++) {
    const count = counts[index] ?? 0;
    if (line <= before + count) return { page: index + 1, line: line - before };
    before += count;
  }
  return { page: Math.max(1, counts.length), line: Math.max(1, line - before) };
}

/**
 * The rows of the whole comparison with a divider wherever the page changes on either side, and
 * line numbers counted from the top of each page. Uses the document comparison where there is
 * one, otherwise the pages one after another.
 */
export function documentRows(comparison: TextComparison, changesOnly: boolean): ViewRow[] {
  const out: ViewRow[] = [];
  const { document } = comparison;
  if (!document) {
    comparison.pages.forEach((page, index) => {
      const rows = changesOnly ? foldRows(page.rows) : page.rows;
      if (rows.length === 0) return;
      const number = index + 1;
      out.push({
        kind: 'page',
        a: number <= comparison.linesA.length ? number : null,
        b: number <= comparison.linesB.length ? number : null,
      });
      out.push(...rows);
    });
    return out;
  }
  let pageA: number | null = null;
  let pageB: number | null = null;
  // The rows between two dividers, so that folding never carries one page's lines under another's
  // heading, and a stretch without changes is left out whole.
  const groups: { divider: PageRow; rows: DiffRow[] }[] = [];
  for (const row of document.rows) {
    const left = 'left' in row ? placeLine(comparison.linesA, row.left) : null;
    const right = 'right' in row ? placeLine(comparison.linesB, row.right) : null;
    if ((left && left.page !== pageA) || (right && right.page !== pageB) || groups.length === 0) {
      pageA = left?.page ?? pageA;
      pageB = right?.page ?? pageB;
      groups.push({
        divider: { kind: 'page', a: left ? pageA : null, b: right ? pageB : null },
        rows: [],
      });
    }
    const group = groups[groups.length - 1]!;
    // Rebuilt with each side's number counted from the top of its own page.
    if (row.kind === 'same' || row.kind === 'change') {
      group.rows.push({ ...row, left: left?.line ?? row.left, right: right?.line ?? row.right });
    } else if (row.kind === 'remove') {
      group.rows.push({ ...row, left: left?.line ?? row.left });
    } else {
      group.rows.push({ ...row, right: right?.line ?? row.right });
    }
  }
  for (const group of groups) {
    const rows = changesOnly ? foldRows(group.rows) : group.rows;
    if (rows.length > 0) out.push(group.divider, ...rows);
  }
  return out;
}

/** True when no row adds, removes or changes a line. */
export function rowsIdentical(rows: readonly ViewRow[]): boolean {
  return rows.every((row) => row.kind === 'same' || row.kind === 'skip' || row.kind === 'page');
}

/** The first `max` rows, and how many there were. */
export function capRows(
  rows: readonly ViewRow[],
  max = MAX_ROWS,
): { rows: ViewRow[]; total: number } {
  return { rows: rows.length > max ? rows.slice(0, max) : [...rows], total: rows.length };
}

/** The words of a page divider. */
export function dividerText(row: PageRow): string {
  if (row.a !== null && row.b !== null) {
    return row.a === row.b ? s.dividerSame(row.a) : s.dividerBoth(row.a, row.b);
  }
  if (row.a !== null) return s.dividerOnlyA(row.a);
  return s.dividerOnlyB(row.b ?? 1);
}

/* ------------------------------------------------------------------------ */
/* The report                                                                */
/* ------------------------------------------------------------------------ */

export type ReportInput = {
  format: 'md' | 'txt';
  nameA: string;
  nameB: string;
  verdicts: readonly PageVerdict[];
  totals: TextCount | null;
  sensitivity: Sensitivity;
  options: TextOptions;
  /** The page whose text the rows are, or 'all'. */
  scope: number | 'all';
  /** The rows on show, capped as the page caps them. */
  rows: readonly ViewRow[];
  /** Rows before the cap. */
  totalRows: number;
};

const SENSITIVITY_WORD: Record<Sensitivity, string> = {
  exact: s.exact,
  normal: s.normal,
  relaxed: s.relaxed,
};

/** A file name on one line: no line breaks or other control characters. */
function oneLine(name: string): string {
  return name.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
}

const joined = (segments: readonly Segment[]) => segments.map((part) => part.text).join('');

/** The rows as the lines of a diff: two characters of marker, then the text. */
function diffLinesOf(rows: readonly ViewRow[]): { divider: PageRow | null; lines: string[] }[] {
  const groups: { divider: PageRow | null; lines: string[] }[] = [];
  let current: { divider: PageRow | null; lines: string[] } | null = null;
  const lines = () => {
    if (!current) {
      current = { divider: null, lines: [] };
      groups.push(current);
    }
    return current.lines;
  };
  for (const row of rows) {
    switch (row.kind) {
      case 'page':
        current = { divider: row, lines: [] };
        groups.push(current);
        break;
      case 'skip':
        lines().push(code`@@ ${s.reportHidden(row.count)} @@`);
        break;
      case 'same':
        lines().push(code`  ${row.rightText}`);
        break;
      case 'remove':
        lines().push(code`- ${row.text}`);
        break;
      case 'add':
        lines().push(code`+ ${row.text}`);
        break;
      case 'change':
        lines().push(code`- ${joined(row.before)}`, code`+ ${joined(row.after)}`);
        break;
    }
  }
  return groups;
}

/** A fence longer than any run of backticks in the text, so the text cannot close it. */
function fenceFor(lines: readonly string[]): string {
  let longest = 0;
  for (const line of lines) {
    for (const run of line.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  }
  return '`'.repeat(Math.max(3, longest + 1));
}

function visualWord(verdict: PageVerdict): string {
  if (verdict.where === 'a') return s.reportOnlyA;
  if (verdict.where === 'b') return s.reportOnlyB;
  if (verdict.visual === 'pending') return s.reportPending;
  if (verdict.visual === 'same') return s.reportSame;
  return verdict.changedPixels > 0
    ? s.share(shareText(verdict.changedPixels, verdict.totalPixels))
    : s.reportSizesDiffer;
}

/**
 * The comparison as a document to keep or send: what was compared, how many pages differ, a line
 * a page, and the text differences on show. Markdown, or the same in plain text.
 */
export function buildReport(input: ReportInput, texts: readonly TextCount[] | null): string {
  const md = input.format === 'md';
  const summary = summarize(input.verdicts);
  const heading = (level: number, text: string) =>
    md ? code`${'#'.repeat(level)} ${text}` : code`${text}\n${'='.repeat(text.length)}`;
  const item = (text: string) => code`- ${text}`;
  const out: string[] = [heading(1, s.reportTitle), ''];

  out.push(item(s.reportOriginal(oneLine(input.nameA), summary.pagesA)));
  out.push(item(s.reportRevised(oneLine(input.nameB), summary.pagesB)));
  out.push(item(s.reportDiffering(summary.differing, summary.pages)));
  const sensitivity = SENSITIVITY_WORD[input.sensitivity];
  out.push(
    item(
      summary.visualPending > 0
        ? s.reportVisualPartial(
            summary.visual,
            summary.pages - summary.visualPending,
            summary.pages,
            sensitivity,
          )
        : s.reportVisual(summary.visual, sensitivity),
    ),
  );
  if (!summary.textPending) out.push(item(s.reportText(summary.text)));
  if (input.totals) {
    out.push(item(s.reportLines(input.totals.added, input.totals.removed, input.totals.changed)));
  }
  const ignoring = [
    input.options.ignoreCase ? s.reportIgnoreCase : null,
    input.options.ignoreWhitespace ? s.reportIgnoreWhitespace : null,
  ].filter((word) => word !== null);
  if (ignoring.length > 0) out.push(item(s.reportIgnoring(ignoring.join(', '))));

  out.push('', heading(2, s.reportPagesHeading), '');
  const textWord = (verdict: PageVerdict) => {
    const count = texts?.[verdict.page - 1];
    if (!count) return s.reportPending;
    return verdict.text === 'same'
      ? s.reportSame
      : s.reportTextCounts(count.added, count.removed, count.changed);
  };
  if (md) {
    out.push(code`| ${s.reportColumnPage} | ${s.reportColumnVisual} | ${s.reportColumnText} |`);
    out.push(code`| ---: | --- | --- |`);
    for (const verdict of input.verdicts) {
      out.push(code`| ${verdict.page} | ${visualWord(verdict)} | ${textWord(verdict)} |`);
    }
  } else {
    for (const verdict of input.verdicts) {
      out.push(s.reportPageLine(verdict.page, visualWord(verdict), textWord(verdict)));
    }
  }

  out.push(
    '',
    heading(
      2,
      input.scope === 'all' ? s.reportTextHeadingAll : s.reportTextHeadingPage(input.scope),
    ),
    '',
  );
  // A list cut short may show no change in the part that is left; that is not "no differences".
  if (rowsIdentical(input.rows) && input.totalRows <= input.rows.length) {
    out.push(s.reportNoTextChanges);
  } else {
    for (const group of diffLinesOf(input.rows)) {
      if (group.divider) {
        const title = dividerText(group.divider);
        out.push(md ? code`### ${title}` : code`--- ${title} ---`, '');
      }
      if (group.lines.length === 0) continue;
      if (md) {
        const fence = fenceFor(group.lines);
        out.push(code`${fence}diff`, ...group.lines, fence, '');
      } else {
        out.push(...group.lines, '');
      }
    }
    if (input.totalRows > input.rows.length) {
      out.push(s.reportTruncated(input.rows.length, input.totalRows));
    }
  }
  return code`${out.join('\n').trimEnd()}\n`;
}

/* ------------------------------------------------------------------------ */
/* File names                                                                */
/* ------------------------------------------------------------------------ */

/** A file's name without its extension, short enough to put two in one name. */
function stem(name: string, fallback: string): string {
  const base = oneLine(name)
    .replace(/\.[^.]*$/, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim();
  // By code point, so the cut never falls inside an emoji.
  return [...base].slice(0, 40).join('').trim() || fallback;
}

/** "contract-v1-vs-contract-v2-page-3-diff.png". */
export function diffImageName(nameA: string, nameB: string, page: number): string {
  return code`${stem(nameA, 'original')}-vs-${stem(nameB, 'revised')}-page-${page}-diff.png`;
}

/** "contract-v1-vs-contract-v2-comparison.md". */
export function reportName(nameA: string, nameB: string, format: 'md' | 'txt'): string {
  return code`${stem(nameA, 'original')}-vs-${stem(nameB, 'revised')}-comparison.${format}`;
}
