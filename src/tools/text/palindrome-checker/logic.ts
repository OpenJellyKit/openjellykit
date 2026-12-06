import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** One compared character: its comparison key and where it sits in the original text. */
export type Unit = { key: string; start: number; end: number };

type CompareOptions = Pick<Options, 'compare' | 'foldAccents'>;

const CR = 13;
const LF = 10;
const ELLIPSIS = '…';
/** How much of a long text a row shows; the comparison itself always covers all of it. */
const SHOW_UNITS = 400;
const SHOW_LINE = 80;
const MAX_LINE_ROWS = 500;

let segmenter: Intl.Segmenter | null | undefined;

function graphemeSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter;
}

const isAscii = (code: number) => code < 0x80;

/**
 * Calls `visit` for each grapheme cluster with its offset. ASCII runs skip the
 * segmenter, which is slow on long text in some browsers: two ASCII code units
 * that are not CR LF always have a cluster boundary between them (TR29).
 */
function forEachGrapheme(
  text: string,
  visit: (grapheme: string, index: number) => void,
  useSegmenter: boolean,
): void {
  const seg = useSegmenter ? graphemeSegmenter() : null;
  let start = 0;
  let mixed = false;
  const flush = (end: number) => {
    if (end <= start) return;
    const piece = text.slice(start, end);
    if (!mixed) visit(piece, start);
    else if (seg) for (const part of seg.segment(piece)) visit(part.segment, start + part.index);
    else {
      let offset = start;
      for (const point of piece) {
        visit(point, offset);
        offset += point.length;
      }
    }
    start = end;
    mixed = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (i > start) {
      const previous = text.charCodeAt(i - 1);
      if (isAscii(previous) && isAscii(code) && !(previous === CR && code === LF)) flush(i);
    }
    if (!isAscii(code)) mixed = true;
  }
  flush(text.length);
}

const KEEP_FOLDED = /[^\p{L}\p{N}]/gu;
const KEEP_MARKED = /[^\p{L}\p{N}\p{M}]/gu;
const ASCII_ALNUM = /^[A-Za-z0-9]$/;
const FINAL_SIGMA = /\u03c2/gu;

/** The comparison key of one grapheme, or '' when it is not compared. */
function keyOf(grapheme: string, options: CompareOptions): string {
  if (options.compare === 'exact') return grapheme;
  if (grapheme.length === 1 && grapheme.charCodeAt(0) < 0x80) {
    return ASCII_ALNUM.test(grapheme) ? grapheme.toLowerCase() : '';
  }
  // Case folding: the word-final sigma ς is the same letter as σ.
  const lower = grapheme.toLowerCase().replace(FINAL_SIGMA, '\u03c3');
  if (options.foldAccents) return lower.normalize('NFD').replace(KEEP_FOLDED, '');
  // A lone combining mark is not a letter on its own.
  const kept = lower.normalize('NFC').replace(KEEP_MARKED, '');
  return /[\p{L}\p{N}]/u.test(kept) ? kept : '';
}

/** The characters that take part in the comparison, in order. */
export function compareUnits(text: string, options: CompareOptions, useSegmenter = true): Unit[] {
  const units: Unit[] = [];
  forEachGrapheme(
    text,
    (grapheme, index) => {
      const key = keyOf(grapheme, options);
      if (key) units.push({ key, start: index, end: index + grapheme.length });
    },
    useSegmenter,
  );
  return units;
}

/** Index of the first unit that differs from its mirror, or -1 for a palindrome. */
export function firstMismatch(units: readonly Unit[]): number {
  for (let i = 0, j = units.length - 1; i < j; i += 1, j -= 1) {
    if (units[i]?.key !== units[j]?.key) return i;
  }
  return -1;
}

/**
 * The longest run of units that is itself a palindrome (Manacher's algorithm,
 * linear time). Returns its first and last unit index, inclusive.
 */
