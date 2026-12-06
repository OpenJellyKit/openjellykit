import { looksLikeFormula } from '@/engines/csv';
import { matchPaper, orientationOf, pointsToMm, type Orientation } from '@/engines/paper-size';
import type { PageGeometry } from '@/engines/pdf-geometry';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

/** What one PDF holds: its page count and its pages grouped by size. */
export type FileCount = {
  pages: number;
  encrypted: boolean;
  sizes: { size: string; orientation: Orientation; count: number }[];
};

export type CountResult =
  | { name: string; ok: true; count: FileCount }
  | { name: string; ok: false; message: string; detail?: string };

/** Most files listed one by one; the totals and the CSV cover all. */
export const MAX_TABLE_ROWS = 500;

/** "A4", or the size in whole millimetres when it is not a standard sheet. */
export function sizeName(width: number, height: number): string {
  const match = matchPaper(width, height);
  if (match.size && match.exact) return match.size.name;
  return s.customSize(formatNumber(pointsToMm(width), 0), formatNumber(pointsToMm(height), 0));
}

/** Groups pages by sheet and orientation, most common first, ties in page order. */
export function countFile(pages: readonly PageGeometry[], encrypted: boolean): FileCount {
  const groups = new Map<string, { size: string; orientation: Orientation; count: number }>();
  for (const page of pages) {
    const size = sizeName(page.width, page.height);
    const orientation = orientationOf(page.width, page.height);
    const key = `${size}\u0000${orientation}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { size, orientation, count: 1 });
  }
  const sizes = [...groups.values()].sort((a, b) => b.count - a.count);
  return { pages: pages.length, encrypted, sizes };
}

/** "12 × A4 portrait, 1 × A4 landscape". */
export function describeSizes(count: FileCount): string {
  return count.sizes
    .map((group) => s.sizeGroup(group.count, group.size, group.orientation))
    .join(', ');
}

/** The report for every file counted so far. */
export function countsReadout(results: readonly CountResult[]): Readout | null {
  if (results.length === 0) return null;
  const counted = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  const sections: ReadoutSection[] = [];
  if (counted.length > 0) {
    const total = counted.reduce((sum, result) => sum + result.count.pages, 0);
    let most = counted[0];
    for (const result of counted) if (most && result.count.pages > most.count.pages) most = result;
    sections.push({
      kind: 'stats',
      stats: [
        { label: s.totalPages, value: formatNumber(total, 0) },
        { label: s.pdfsCounted, value: formatNumber(counted.length, 0) },
        { label: s.averagePages, value: formatNumber(total / counted.length, 1) },
        {
          label: s.mostPages,
          value: formatNumber(most?.count.pages ?? 0, 0),
          hint: most?.name,
        },
      ],
    });
    const shown = counted.slice(0, MAX_TABLE_ROWS);
    sections.push({
      kind: 'table',
      title: s.perFile,
      columns: [s.file, s.pages, s.sizes, s.notes],
      rows: shown.map((result) => [
        result.name,
        formatNumber(result.count.pages, 0),
        describeSizes(result.count),
        result.count.encrypted ? s.encrypted : '',
      ]),
      numeric: [1],
    });
    if (counted.length > shown.length) {
      sections.push({ kind: 'note', tone: 'info', text: s.tableCut(shown.length, counted.length) });
    }
    if (counted.some((result) => result.count.encrypted)) {
      sections.push({ kind: 'note', tone: 'info', text: s.encryptedNote });
    }
  }
  if (failed.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.unreadable,
      rows: failed.map((result) => ({
        label: result.name,
        value: result.message,
        hint: result.detail,
        tone: 'danger' as const,
      })),
    });
  }
  const pages = counted.reduce((sum, result) => sum + result.count.pages, 0);
  const summary =
    counted.length === 0
      ? { tone: 'danger' as const, text: s.noneRead(failed.length) }
      : failed.length > 0
        ? {
            tone: 'warn' as const,
            text: s.summaryWithFailures(pages, counted.length, failed.length),
          }
        : { tone: 'ok' as const, text: s.summary(pages, counted.length) };
  return { summary, sections };
}

function csvCell(value: string): string {
  // A leading quote stops a spreadsheet from running a file name as a formula.
  const safe = looksLikeFormula(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Every file as a CSV row: name, pages, sizes, encrypted, error. */
export function countsCsv(results: readonly CountResult[]): string {
  const rows = [[s.file, s.pages, s.sizes, s.encrypted, s.csvError]];
  for (const result of results) {
    rows.push(
      result.ok
        ? [
            result.name,
            String(result.count.pages),
            describeSizes(result.count),
            result.count.encrypted ? s.yes : s.no,
            '',
          ]
        : [result.name, '', '', '', result.message],
    );
  }
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
