/**
 * CSV profile engine: reads delimited text into a table of cells and describes
 * each column (its type, how full it is, its spread and its unusual values).
 *
 * Shared by the tools that report on a table's columns. Papa Parse is loaded
 * the first time `parseTable` runs, so importing this module costs nothing.
 * Everything returned is facts; wording belongs to the tool that shows them.
 */
import type { Delimiter, DelimiterName } from '@/engines/csv';
import { uniqueHeaders } from '@/engines/csv';
import { ToolError } from '@/lib/errors';
import { charCount } from '@/lib/text';
import { s } from './strings';

export type { Delimiter, DelimiterName };

const DELIMITERS: Record<DelimiterName, string> = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
};

const DELIMITER_NAMES: Record<string, DelimiterName> = {
  ',': 'comma',
  ';': 'semicolon',
  '\t': 'tab',
  '|': 'pipe',
};

export type Table = {
  /** Column names made unique, or null when the first row is data. */
  headers: string[] | null;
  /** Data rows, header excluded, cells exactly as written. */
  rows: string[][];
  columns: number;
  delimiter: DelimiterName | 'custom';
  /** Data rows whose cell count differs from the column count. */
  ragged: number;
};

export async function parseTable(
  text: string,
  options: { delimiter: Delimiter; header: boolean },
): Promise<Table> {
  const { default: Papa } = await import('papaparse');
  const body = text.replace(/^﻿/, '');
  if (!body.trim()) throw new ToolError(s.noCsv);

  const parsed = Papa.parse<string[]>(body, {
    delimiter: options.delimiter === 'auto' ? '' : DELIMITERS[options.delimiter],
    delimitersToGuess: [',', ';', '\t', '|'],
    skipEmptyLines: true,
    header: false,
  });

  const fatal = parsed.errors.find((error) => error.type === 'Quotes');
  if (fatal) {
    throw new ToolError(s.quotingProblem, {
      detail: s.quotingDetail(fatal.message, typeof fatal.row === 'number' ? fatal.row + 1 : null),
    });
  }
  const all = parsed.data;
  if (all.length === 0) throw new ToolError(s.noCsv);
  const delimiter = DELIMITER_NAMES[parsed.meta.delimiter] ?? 'custom';

  if (options.header) {
    const [first = [], ...rows] = all;
    const headers = uniqueHeaders(first);
    const ragged = rows.reduce((n, row) => (row.length === headers.length ? n : n + 1), 0);
    return { headers, rows, columns: headers.length, delimiter, ragged };
  }
  // Without a header the widest row sets the column count, so no cell is ever left out.
  let columns = 0;
  for (const row of all) columns = Math.max(columns, row.length);
  const ragged = all.reduce((n, row) => (row.length === columns ? n : n + 1), 0);
  return { headers: null, rows: all, columns, delimiter, ragged };
}

export type ColumnType = 'number' | 'boolean' | 'date' | 'text' | 'empty';

export type ProfileOptions = {
  /** Equal-width bins in a number column's histogram, 1 to 100. */
  bins: number;
  /** Also count NA, N/A, null, NaN and None (any case) as missing, besides blank cells. */
  missingTokens: boolean;
  /** How many of the most frequent values to keep per column. */
  topValues: number;
  /** How many outliers to list per column (all of them are counted). */
  maxOutliers: number;
};

export type HistogramBin = { from: number; to: number; count: number };

export type NumericProfile = {
  min: number;
  max: number;
  mean: number;
  median: number;
  /** Sample standard deviation; null with fewer than two values. */
  stdDev: number | null;
  q1: number;
  q3: number;
  /** Tukey's fences: Q1 - 1.5 IQR and Q3 + 1.5 IQR. */
  lowerFence: number;
  upperFence: number;
  outlierCount: number;
  /** The first outliers in file order; `row` is the 1-based data row. */
  outliers: { row: number; value: number; text: string }[];
  histogram: HistogramBin[];
};

export type ColumnProfile = {
  index: number;
  /** The header name, or null when the table has none. */
  name: string | null;
  type: ColumnType;
  /** Cells that hold a value. */
  count: number;
  missing: number;
  unique: number;
  /** As written, for number and date columns. */
  minText: string | null;
  maxText: string | null;
  numeric: NumericProfile | null;
  /** Shortest and longest value in characters, for text columns. */
  length: { min: number; max: number } | null;
  top: { value: string; count: number }[];
};

