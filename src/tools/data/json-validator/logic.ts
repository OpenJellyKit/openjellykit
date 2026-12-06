import {
  excerptAt,
  isForeignSpace,
  parseJsonSource,
  type JsonParseResult,
  type JsonSyntaxError,
  type JsonValueType,
  type JsonWarning,
} from '@/engines/json-source';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { byteLength } from '@/lib/text';
import { s } from './strings';

/** Most warnings listed in the table; the summary still counts them all. */
export const MAX_LISTED_WARNINGS = 200;

const CLOSERS = { '{': '}', '[': ']' } as const;

const TYPE_NAMES: Record<JsonValueType, string> = {
  object: s.typeObject,
  array: s.typeArray,
  string: s.typeString,
  number: s.typeNumber,
  boolean: s.typeBoolean,
  null: s.typeNull,
};

/** Makes invisible characters visible when they are quoted in a message. */
function shown(found: string): string {
  if (found === '\t') return '\\t';
  if (found === '\n') return '\\n';
  if (found === '\r') return '\\r';
  if (found === '﻿') return 'U+FEFF';
  const code = found.codePointAt(0);
  if (code !== undefined && (code < 32 || (found.length === 1 && isForeignSpace(code)))) {
    return `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return found.length > 40 ? `${found.slice(0, 40)}…` : found;
}

/** The sentence that says what went wrong. */
export function describeProblem(error: JsonSyntaxError): string {
  const found = shown(error.found);
  switch (error.code) {
    case 'empty':
      return s.pEmpty;
    case 'byteOrderMark':
      return s.pByteOrderMark;
    case 'unexpectedEnd':
      return s.pUnexpectedEnd;
    case 'unexpectedChar':
      return s.pUnexpectedChar(found);
    case 'trailingComma':
      return s.pTrailingComma;
    case 'missingComma':
      return s.pMissingComma(found);
    case 'missingColon':
      return s.pMissingColon(found);
    case 'missingValue':
      return error.expected === 'key' ? s.pMissingKey(found) : s.pMissingValue(found);
    case 'mismatchedBracket':
      return s.pMismatchedBracket(found, error.opener?.char ?? '');
    case 'singleQuote':
      return s.pSingleQuote;
    case 'smartQuote':
      return s.pSmartQuote(found);
    case 'unquotedKey':
      return s.pUnquotedKey(found);
    case 'unquotedString':
      return s.pUnquotedString(found);
    case 'comment':
      return s.pComment;
    case 'nonJsonLiteral':
      return s.pNonJsonLiteral(found);
    case 'wrongCaseLiteral':
      return s.pWrongCaseLiteral(found);
    case 'badNumber':
      return s.pBadNumber(found);
    case 'controlChar':
      return s.pControlChar;
    case 'newlineInString':
      return s.pNewlineInString;
    case 'badEscape':
      return s.pBadEscape(found);
    case 'badUnicodeEscape':
      return s.pBadUnicodeEscape(found);
    case 'unterminatedString':
      return s.pUnterminatedString;
    case 'extraContent':
      return s.pExtraContent(found);
  }
}

/** The sentence that says how to fix it. */
export function describeFix(error: JsonSyntaxError): string {
  const opener = error.opener;
  switch (error.code) {
    case 'empty':
      return s.hEmpty;
    case 'byteOrderMark':
      return s.hByteOrderMark;
    case 'unexpectedEnd':
      return opener
        ? s.hUnexpectedEndWithOpener(
            opener.char,
            CLOSERS[opener.char],
            opener.at.line,
            opener.at.column,
          )
        : s.hUnexpectedEnd;
    case 'unexpectedChar':
      return s.hUnexpectedChar;
    case 'trailingComma':
      return s.hTrailingComma;
    case 'missingComma':
      return s.hMissingComma;
    case 'missingColon':
      return s.hMissingColon;
    case 'missingValue':
      return error.expected === 'key' ? s.hMissingKey : s.hMissingValue;
    case 'mismatchedBracket':
      return opener
        ? s.hMismatchedBracket(opener.char, CLOSERS[opener.char], opener.at.line, opener.at.column)
        : s.hUnexpectedChar;
    case 'singleQuote':
      return s.hSingleQuote;
    case 'smartQuote':
      return s.hSmartQuote;
    case 'unquotedKey':
      return s.hUnquotedKey;
    case 'unquotedString':
      return s.hUnquotedString;
    case 'comment':
      return s.hComment;
    case 'nonJsonLiteral':
      return s.hNonJsonLiteral;
    case 'wrongCaseLiteral':
      return s.hWrongCaseLiteral;
    case 'badNumber':
      switch (error.numberReason) {
        case 'leadingZero':
          return s.hLeadingZero;
        case 'plusSign':
          return s.hPlusSign;
        case 'leadingDot':
          return s.hLeadingDot;
        case 'hex':
          return s.hHex;
        case 'missingDigits':
          return s.hMissingDigits;
        default:
          return s.hMalformed;
      }
    case 'controlChar':
      return s.hControlChar;
    case 'newlineInString':
      return s.hNewlineInString;
    case 'badEscape':
      return s.hBadEscape;
    case 'badUnicodeEscape':
      return s.hBadUnicodeEscape;
    case 'unterminatedString':
      return s.hUnterminatedString;
    case 'extraContent':
      return s.hExtraContent;
  }
}

export function describeWarning(warning: JsonWarning): string {
  const text = shown(warning.text);
  switch (warning.code) {
    case 'duplicateKey':
      return s.warnDuplicateKey(text);
    case 'unsafeInteger':
      return s.warnUnsafeInteger(text);
    case 'numberOverflow':
      return s.warnNumberOverflow(text);
    case 'loneSurrogate':
      return s.warnLoneSurrogate(text);
  }
}

function totalWarnings(result: JsonParseResult): number {
  const c = result.warningCounts;
  return c.duplicateKey + c.unsafeInteger + c.numberOverflow + c.loneSurrogate;
}

function errorReadout(text: string, result: JsonParseResult & { ok: false }): Readout {
  const { error } = result;
  const rows: ReadoutRow[] = [
    { label: s.problem, value: describeProblem(error), tone: 'danger' },
    { label: s.where, value: s.lineColumn(error.at.line, error.at.column), mono: true },
    { label: s.hint, value: describeFix(error) },
  ];
  if (error.opener) {
    rows.push({
      label: s.opened,
      value: s.lineColumn(error.opener.at.line, error.opener.at.column),
      mono: true,
    });
  }
  if (error.stringStart) {
    rows.push({
      label: s.stringStarted,
      value: s.lineColumn(error.stringStart.line, error.stringStart.column),
      mono: true,
    });
  }
  const sections: ReadoutSection[] = [{ kind: 'rows', rows }];
  if (error.code !== 'empty') {
    const excerpt = excerptAt(text, error.at.offset);
    sections.push({
      kind: 'segments',
      title: s.excerptTitle(error.at.line),
      mono: true,
      segments: [
        { text: (excerpt.clippedStart ? s.ellipsis : '') + excerpt.before },
        { text: excerpt.at === '' ? s.endOfInput : shownInLine(excerpt.at), tone: 'hit' },
        { text: excerpt.after + (excerpt.clippedEnd ? s.ellipsis : '') },
      ],
    });
    sections.push({ kind: 'note', tone: 'info', text: s.onlyFirstError });
  }
  const warnings = totalWarnings(result);
  if (warnings > 0)
    sections.push({ kind: 'note', tone: 'warn', text: s.warningsBeforeError(warnings) });
  return {
    summary: { tone: 'danger', text: s.invalid(error.at.line, error.at.column) },
    sections,
  };
}

/** A highlighted character must stay visible even when it is whitespace. */
function shownInLine(char: string): string {
  return char === '\t' ||
    char === '\n' ||
    char === '\r' ||
    char === '﻿' ||
    char === ' ' ||
    isForeignSpace(char.charCodeAt(0))
    ? shown(char === ' ' ? '␣' : char)
    : char;
}

function lineTotal(text: string): number {
  let count = 1;
  for (let k = 0; k < text.length; k++) {
    const c = text.charCodeAt(k);
    if (c === 10) count++;
    else if (c === 13) {
      if (text.charCodeAt(k + 1) === 10) k++;
      count++;
    }
  }
  return count;
}

function validReadout(text: string, result: JsonParseResult & { ok: true }): Readout {
  const { stats } = result;
  const count = (n: number) => formatNumber(n, 0);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.rootType, value: TYPE_NAMES[stats.root] },
        { label: s.values, value: count(stats.values) },
        { label: s.keys, value: count(stats.keys) },
        { label: s.depth, value: s.levels(stats.maxDepth) },
        { label: s.size, value: formatBytes(byteLength(text)) },
        { label: s.lines, value: count(lineTotal(text)) },
      ],
    },
    {
      kind: 'rows',
      title: s.breakdown,
      rows: [
        { label: s.objects, value: count(stats.objects), mono: true },
        { label: s.arrays, value: count(stats.arrays), mono: true },
        { label: s.strings, value: count(stats.strings), mono: true },
        { label: s.numbers, value: count(stats.numbers), mono: true },
        { label: s.booleans, value: count(stats.booleans), mono: true },
        { label: s.nulls, value: count(stats.nulls), mono: true },
      ],
    },
  ];
  const total = totalWarnings(result);
  if (total > 0) {
    const listed = result.warnings.slice(0, MAX_LISTED_WARNINGS);
    sections.push({
      kind: 'table',
      title: s.warningsTitle,
      columns: [s.colLine, s.colColumn, s.colPath, s.colWarning],
      rows: listed.map((w) => [String(w.at.line), String(w.at.column), w.path, describeWarning(w)]),
      numeric: [0, 1],
    });
    if (total > listed.length) {
      sections.push({ kind: 'note', tone: 'info', text: s.warningsCapped(listed.length, total) });
    }
  }
  return {
    summary:
      total > 0
        ? { tone: 'warn', text: s.validWithWarnings(total) }
        : { tone: 'ok', text: s.valid },
    sections,
  };
}

/** Checks a JSON document and describes the result. */
export function validateJson(text: string): Readout {
  const result = parseJsonSource(text, { keepValue: false, maxWarnings: MAX_LISTED_WARNINGS });
  return result.ok ? validReadout(text, result) : errorReadout(text, result);
}
