import { uniqueHeaders } from '@/engines/csv';
import {
  parseHtmlTables,
  writeDelimited,
  writeJson,
  type HtmlTable,
  type TableToWrite,
} from '@/engines/table-formats';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type ExtractResult = { output: string; summary: string; notes: string[] };

function toWrite(table: HtmlTable, options: Options): TableToWrite {
  const header =
    table.headerRows > 0 ||
    (options.format === 'json' && options.jsonShape === 'objects' && options.header);
  if (!header || table.rows.length === 0) return { headers: null, rows: table.rows };
  return { headers: table.rows[0] ?? [], rows: table.rows.slice(1) };
}

function jsonValue(table: HtmlTable, options: Options): unknown {
  const written = toWrite(table, options);
  if (options.jsonShape === 'arrays') return JSON.parse(writeJson(written, 'arrays', 0));
  const width = table.rows[0]?.length ?? 0;
  const headers = uniqueHeaders(written.headers ?? Array.from({ length: width }, () => ''));
  return JSON.parse(writeJson({ headers, rows: written.rows }, 'objects', 0));
}

/**
 * Extracts the tables of an HTML document as CSV, TSV or JSON, expanding merged cells.
 * `parse` replaces the browser's DOMParser in tests.
 */
export function extractTables(
  html: string,
  options: Options,
  parse?: (html: string) => Document,
): ExtractResult {
  const found = parseHtmlTables(html, { spans: options.spans, parse });
  const usable = options.nested ? found : found.filter((table) => !table.nested);
  if (usable.length === 0) throw new ToolError(s.onlyNested);

  const n = Math.trunc(options.table);
  if (options.which === 'one' && (n < 1 || n > usable.length)) {
    throw new ToolError(s.noSuchTable(n, usable.length));
  }
  const chosen = options.which === 'one' ? usable.slice(n - 1, n) : usable;

  let output: string;
  if (options.format === 'json') {
    const values = chosen.map((table) => jsonValue(table, options));
    const value =
      options.which === 'one'
        ? values[0]
        : chosen.map((table, i) => ({
            table: usable.indexOf(table) + 1,
            caption: table.caption,
            rows: values[i],
          }));
    output = `${JSON.stringify(value, null, 2)}\n`;
  } else {
    const delimiter = options.format === 'tsv' ? 'tab' : 'comma';
    output = chosen.map((table) => writeDelimited(toWrite(table, options), delimiter)).join('\n');
  }

  const rows = chosen.reduce((sum, table) => sum + table.rows.length, 0);
  const merged = chosen.reduce((sum, table) => sum + table.merged, 0);
  const first = chosen[0];
  const summary =
    options.which === 'one' && first
      ? s.extractedOne(n, usable.length, first.rows.length, first.rows[0]?.length ?? 0)
      : s.extracted(chosen.length, rows);
  const notes: string[] = [];
  if (merged > 0) notes.push(s.merged(merged));
  if (chosen.length > 1 && options.format !== 'json') notes.push(s.separated);
  return { output, summary, notes };
}