// Plain decimal and scientific notation, with an optional sign. "1,234" is not a number here.
const NUMBER = /^[-+]?(\d+(?:\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
const BOOLEAN = /^(true|false)$/i;
const MISSING_TOKENS = new Set(['na', 'n/a', 'null', 'nan', 'none']);
const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return (year & 3) === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** Days since 1970-01-01 (proleptic Gregorian, matching Date.UTC across years 0..9999). */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function parseDigits(text: string, start: number, count: number): number {
  let value = 0;
  for (let i = 0; i < count; i += 1) {
    const d = text.charCodeAt(start + i) - 48;
    if (d < 0 || d > 9) return -1;
    value = value * 10 + d;
  }
  return value;
}

/** A finite number, or null when the text is not one. */
export function readNumber(text: string): number | null {
  if (!NUMBER.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Milliseconds since 1970 for an ISO 8601 date or date-time, or null. No offset means UTC. */
export function readDate(text: string): number | null {
  const len = text.length;
  if (len < 10 || len > 35) return null;
  if (text.charCodeAt(4) !== 45 || text.charCodeAt(7) !== 45) return null;

  const year = parseDigits(text, 0, 4);
  const month = parseDigits(text, 5, 2);
  const day = parseDigits(text, 8, 2);
  if (year < 0 || month < 1 || month > 12 || day < 1) return null;

  const maxDay = month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month] as number);
  if (day > maxDay) return null;

  if (len === 10) return daysFromCivil(year, month, day) * 86_400_000;

  let pos = 10;
  const sep = text.charCodeAt(pos);
  if (sep !== 84 && sep !== 32) return null; // 'T' or ' '
  pos += 1;

  if (pos + 5 > len || text.charCodeAt(pos + 2) !== 58) return null;
  const hour = parseDigits(text, pos, 2);
  const minute = parseDigits(text, pos + 3, 2);
  if (hour < 0 || minute < 0 || hour > 23 || minute > 59) return null;
  pos += 5;

  let second = 0;
  let millis = 0;
  if (pos < len && text.charCodeAt(pos) === 58) {
    if (pos + 3 > len) return null;
    second = parseDigits(text, pos + 1, 2);
    if (second < 0 || second > 59) return null;
    pos += 3;

    if (pos < len && text.charCodeAt(pos) === 46) {
      pos += 1;
      const fracStart = pos;
      let d0 = 0;
      let d1 = 0;
      let d2 = 0;
      while (pos < len) {
        const digit = text.charCodeAt(pos) - 48;
        if (digit < 0 || digit > 9) break;
        const fracIdx = pos - fracStart;
        if (fracIdx === 0) d0 = digit;
        else if (fracIdx === 1) d1 = digit;
        else if (fracIdx === 2) d2 = digit;
        pos += 1;
      }
      const fracLen = pos - fracStart;
      if (fracLen < 1 || fracLen > 9) return null;
      millis = d0 * 100 + d1 * 10 + d2;
    }
  }

  let offset = 0;
  if (pos < len) {
    const z = text.charCodeAt(pos);
    if (z === 90) {
      pos += 1;
    } else if (z === 43 || z === 45) {
      const sign = z === 45 ? -1 : 1;
      pos += 1;
      if (pos + 4 > len) return null;
      const zoneHours = parseDigits(text, pos, 2);
      pos += 2;
      if (pos < len && text.charCodeAt(pos) === 58) pos += 1;
      if (pos + 2 > len) return null;
      const zoneMinutes = parseDigits(text, pos, 2);
      pos += 2;
      if (zoneHours < 0 || zoneMinutes < 0 || zoneHours > 23 || zoneMinutes > 59) return null;
      offset = sign * (zoneHours * 60 + zoneMinutes);
    } else {
      return null;
    }
  }

  if (pos !== len) return null;
  return (
    daysFromCivil(year, month, day) * 86_400_000 +
    ((hour * 60 + minute - offset) * 60 + second) * 1000 +
    millis
  );
}

/** The value at quantile p of sorted values, by linear interpolation (as spreadsheets do). */
export function quantile(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (n === 0) return Number.NaN;
  const position = (n - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.min(n - 1, lower + 1);
  const low = sorted[lower] as number;
  const high = sorted[upper] as number;
  const t = position - lower;
  if (t === 0) return low;
  // Near the limits of a double, high - low overflows to Infinity; weighting each end does not.
  const span = high - low;
  return Number.isFinite(span) ? low + span * t : low * (1 - t) + high * t;
}

/** Equal-width bins from min to max; the last bin includes max. */
export function histogram(values: ArrayLike<number>, min: number, max: number, bins: number) {
  const count = Math.max(1, Math.min(100, Math.floor(bins)));
  if (values.length === 0) return [];
  if (min === max) return [{ from: min, to: max, count: values.length }];
  // A span wider than the largest double overflows, so then the bins are found from halves.
  const wide = !Number.isFinite(max - min);
  const width = wide ? max / count - min / count : (max - min) / count;
  const result: HistogramBin[] = Array.from({ length: count }, (_, i) => ({
    from: min + width * i,
    to: i === count - 1 ? max : min + width * (i + 1),
    count: 0,
  }));
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i] as number;
    const offset = wide ? (value / 2 - min / 2) / (width / 2) : (value - min) / width;
    const bin = Math.max(0, Math.min(count - 1, Math.floor(offset)));
    (result[bin] as HistogramBin).count += 1;
  }
  return result;
}

function isMissing(cell: string, tokens: boolean): boolean {
  return cell === '' || (tokens && MISSING_TOKENS.has(cell.toLowerCase()));
}

function length(text: string): number {
  // Grapheme counting is slow, so it is used only where a code unit is not a character.
  return /^[\x20-\x7e]*$/.test(text) ? text.length : charCount(text);
}

type HeapItem = { value: string; count: number; order: number };

/** True when `a` ranks worse than `b` (lower count, or tied count appearing later). */
function isWorse(a: HeapItem, b: HeapItem): boolean {
  return a.count < b.count || (a.count === b.count && a.order > b.order);
}

/**
 * Bounded min-heap selection of the top `limit` entries from `tally`.
 * O(U log K) with at most K allocations, preserving Map insertion order on ties.
 */
function topFrequent(
  tally: Map<string, number>,
  limit: number,
): { value: string; count: number }[] {
  const k = Math.max(0, Math.floor(limit));
  if (k === 0 || tally.size === 0) return [];

  const heap: HeapItem[] = [];
  let order = 0;

  for (const [value, count] of tally) {
    if (heap.length < k) {
      heap.push({ value, count, order });
      let idx = heap.length - 1;
      while (idx > 0) {
        const parent = (idx - 1) >> 1;
        if (!isWorse(heap[idx]!, heap[parent]!)) break;
        const tmp = heap[parent]!;
        heap[parent] = heap[idx]!;
        heap[idx] = tmp;
        idx = parent;
      }
    } else {
      // Subsequent entries have a larger `order`, so they only beat the heap root on strictly higher count.
      const root = heap[0]!;
      if (count > root.count) {
        root.value = value;
        root.count = count;
        root.order = order;
        let idx = 0;
        for (;;) {
          const left = (idx << 1) + 1;
          if (left >= k) break;
          const right = left + 1;
          let worst = left;
          if (right < k && isWorse(heap[right]!, heap[left]!)) worst = right;
          if (!isWorse(heap[worst]!, heap[idx]!)) break;
          const tmp = heap[idx]!;
          heap[idx] = heap[worst]!;
          heap[worst] = tmp;
          idx = worst;
        }
      }
    }
    order += 1;
  }

  heap.sort((a, b) => b.count - a.count || a.order - b.order);
  return heap.map(({ value, count }) => ({ value, count }));
}

function profileColumn(table: Table, index: number, options: ProfileOptions): ColumnProfile {
  const counts = new Map<string, number>();
  let missing = 0;
  let allNumbers = true;
  let allBooleans = true;
  let allDates = true;
  const numbers: number[] = [];
  const numberRows: number[] = [];
  const numberTexts: string[] = [];
  let minDate = Infinity;
  let maxDate = -Infinity;
  let minDateText: string | null = null;
  let maxDateText: string | null = null;

  for (let r = 0; r < table.rows.length; r += 1) {
    const raw = (table.rows[r] as string[])[index];
    const cell = raw === undefined ? '' : raw.trim();
    if (isMissing(cell, options.missingTokens)) {
      missing += 1;
      continue;
    }
    counts.set(cell, (counts.get(cell) ?? 0) + 1);
    if (allNumbers) {
      const value = readNumber(cell);
      if (value === null) allNumbers = false;
      else {
        numbers.push(value);
        numberRows.push(r + 1);
        numberTexts.push(cell);
      }
    }
    if (allBooleans && !BOOLEAN.test(cell)) allBooleans = false;
    if (allDates) {
      const time = readDate(cell);
      if (time === null) allDates = false;
      else {
        if (time < minDate) [minDate, minDateText] = [time, cell];
        if (time > maxDate) [maxDate, maxDateText] = [time, cell];
      }
    }
  }

  const count = table.rows.length - missing;
  const type: ColumnType =
    count === 0
      ? 'empty'
      : allNumbers
        ? 'number'
        : allBooleans
          ? 'boolean'
          : allDates
            ? 'date'
            : 'text';

  // Booleans are told apart regardless of case: TRUE and true are the same value.
  let tally = counts;
  if (type === 'boolean') {
    tally = new Map();
    for (const [value, n] of counts) {
      const key = value.toLowerCase();
      tally.set(key, (tally.get(key) ?? 0) + n);
    }
  }
  const top = topFrequent(tally, options.topValues);

  const profile: ColumnProfile = {
    index,
    name: table.headers ? (table.headers[index] ?? null) : null,
    type,
    count,
    missing,
    unique: tally.size,
    minText: null,
    maxText: null,
    numeric: null,
    length: null,
    top,
  };

  if (type === 'number') {
    const sorted = Float64Array.from(numbers).sort();
    const min = sorted[0] as number;
    const max = sorted[sorted.length - 1] as number;
    // Unique by value, so 1, 1.0 and 1e0 are one value.
    let unique = 0;
    for (let i = 0; i < sorted.length; i += 1) if (i === 0 || sorted[i] !== sorted[i - 1]) unique++;
    // Welford's method keeps the mean and variance accurate for large or similar values.
    // Values beyond 1e150 are scaled down first, or their squared deviations overflow.
    const largest = Math.max(Math.abs(min), Math.abs(max));
    const scale = largest > 1e150 ? largest : 1;
    let mean = 0;
    let m2 = 0;
    for (let i = 0; i < numbers.length; i += 1) {
      const value = (numbers[i] as number) / scale;
      const delta = value - mean;
      mean += delta / (i + 1);
      m2 += delta * (value - mean);
    }
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const outliers: NumericProfile['outliers'] = [];
    let outlierCount = 0;
    for (let i = 0; i < numbers.length; i += 1) {
      const value = numbers[i] as number;
      if (value < lowerFence || value > upperFence) {
        outlierCount += 1;
        if (outliers.length < options.maxOutliers) {
          outliers.push({ row: numberRows[i] as number, value, text: numberTexts[i] as string });
        }
      }
    }
    profile.unique = unique;
    profile.minText = numberTexts[numbers.indexOf(min)] ?? null;
    profile.maxText = numberTexts[numbers.indexOf(max)] ?? null;
    profile.numeric = {
      min,
      max,
      mean: mean * scale,
      median: quantile(sorted, 0.5),
      stdDev: numbers.length > 1 ? Math.sqrt(m2 / (numbers.length - 1)) * scale : null,
      q1,
      q3,
      lowerFence,
      upperFence,
      outlierCount,
      outliers,
      histogram: histogram(sorted, min, max, options.bins),
    };
  } else if (type === 'date') {
    profile.minText = minDateText;
    profile.maxText = maxDateText;
  } else if (type === 'text') {
    let shortest = Infinity;
    let longest = 0;
    for (const value of counts.keys()) {
      const n = length(value);
      if (n < shortest) shortest = n;
      if (n > longest) longest = n;
    }
    profile.length = { min: shortest, max: longest };
  }
  return profile;
}

/** One profile per column, in column order. Cells are trimmed before they are judged. */
export function profileColumns(table: Table, options: ProfileOptions): ColumnProfile[] {
  return Array.from({ length: table.columns }, (_, index) => profileColumn(table, index, options));
}
