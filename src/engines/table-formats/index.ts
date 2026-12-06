/**
 * Table formats engine: reads a table out of CSV, TSV, Markdown, HTML, JSON, LaTeX or a text
 * table drawn with lines, and writes one back in any of those formats.
 *
 * Every reader returns rows of strings padded to one width, plus what the format says about the
 * first row (`header`). Writers take `{ headers, rows }` and produce text that reads back to the
 * same cells. Cells are never typed: a table converter keeps text as text. See README.md.
 */
import { isBorderLine, isSeparatorRow } from './read';

export { MAX_CELLS, cellText, parseHtmlTables } from './html';
export type { HtmlTable, HtmlTableOptions, SpanFill } from './html';
export {
  MAX_JSON_DEPTH,
  padRows,
  readAscii,
  readDelimited,
  readJson,
  readLatex,
  readMarkdown,
} from './read';
export type { Alignment, DelimitedRead, ReadTable } from './read';
export {
  escapeLatex,
  writeAscii,
  writeDelimited,
  writeHtml,
  writeJson,
  writeLatex,
  writeMarkdown,
} from './write';
export type { AsciiStyle, JsonShape, MarkdownWriteOptions, TableToWrite } from './write';
export { displayWidth } from './width';

export type TableFormat = 'csv' | 'tsv' | 'markdown' | 'html' | 'json' | 'latex' | 'ascii';

/** Guesses the format of a pasted table from its shape. CSV when nothing else fits. */
export function detectTableFormat(text: string): TableFormat {
  const t = text.replace(/^﻿/, '').trim();
  if (t.startsWith('<') || /<table[\s>]/i.test(t)) return 'html';
  if (/\\begin\{(?:tabular\*?|tabularx|tabulary|longtable|array)\}/.test(t)) return 'latex';
  if (t.startsWith('[') || t.startsWith('{')) return 'json';
  const lines = t.split(/\r\n|\r|\n/).slice(0, 200);
  if (lines.some((line, i) => line.includes('|') && isSeparatorRow(lines[i + 1] ?? ''))) {
    return 'markdown';
  }
  if (lines.some((line) => isBorderLine(line)) && lines.some((line) => /[|│║┃]/.test(line))) {
    return 'ascii';
  }
  if (/[│║┃]/.test(t)) return 'ascii';
  return (lines[0] ?? '').includes('\t') ? 'tsv' : 'csv';
}
