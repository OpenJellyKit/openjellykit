import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { parseJsonSource } from '@/engines/json-source';
import { parseTable, type DelimiterChoice } from '@/engines/csv-table';
import { MAX_CELLS } from './html';
import { s } from './strings';

/** Column alignment as a Markdown separator row writes it; null when none is given. */
export type Alignment = 'left' | 'center' | 'right' | null;

export type ReadTable = {
  /** Every row has the same number of cells. */
  rows: string[][];
  /**
   * Whether the format itself marks the first row as headings: true for Markdown and for JSON
   * objects (their keys), false for JSON arrays, null when the format cannot tell.
   */
  header: boolean | null;
  /** Column alignments, when the format records them. */
  alignments?: Alignment[];
};

/** Pads every row with empty cells to the width of the widest. */
export function padRows(rows: string[][]): string[][] {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (rows.length * width > MAX_CELLS) {
    throw new ToolError(s.tooManyCells(formatNumber(MAX_CELLS, 0)));
  }
  return rows.map((row) =>
    row.length === width ? row : [...row, ...Array.from({ length: width - row.length }, () => '')],
  );
}

export type DelimitedRead = ReadTable & { delimiter: string; quoteIssues: number };

/** CSV, TSV, or text split by ; or |. Blank lines are skipped; quoting faults are counted. */
export function readDelimited(text: string, delimiter: DelimiterChoice): DelimitedRead {
  if (!text.trim()) throw new ToolError(s.empty);
  const parsed = parseTable(text, delimiter);
  const chars = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' } as const;
  return {
    rows: padRows(parsed.rows.map((row) => row.cells)),
    header: null,
    delimiter: chars[parsed.delimiter],
    quoteIssues: parsed.issues.length,
  };
}

// ── Markdown ────────────────────────────────────────────────────────────────

const SEPARATOR_CELL = /^:?-+:?$/;

/** Splits a Markdown table row on pipes that are not escaped, dropping the outer ones. */
function splitMarkdownRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === '\\' && (body[i + 1] === '|' || body[i + 1] === '\\')) {
      current += body[i + 1];
      i += 1;
    } else if (char === '|') {
      cells.push(current);
      current = '';
    } else current += char;
  }
  cells.push(current);
  return cells.map((cell) => cell.trim().replace(/<br\s*\/?>/gi, '\n'));
}

export function isSeparatorRow(line: string): boolean {
  if (!line.includes('-')) return false;
  const cells = splitMarkdownRow(line);
  return cells.length > 0 && cells.every((cell) => SEPARATOR_CELL.test(cell.replace(/\s+/g, '')));
}

/** The first pipe table in Markdown text: a header row, a separator row, then body rows. */
export function readMarkdown(text: string): ReadTable {
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i + 1 < lines.length; i += 1) {
    const head = lines[i] ?? '';
    const separator = lines[i + 1] ?? '';
    if (!head.includes('|') || !isSeparatorRow(separator)) continue;
    const headers = splitMarkdownRow(head);
    const alignments: Alignment[] = splitMarkdownRow(separator).map((cell) => {
      const c = cell.replace(/\s+/g, '');
      const left = c.startsWith(':');
      const right = c.endsWith(':');
      return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
    });
    const rows = [headers];
    for (let j = i + 2; j < lines.length; j += 1) {
      const line = lines[j] ?? '';
      if (!line.trim() || !line.includes('|')) break;
      // GitHub's rule: a body row has exactly as many cells as the header.
      const cells = splitMarkdownRow(line).slice(0, headers.length);
      while (cells.length < headers.length) cells.push('');
      rows.push(cells);
    }
    while (alignments.length < headers.length) alignments.push(null);
    return { rows: padRows(rows), header: true, alignments: alignments.slice(0, headers.length) };
  }
  throw new ToolError(s.noMarkdownTable);
}

// ── JSON ────────────────────────────────────────────────────────────────────

/** Deepest nesting a JSON table may have; cells holding objects are written back as JSON. */
export const MAX_JSON_DEPTH = 500;

