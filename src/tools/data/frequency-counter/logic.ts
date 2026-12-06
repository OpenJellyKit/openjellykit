import { findColumn, readGrid, writeGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { FrequencyOptions } from './options';
import { s } from './strings';

export type { FrequencyOptions };

/** Rows in the on-page table, and in the CSV block under it. */
export const SHOWN_ROWS = 500;
export const CSV_ROWS = 5000;

export type Entry = { value: string; count: number };

export type Frequencies = { entries: Entry[]; total: number };

// Letters, digits and combining marks, joined by an apostrophe, underscore or hyphen: "don't",
// "e-mail" and "naïve" are one word each, in any script.
const WORD = /[\p{L}\p{N}\p{M}]+(?:['’_-][\p{L}\p{N}\p{M}]+)*/gu;

/** The values to count, in the order they appear. */
export async function extractValues(text: string, options: FrequencyOptions): Promise<string[]> {
  let values: string[];
  if (options.split === 'words') return text.match(WORD) ?? [];
  if (options.split === 'column') {
    const grid = await readGrid(text, { delimiter: 'auto', header: options.header });
    const column = findColumn(options.column, grid.headers);
    values = grid.rows.map((row) => row[column] ?? '');
  } else if (options.split === 'comma') {
    // As with lines, a final line break ends the list rather than adding an empty value.
    values = text.replace(/(?:\r\n|\r|\n)$/, '').split(/,|\r\n|\r|\n/);
  } else {
    values = text.split(/\r\n|\r|\n/);
    // A final line break ends the last line; it does not start an empty one.
    if (values.at(-1) === '') values.pop();
  }
  if (options.trim) values = values.map((value) => value.trim());
  if (options.skipBlank) values = values.filter((value) => value.trim() !== '');
  return values;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * Counts each value. With case ignored, values that differ only in case are counted together and
 * shown as first written.
 */
export function countValues(values: readonly string[], options: FrequencyOptions): Frequencies {
  const counts = new Map<string, Entry>();
  for (const value of values) {
    const key = options.ignoreCase ? value.toLowerCase() : value;
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { value, count: 1 });
  }
  const entries = [...counts.values()];
  const byValue = (a: Entry, b: Entry) =>
    collator.compare(a.value, b.value) || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
  entries.sort(options.sort === 'value' ? byValue : (a, b) => b.count - a.count || byValue(a, b));
  return { entries, total: values.length };
}

function display(value: string): string {
  return value === '' ? s.blankValue : value;
}

export async function buildReadout(
  frequencies: Frequencies,
  options: FrequencyOptions,
): Promise<Readout> {
  const { entries, total } = frequencies;
  const share = (count: number) => (count / total) * 100;
  const leader = entries.reduce<Entry | null>(
    (best, entry) => (!best || entry.count > best.count ? entry : best),
    null,
  );
  let running = 0;
  const rows = entries.slice(0, SHOWN_ROWS).map((entry) => {
    running += entry.count;
    return [
      display(entry.value),
      formatNumber(entry.count),
      s.percent(share(entry.count)),
      s.percent(share(running)),
    ];
  });
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.top,
          value: leader ? display(leader.value) : '',
          hint: leader ? s.topHint(leader.count) : undefined,
        },
        { label: s.total, value: formatNumber(total) },
        { label: s.distinct, value: formatNumber(entries.length) },
        {
          label: s.once,
          value: formatNumber(entries.filter((entry) => entry.count === 1).length),
        },
      ],
    },
    {
      kind: 'table',
      title: s.tableTitle,
      columns: [
        s.colValue,
        s.colCount,
        s.colPercent,
        ...(options.sort === 'count' ? [s.colCumulative] : []),
      ],
      rows: options.sort === 'count' ? rows : rows.map((row) => row.slice(0, 3)),
      numeric: options.sort === 'count' ? [1, 2, 3] : [1, 2],
    },
  ];
  if (entries.length > SHOWN_ROWS) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.firstShown(SHOWN_ROWS, entries.length),
    });
  }
  if (options.ignoreCase) sections.push({ kind: 'note', tone: 'info', text: s.caseNote });
  const csv = await writeGrid(
    [s.csvValue, s.csvCount, s.csvPercent],
    entries
      .slice(0, CSV_ROWS)
      .map((entry) => [entry.value, String(entry.count), share(entry.count).toFixed(2)]),
    ',',
  );
  sections.push({ kind: 'code', title: s.csvTitle, text: csv });
  if (entries.length > CSV_ROWS) {
    sections.push({ kind: 'note', tone: 'info', text: s.csvCut(CSV_ROWS, entries.length) });
  }
  return { summary: { tone: 'ok', text: s.summary(total, entries.length) }, sections };
}

export async function inspectFrequencies(
  text: string,
  options: FrequencyOptions,
): Promise<Readout> {
  const values = await extractValues(text, options);
  if (values.length === 0) throw new ToolError(s.noValues);
  return buildReadout(countValues(values, options), options);
}