export function longestPalindrome(units: readonly Unit[]): { from: number; to: number } {
  const n = units.length;
  if (n === 0) return { from: 0, to: -1 };
  const ids = new Int32Array(n);
  const seen = new Map<string, number>();
  units.forEach((unit, i) => {
    let id = seen.get(unit.key);
    if (id === undefined) {
      id = seen.size;
      seen.set(unit.key, id);
    }
    ids[i] = id;
  });
  let bestFrom = 0;
  let bestLength = 1;
  // Odd lengths, centred on a unit.
  const odd = new Int32Array(n);
  for (let i = 0, left = 0, right = -1; i < n; i += 1) {
    let k = i > right ? 1 : Math.min(odd[left + right - i] ?? 1, right - i + 1);
    while (i - k >= 0 && i + k < n && ids[i - k] === ids[i + k]) k += 1;
    odd[i] = k;
    if (i + k - 1 > right) {
      left = i - k + 1;
      right = i + k - 1;
    }
    if (2 * k - 1 > bestLength) {
      bestLength = 2 * k - 1;
      bestFrom = i - k + 1;
    }
  }
  // Even lengths, centred between unit i - 1 and unit i.
  const even = new Int32Array(n);
  for (let i = 0, left = 0, right = -1; i < n; i += 1) {
    let k = i > right ? 0 : Math.min(even[left + right - i + 1] ?? 0, right - i + 1);
    while (i - k - 1 >= 0 && i + k < n && ids[i - k - 1] === ids[i + k]) k += 1;
    even[i] = k;
    if (i + k - 1 > right) {
      left = i - k;
      right = i + k - 1;
    }
    if (2 * k > bestLength) {
      bestLength = 2 * k;
      bestFrom = i - k;
    }
  }
  return { from: bestFrom, to: bestFrom + bestLength - 1 };
}

function clip(text: string, max: number): string {
  const points = Array.from(text);
  return points.length > max ? points.slice(0, max).join('') + ELLIPSIS : text;
}

function joinKeys(units: readonly Unit[], reverse: boolean): string {
  const count = Math.min(units.length, SHOW_UNITS);
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const unit = reverse ? units[units.length - 1 - i] : units[i];
    if (unit) out.push(unit.key);
  }
  return out.join('') + (units.length > SHOW_UNITS ? ELLIPSIS : '');
}

function checkWhole(text: string, options: Options): Readout {
  const units = compareUnits(text, options);
  if (units.length === 0)
    return { summary: { tone: 'warn', text: s.nothingToCompare }, sections: [] };
  const mismatch = firstMismatch(units);
  const rows: ReadoutRow[] = [
    { label: s.compared, value: joinKeys(units, false), mono: true },
    { label: s.backwards, value: joinKeys(units, true), mono: true },
    { label: s.length, value: formatNumber(units.length, 0), mono: true },
  ];
  if (mismatch >= 0) {
    const front = units[mismatch];
    const back = units[units.length - 1 - mismatch];
    if (front && back) {
      rows.push({
        label: s.firstDifference,
        value: s.difference(mismatch + 1, front.key, back.key),
      });
    }
    const { from, to } = longestPalindrome(units);
    const first = units[from];
    const last = units[to];
    rows.push(
      to > from && first && last
        ? {
            label: s.longest,
            value: clip(text.slice(first.start, last.end), SHOW_UNITS),
            hint: s.longestHint(to - from + 1),
            copy: true,
          }
        : { label: s.longest, value: s.longestNone },
    );
  }
  return {
    summary: mismatch < 0 ? { tone: 'ok', text: s.yes } : { tone: 'neutral', text: s.no },
    sections: [{ kind: 'rows', title: s.details, rows }],
  };
}

function checkLines(text: string, options: Options): Readout {
  const lines = text.split(/\r\n|\n|\r/);
  const rows: string[][] = [];
  let checked = 0;
  let palindromes = 0;
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    const units = compareUnits(line, options);
    let verdict = s.lineSkipped;
    if (units.length > 0) {
      checked += 1;
      const yes = firstMismatch(units) < 0;
      if (yes) palindromes += 1;
      verdict = yes ? s.lineYes : s.lineNo;
    }
    if (rows.length < MAX_LINE_ROWS) {
      rows.push([formatNumber(index + 1, 0), clip(line, SHOW_LINE), verdict]);
    }
  });
  const shownOf = lines.filter((line) => line.trim() !== '').length;
  return {
    summary:
      checked === 0
        ? { tone: 'warn', text: s.linesNone }
        : { tone: palindromes > 0 ? 'ok' : 'neutral', text: s.linesSummary(palindromes, checked) },
    sections: [
      {
        kind: 'table',
        title: s.lineTable,
        columns: [s.lineColumn, s.textColumn, s.verdictColumn],
        rows,
        numeric: [0],
      },
      ...(shownOf > rows.length
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.linesShown(rows.length, shownOf),
            },
          ]
        : []),
    ],
  };
}

/** The tool's readout for a text and the chosen options. */
export function checkPalindrome(text: string, options: Options): Readout {
  return options.perLine ? checkLines(text, options) : checkWhole(text, options);
}
