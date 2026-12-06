import { findColumn, readEscapes, readGrid, splitColumnList, writeGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { SplitOptions } from './options';
import { s } from './strings';

export type { SplitOptions };

export type SplitResult = { output: string; summary: string };

/** Past this a split is almost certainly on the wrong separator, and the table would balloon. */
export const MAX_NEW_COLUMNS = 500;

export function parseWidths(text: string): number[] {
  const parts = text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length === 0) throw new ToolError(s.noWidths);
  return parts.map((part) => {
    const width = /^\d+$/.test(part) ? Number(part) : Number.NaN;
    if (!(width >= 1 && width <= 10000)) throw new ToolError(s.badWidth(part));
    return width;
  });
}

/** Splits on every occurrence, or into at most `max` parts with the rest kept in the last one. */
export function splitBySeparator(text: string, separator: string, max: number): string[] {
  const parts = text.split(separator);
  if (max < 1 || parts.length <= max) return parts;
  return [...parts.slice(0, max - 1), parts.slice(max - 1).join(separator)];
}

/** Made once: building one per cell would slow a large file down. */
let graphemes: Intl.Segmenter | null | undefined;

/**
 * Cuts by characters as a person counts them (grapheme clusters), so a skin-toned emoji or a letter
 * with a combining accent is never halved; leftovers form a last part. A browser without
 * Intl.Segmenter falls back to code points.
 */
export function splitByWidths(text: string, widths: readonly number[]): string[] {
  graphemes ??=
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;
  const chars = graphemes ? Array.from(graphemes.segment(text), (part) => part.segment) : [...text];
  const parts: string[] = [];
  let at = 0;
  for (const width of widths) {
    parts.push(chars.slice(at, at + width).join(''));
    at += width;
  }
  if (at < chars.length) parts.push(chars.slice(at).join(''));
  return parts;
}

export async function splitColumn(csv: string, options: SplitOptions): Promise<SplitResult> {
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: options.header });
  const target = findColumn(options.column, grid.headers);

  let cut: (cell: string) => string[];
  if (options.mode === 'separator') {
    const separator = readEscapes(options.separator);
    if (separator === '') throw new ToolError(s.noSeparator);
    cut = (cell) => splitBySeparator(cell, separator, Math.floor(options.maxParts));
  } else {
    const widths = parseWidths(options.widths);
    cut = (cell) => splitByWidths(cell, widths);
  }

  const pieces = grid.rows.map((row) => {
    const parts = cut(row[target] ?? '');
    return options.trim ? parts.map((part) => part.trim()) : parts;
  });
  const count = pieces.reduce((most, parts) => Math.max(most, parts.length), 1);
  if (count > MAX_NEW_COLUMNS) throw new ToolError(s.tooManyParts(count, MAX_NEW_COLUMNS));

  const insertAt = options.keep ? target + 1 : target;
  const removed = options.keep ? 0 : 1;
  const rows = grid.rows.map((row, index) => {
    const parts = pieces[index] ?? [];
    const filled = Array.from({ length: count }, (_, i) => parts[i] ?? '');
    const next = [...row];
    next.splice(insertAt, removed, ...filled);
    return next;
  });

  let header: string[] | null = null;
  if (grid.original) {
    const given = splitColumnList(options.names);
    const base = grid.headers[target] ?? '';
    const names = Array.from({ length: count }, (_, i) => given[i] ?? code`${base}_${i + 1}`);
    header = [...grid.original];
    header.splice(insertAt, removed, ...names);
  }

  return {
    output: await writeGrid(header, rows, grid.delimiter),
    summary: s.split(rows.length, count),
  };
}