function cellFromJson(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/**
 * An array of objects (the keys, in the order first seen, become the header row) or an array of
 * arrays (no header). A value that is an object or array is kept as JSON text in its cell.
 */
export function readJson(text: string): ReadTable {
  if (!text.trim()) throw new ToolError(s.empty);
  const parsed = parseJsonSource(text.replace(/^﻿/, ''));
  if (!parsed.ok) {
    throw new ToolError(s.notJsonAt(parsed.error.at.line, parsed.error.at.column));
  }
  if (parsed.stats.maxDepth > MAX_JSON_DEPTH) throw new ToolError(s.jsonTooDeep(MAX_JSON_DEPTH));
  const value = parsed.value;
  if (!Array.isArray(value)) throw new ToolError(s.jsonNotArray);
  if (value.length === 0) throw new ToolError(s.empty);

  const isObject = (item: unknown): item is Record<string, unknown> =>
    typeof item === 'object' && item !== null && !Array.isArray(item);
  value.forEach((item, index) => {
    if (!isObject(item) && !Array.isArray(item)) throw new ToolError(s.jsonBadRow(index + 1));
  });
  const objects = value.filter(isObject);
  if (objects.length !== 0 && objects.length !== value.length) {
    throw new ToolError(s.jsonMixedRows);
  }

  if (objects.length === 0) {
    return {
      rows: padRows((value as unknown[][]).map((row) => row.map(cellFromJson))),
      header: false,
    };
  }
  const keys = new Map<string, number>();
  for (const item of objects) {
    for (const key of Object.keys(item)) if (!keys.has(key)) keys.set(key, keys.size);
  }
  const headers = [...keys.keys()];
  const rows = objects.map((item) =>
    headers.map((key) =>
      Object.prototype.hasOwnProperty.call(item, key) ? cellFromJson(item[key]) : '',
    ),
  );
  return { rows: padRows([headers, ...rows]), header: true };
}

// ── LaTeX ───────────────────────────────────────────────────────────────────

const ENVIRONMENTS = ['tabular*', 'tabularx', 'tabulary', 'longtable', 'tabular', 'array'];

/** The index just past the balanced {…} group that starts at `at` (skipping spaces). */
function skipGroup(text: string, at: number): number {
  let i = at;
  while (text[i] === ' ' || text[i] === '\n' || text[i] === '\r' || text[i] === '\t') i += 1;
  if (text[i] === '[') {
    const close = text.indexOf(']', i);
    i = close < 0 ? text.length : close + 1;
    while (text[i] === ' ' || text[i] === '\n') i += 1;
  }
  if (text[i] !== '{') return i;
  let depth = 0;
  for (; i < text.length; i += 1) {
    if (text[i] === '\\') {
      i += 1;
      continue;
    }
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return text.length;
}

const LATEX_SYMBOLS: Record<string, string> = {
  '\\textbackslash{}': '\\',
  '\\textasciitilde{}': '~',
  '\\textasciicircum{}': '^',
  '\\textbackslash': '\\',
  '\\textasciitilde': '~',
  '\\textasciicircum': '^',
  '\\&': '&',
  '\\%': '%',
  '\\$': '$',
  '\\#': '#',
  '\\_': '_',
  '\\{': '{',
  '\\}': '}',
};

const FORMATTING =
  /\\(?:textbf|textit|texttt|emph|underline|textrm|textsf|textsc|mbox|text)\{([^{}]*)\}/g;

function latexCell(raw: string): string[] {
  let cell = raw.trim();
  let span = 1;
  const multi = /^\\multicolumn\s*\{\s*(\d+)\s*\}\s*\{[^{}]*\}\s*\{([\s\S]*)\}$/.exec(cell);
  if (multi) {
    span = Math.max(1, Math.min(1000, Number(multi[1])));
    cell = (multi[2] ?? '').trim();
  }
  const multirow = /^\\multirow\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}\s*\{[^{}]*\}\s*\{([\s\S]*)\}$/.exec(
    cell,
  );
  if (multirow) cell = (multirow[1] ?? '').trim();
  for (let pass = 0; pass < 4 && FORMATTING.test(cell); pass += 1) {
    FORMATTING.lastIndex = 0;
    cell = cell.replace(FORMATTING, '$1');
  }
  FORMATTING.lastIndex = 0;
  cell = cell
    // One pass, so a character that was escaped is never read a second time.
    .replace(
      /\\(?:textbackslash|textasciitilde|textasciicircum)(?:\{\})?|\\[&%$#_{}]|\\(?:newline|linebreak)(?![a-zA-Z])\s*|~/g,
      (m) => {
        if (m === '~') return ' ';
        if (m.startsWith('\\newline') || m.startsWith('\\linebreak')) return '\n';
        return LATEX_SYMBOLS[m] ?? m;
      },
    );
  return [cell, ...Array.from({ length: span - 1 }, () => '')];
}

/** Splits on `sep` where it is not escaped with a backslash. */
function splitUnescaped(text: string, sep: '&'): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? '';
    if (char === '\\') {
      current += char + (text[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') depth = Math.max(0, depth - 1);
    if (char === sep && depth === 0) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts;
}

const RULES =
  /\\(?:hline|toprule|midrule|bottomrule|endhead|endfirsthead|endfoot|endlastfoot|centering|hhline\{[^}]*\})\b|\\(?:cline|cmidrule)(?:\([^)]*\))?\{[^}]*\}|\\(?:caption|label)\{[^{}]*\}/g;

/**
 * The first tabular-like environment: rows end at \\, cells split at &. Rules, comments and
 * simple formatting are dropped; \multicolumn cells take their width in empty cells.
 */
export function readLatex(text: string): ReadTable {
  let start = -1;
  let name = '';
  for (const env of ENVIRONMENTS) {
    const at = text.indexOf(`\\begin{${env}}`);
    if (at >= 0 && (start < 0 || at < start)) {
      start = at;
      name = env;
    }
  }
  if (start < 0) throw new ToolError(s.noLatexTable);
  let at = start + `\\begin{${name}}`.length;
  // tabular* and tabularx take a width before the column spec.
  if (name === 'tabular*' || name === 'tabularx' || name === 'tabulary') at = skipGroup(text, at);
  at = skipGroup(text, at);
  const end = text.indexOf(`\\end{${name}}`, at);
  if (end < 0) throw new ToolError(s.unclosedLatexTable(name));
  const body = text
    .slice(at, end)
    .replace(/(^|[^\\])%[^\n]*/g, '$1')
    .replace(RULES, '');
  const rows = body
    .split(/\\\\(?:\s*\[[^\]]*\])?/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => splitUnescaped(line, '&').flatMap(latexCell));
  if (rows.length === 0) throw new ToolError(s.noLatexTable);
  return { rows: padRows(rows), header: null };
}

