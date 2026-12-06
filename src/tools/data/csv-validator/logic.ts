import { mostCommon, parseTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'text';

export type Decoded = {
  text: string;
  encoding: Encoding;
  /** Byte sequences that are not UTF-8, and the line of the first; null when there are none. */
  invalid: { count: number; line: number } | null;
};

export type Problem = { line: number | null; severity: 'error' | 'warning'; message: string };

/** The most problems listed; the rest are counted. */
export const MAX_LISTED = 500;

const LF = 0x0a;
const CR = 0x0d;

/**
 * Finds byte sequences that are not UTF-8 (including overlong forms and surrogates), counting
 * lines the way the CSV reader does: CRLF, LF and a lone CR each end one.
 */
export function scanUtf8(bytes: Uint8Array): Decoded['invalid'] {
  let count = 0;
  let firstLine = 0;
  let line = 1;
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    const b = bytes[i] ?? 0;
    if (b < 0x80) {
      if (b === LF || (b === CR && bytes[i + 1] !== LF)) line += 1;
      i += 1;
      continue;
    }
    let need = 0;
    let low = 0x80;
    let high = 0xbf;
    if (b >= 0xc2 && b <= 0xdf) need = 1;
    else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      if (b === 0xe0) low = 0xa0;
      if (b === 0xed) high = 0x9f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      if (b === 0xf0) low = 0x90;
      if (b === 0xf4) high = 0x8f;
    }
    let valid = need > 0;
    for (let k = 1; valid && k <= need; k += 1) {
      const next = bytes[i + k];
      const min = k === 1 ? low : 0x80;
      const max = k === 1 ? high : 0xbf;
      if (next === undefined || next < min || next > max) valid = false;
    }
    if (valid) {
      i += need + 1;
    } else {
      if (count === 0) firstLine = line;
      count += 1;
      i += 1;
    }
  }
  return count ? { count, line: firstLine } : null;
}

/** Decodes a file's bytes, honouring a UTF-16 byte order mark and reporting invalid UTF-8. */
export function decodeBytes(bytes: Uint8Array): Decoded {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16le', invalid: null };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'utf-16be', invalid: null };
  }
  // TextDecoder keeps a leading byte order mark when ignoreBOM is set, so the table reader sees it.
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { text, encoding: 'utf-8', invalid: scanUtf8(bytes) };
}

/** Gives the line of each ascending index, counting line breaks the way the CSV reader does. */
function lineCounter(text: string): (index: number) => number {
  let at = 0;
  let line = 1;
  return (index) => {
    for (; at < index; at += 1) {
      const code = text.charCodeAt(at);
      if (code === LF || (code === CR && text.charCodeAt(at + 1) !== LF)) line += 1;
    }
    return line;
  };
}

// UTF-8 text decoded as Latin-1 or Windows-1252: "Ã©" for "é", "â€™" for "’". The second and
// third characters are what the continuation bytes 0x80 to 0xBF become in either of those.
const CONTINUATION =
  '\\u0080-\\u00bf\\u0152\\u0153\\u0160\\u0161\\u0178\\u017d\\u017e\\u0192\\u02c6\\u02dc\\u2013-\\u203a\\u20ac\\u2122';
const MOJIBAKE = new RegExp(
  `[\\u00c2\\u00c3][${CONTINUATION}]|\\u00e2[\\u0080\\u20ac][${CONTINUATION}]`,
  'g',
);

function encodingProblems(text: string): Problem[] {
  const found = new Map<number, { replacement: number; mojibake: string | null; nul: boolean }>();
  const lineOf = lineCounter(text);
  const marks: { index: number; kind: 'replacement' | 'mojibake' | 'nul'; text: string }[] = [];
  for (const match of text.matchAll(/�/g)) {
    marks.push({ index: match.index, kind: 'replacement', text: match[0] });
  }
  for (const match of text.matchAll(MOJIBAKE)) {
    marks.push({ index: match.index, kind: 'mojibake', text: match[0] });
  }
  for (const match of text.matchAll(/\0/g)) {
    marks.push({ index: match.index, kind: 'nul', text: match[0] });
  }
  marks.sort((a, b) => a.index - b.index);
  for (const mark of marks) {
    const line = lineOf(mark.index);
    const entry = found.get(line) ?? { replacement: 0, mojibake: null, nul: false };
    if (mark.kind === 'replacement') entry.replacement += 1;
    else if (mark.kind === 'nul') entry.nul = true;
    else entry.mojibake ??= mark.text;
    found.set(line, entry);
  }
  const problems: Problem[] = [];
  for (const [line, entry] of found) {
    if (entry.nul) problems.push({ line, severity: 'error', message: s.nul });
    if (entry.replacement) {
      problems.push({ line, severity: 'warning', message: s.replacement(entry.replacement) });
    }
    if (entry.mojibake) {
      problems.push({ line, severity: 'warning', message: s.mojibake(entry.mojibake) });
    }
  }
  return problems;
}

