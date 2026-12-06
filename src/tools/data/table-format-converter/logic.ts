import { uniqueHeaders } from '@/engines/csv';
import {
  detectTableFormat,
  parseHtmlTables,
  readAscii,
  readDelimited,
  readJson,
  readLatex,
  readMarkdown,
  writeAscii,
  writeDelimited,
  writeHtml,
  writeJson,
  writeLatex,
  writeMarkdown,
  type Alignment,
  type TableFormat,
  type TableToWrite,
} from '@/engines/table-formats';
import type { Options } from './options';
import { s } from './strings';

export type ConversionResult = { output: string; summary: string; warnings: string[] };

type Read = {
  rows: string[][];
  header: boolean | null;
  alignments?: Alignment[];
  caption?: string;
  warnings: string[];
};

function read(input: string, format: TableFormat): Read {
  switch (format) {
    case 'csv':
    case 'tsv': {
      const table = readDelimited(input, format === 'tsv' ? 'tab' : 'auto');
      return {
        ...table,
        warnings: table.quoteIssues > 0 ? [s.quoteIssues(table.quoteIssues)] : [],
      };
    }
    case 'markdown':
      return { ...readMarkdown(input), warnings: [] };
    case 'json':
      return { ...readJson(input), warnings: [] };
    case 'latex':
      return { ...readLatex(input), warnings: [] };
    case 'ascii':
      return { ...readAscii(input), warnings: [] };
    case 'html': {
      const tables = parseHtmlTables(input);
      const first = tables[0];
      if (!first) return { rows: [], header: null, warnings: [] };
      return {
        rows: first.rows,
        header: first.headerRows > 0 ? true : null,
        caption: first.caption,
        warnings: tables.length > 1 ? [s.moreTables(tables.length)] : [],
      };
    }
  }
}

const NAMES: Record<TableFormat | Options['to'], () => string> = {
  csv: () => s.csv,
  tsv: () => s.tsv,
  markdown: () => s.markdown,
  html: () => s.html,
  json: () => s.json,
  latex: () => s.latex,
  ascii: () => s.textTable,
  box: () => s.textTable,
};

function write(table: TableToWrite, read: Read, options: Options): string {
  const width = table.rows.reduce(
    (max, row) => Math.max(max, row.length),
    table.headers?.length ?? 0,
  );
  switch (options.to) {
    case 'csv':
      return writeDelimited(table, 'comma');
    case 'tsv':
      return writeDelimited(table, 'tab');
    case 'markdown': {
      const headers = table.headers ?? Array.from({ length: width }, (_, i) => s.columnName(i + 1));
      return writeMarkdown(headers, table.rows, {
        pad: options.pad,
        alignments: read.alignments,
      });
    }
    case 'html':
      return writeHtml(table, { caption: read.caption });
    case 'latex':
      return writeLatex(table, { alignments: read.alignments });
    case 'ascii':
    case 'box':
      return writeAscii(table, {
        style: options.to === 'box' ? 'unicode' : 'ascii',
        alignments: read.alignments,
      });
    case 'json':
      if (options.jsonShape === 'arrays') return writeJson(table, 'arrays');
      return writeJson(
        {
          // Object keys must be unique and not blank, or a column would vanish.
          headers: uniqueHeaders(table.headers ?? Array.from({ length: width }, () => '')),
          rows: table.rows,
        },
        'objects',
      );
  }
}

export function convertTable(input: string, options: Options): ConversionResult {
  const format = options.from === 'auto' ? detectTableFormat(input) : options.from;
  const result = read(input, format);
  const header = (result.header === true || options.header) && result.rows.length > 0;
  const table: TableToWrite = header
    ? { headers: result.rows[0] ?? [], rows: result.rows.slice(1) }
    : { headers: null, rows: result.rows };
  const output = write(table, result, options);

  const warnings = [...result.warnings];
  const flattens = options.to === 'ascii' || options.to === 'box' || options.to === 'latex';
  if (flattens && result.rows.some((row) => row.some((cell) => /[\r\n]/.test(cell)))) {
    warnings.push(s.flattened);
  }
  const columns = result.rows[0]?.length ?? 0;
  const summary = [
    s.converted(table.rows.length, columns, NAMES[format](), NAMES[options.to]()),
    ...(header ? [s.withHeader] : []),
  ].join(' ');
  return { output, summary, warnings };
}