// ── Text tables drawn with | + - or box-drawing characters ──────────────────

const BORDER = /^[\s+\-=:|─━┄┈═┌┐└┘├┤┬┴┼╭╮╯╰│║╔╗╚╝╠╣╦╩╬╞╡╪╟╢╫┃┏┓┗┛┣┫┳┻╋]+$/;
const BORDER_STROKE = /[-=─━┄┈═]/;
const CELL_SPLIT = /[|│║┃]/;

export function isBorderLine(line: string): boolean {
  return BORDER.test(line) && BORDER_STROKE.test(line);
}

/**
 * A table drawn in text, as databases print them (`+----+`, `----+----`) or with box-drawing
 * characters. A rule right under the first row marks it as the header.
 */
export function readAscii(text: string): ReadTable {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== '');
  const rows: string[][] = [];
  let ruleAfterFirst = false;
  let sawFirst = false;
  for (const line of lines) {
    if (isBorderLine(line)) {
      if (rows.length === 1 && sawFirst) ruleAfterFirst = true;
      continue;
    }
    if (!CELL_SPLIT.test(line)) {
      // A caption or a "(3 rows)" footer around the table.
      if (rows.length === 0) continue;
      break;
    }
    const cells = line.split(CELL_SPLIT);
    const trimmed = line.trim();
    if (CELL_SPLIT.test(trimmed[0] ?? '')) cells.shift();
    if (CELL_SPLIT.test(trimmed[trimmed.length - 1] ?? '')) cells.pop();
    rows.push(cells.map((cell) => cell.trim()));
    sawFirst = true;
  }
  if (rows.length === 0) throw new ToolError(s.noAsciiTable);
  return { rows: padRows(rows), header: ruleAfterFirst && rows.length > 1 ? true : null };
}