export type Validation = {
  problems: Problem[];
  rows: number;
  dataRows: number;
  columns: number;
  readout: Readout;
};

export function validateCsv(decoded: Decoded, options: Options): Validation {
  const table = parseTable(decoded.text, options.delimiter);
  const first = table.rows[0];
  if (!first) throw new ToolError(s.noRows);

  const problems: Problem[] = [];
  if (decoded.invalid) {
    problems.push({
      line: decoded.invalid.line,
      severity: 'error',
      message: s.invalidUtf8(decoded.invalid.count),
    });
  }
  problems.push(...encodingProblems(decoded.text));

  for (const issue of table.issues) {
    problems.push(
      issue.kind === 'unclosed'
        ? { line: issue.line, severity: 'error', message: s.unclosed(issue.column) }
        : issue.kind === 'stray'
          ? { line: issue.line, severity: 'warning', message: s.stray(issue.column) }
          : { line: issue.line, severity: 'warning', message: s.bare(issue.column) },
    );
  }

  const expected = options.header
    ? first.cells.length
    : mostCommon(table.rows.map((row) => row.cells.length)).value;

  if (options.header) {
    const seen = new Map<string, number[]>();
    first.cells.forEach((name, index) => {
      const column = index + 1;
      const trimmed = name.trim();
      if (!trimmed) {
        problems.push({ line: first.line, severity: 'error', message: s.blankHeader(column) });
        return;
      }
      if (trimmed !== name) {
        problems.push({
          line: first.line,
          severity: 'warning',
          message: s.spacedHeader(name, column),
        });
      }
      const columns = seen.get(trimmed);
      if (columns) columns.push(column);
      else seen.set(trimmed, [column]);
    });
    for (const [name, columns] of seen) {
      if (columns.length > 1) {
        problems.push({
          line: first.line,
          severity: 'error',
          message: s.duplicateHeader(name, columns),
        });
      }
    }
  }

  for (const row of table.rows) {
    if (row.cells.length !== expected) {
      problems.push({
        line: row.line,
        severity: 'error',
        message: s.fieldCount(row.cells.length, expected),
      });
    }
  }

  const { lf, crlf, cr } = table.lineEndings;
  if ([lf, crlf, cr].filter((count) => count > 0).length > 1) {
    problems.push({ line: null, severity: 'warning', message: s.mixedEndings });
  }

  // Whole-file remarks first, then by line; the sort is stable, so a line keeps its order.
  problems.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

  const rows = table.rows.length;
  const dataRows = options.header ? rows - 1 : rows;
  const errors = problems.filter((problem) => problem.severity === 'error').length;
  const warnings = problems.length - errors;

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: options.header ? s.dataRows : s.allRows, value: formatNumber(dataRows) },
        { label: s.columns, value: formatNumber(expected) },
        { label: s.delimiterFound, value: s.delimiterName(table.delimiter) },
        { label: s.encoding, value: s.encodingName(decoded.encoding) },
      ],
    },
  ];

  if (problems.length) {
    const listed = problems.slice(0, MAX_LISTED);
    sections.push({
      kind: 'table',
      title: s.problems,
      columns: [s.line, s.severity, s.problem],
      rows: listed.map((problem) => [
        problem.line === null ? s.whole : formatNumber(problem.line),
        problem.severity === 'error' ? s.error : s.warning,
        problem.message,
      ]),
      numeric: [0],
    });
    if (problems.length > MAX_LISTED) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.moreProblems(MAX_LISTED, problems.length),
      });
    }
  }

  sections.push({
    kind: 'rows',
    title: s.details,
    rows: [
      { label: s.lineEndings, value: s.lineEndingCounts(lf, crlf, cr) },
      { label: s.byteOrderMark, value: table.bom ? s.yes : s.no },
      {
        label: s.blankLines,
        value: formatNumber(table.blankLines.length),
        hint: table.blankLines.length ? s.blankLinesHint : undefined,
      },
    ],
  });

  return {
    problems,
    rows,
    dataRows,
    columns: expected,
    readout: {
      summary: problems.length
        ? { tone: errors ? 'danger' : 'warn', text: s.problemsFound(errors, warnings) }
        : { tone: 'ok', text: s.allClear(dataRows, expected) },
      sections,
    },
  };
}
