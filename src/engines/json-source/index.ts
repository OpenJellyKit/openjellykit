/**
 * JSON source engine: a strict RFC 8259 parser that keeps track of where
 * everything is.
 *
 * `JSON.parse` reports errors differently in every browser, and some report
 * no position at all. This parser gives the same answer everywhere: the first
 * syntax error as a code with its exact position (and, for an unclosed
 * bracket, where that bracket was opened), plus warnings about valid JSON
 * that commonly causes trouble, such as duplicate keys and integers too large
 * to keep their precision.
 *
 * It uses an explicit stack, never recursion, so nesting of any depth is
 * safe. It returns facts, not sentences: tools word them.
 */

export type JsonPosition = {
  /** Offset in UTF-16 code units, as `String.prototype.slice` counts. */
  offset: number;
  /** 1-based line. `\n`, `\r\n` and a lone `\r` each end a line. */
  line: number;
  /** 1-based column, counted in Unicode code points. A tab counts as one. */
  column: number;
};

export type JsonValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';

export type BadNumberReason =
  'leadingZero' | 'missingDigits' | 'plusSign' | 'leadingDot' | 'hex' | 'malformed';

export type JsonSyntaxErrorCode =
  | 'empty'
  | 'byteOrderMark'
  | 'unexpectedEnd'
  | 'unexpectedChar'
  | 'trailingComma'
  | 'missingComma'
  | 'missingColon'
  | 'missingValue'
  | 'mismatchedBracket'
  | 'singleQuote'
  | 'smartQuote'
  | 'unquotedKey'
  | 'unquotedString'
  | 'comment'
  | 'nonJsonLiteral'
  | 'wrongCaseLiteral'
  | 'badNumber'
  | 'controlChar'
  | 'newlineInString'
  | 'badEscape'
  | 'badUnicodeEscape'
  | 'unterminatedString'
  | 'extraContent';

/** What the parser was looking for when it failed. */
export type JsonExpectation =
  'value' | 'key' | 'colon' | 'commaOrCloseObject' | 'commaOrCloseArray' | 'end';

export type JsonSyntaxError = {
  code: JsonSyntaxErrorCode;
  at: JsonPosition;
  expected: JsonExpectation;
  /** The offending text: one character, a word, or '' at the end of input. */
  found: string;
  /** The bracket that is still open, for `unexpectedEnd` and `mismatchedBracket`. */
  opener?: { char: '{' | '['; at: JsonPosition };
  /** Why a number is not valid JSON, for `badNumber`. */
  numberReason?: BadNumberReason;
  /** Where the string started, for errors inside a string. */
  stringStart?: JsonPosition;
};

export type JsonWarningCode = 'duplicateKey' | 'unsafeInteger' | 'numberOverflow' | 'loneSurrogate';

export type JsonWarning = {
  code: JsonWarningCode;
  at: JsonPosition;
  /** The key, for `duplicateKey`; the number as written, for number warnings. */
  text: string;
  /** The JSON path of the object or value concerned, such as `$.items[2]`. */
  path: string;
};

export type JsonStats = {
  root: JsonValueType;
  /** Every value, containers included. */
  values: number;
  objects: number;
  arrays: number;
  strings: number;
  numbers: number;
  booleans: number;
  nulls: number;
  /** Every key of every object. */
  keys: number;
  /** Deepest nesting of containers. A scalar root is 0; `{}` is 1. */
  maxDepth: number;
};

export type JsonParseOptions = {
  /** Build and return the parsed value. Turn off to only check and count. Default true. */
  keepValue?: boolean;
  /** Most warnings to keep. The counts in `warningCounts` are always complete. Default 1000. */
  maxWarnings?: number;
};

type Base = {
  warnings: JsonWarning[];
  warningCounts: Record<JsonWarningCode, number>;
};

export type JsonParseResult =
  | (Base & { ok: true; value: unknown; stats: JsonStats })
  | (Base & { ok: false; error: JsonSyntaxError });

/** Maps offsets to lines and columns. Built once per text, on first use. */
export class LineIndex {
  private starts: number[] | null = null;
  private readonly text: string;
  // Positions are asked for in increasing order, so the column count resumes from the last one
  // instead of rescanning a long (minified) line from its start each time.
  private last: { offset: number; line: number; column: number } | null = null;

  constructor(text: string) {
    this.text = text;
  }

  private lineStarts(): number[] {
    if (this.starts) return this.starts;
    const starts = [0];
    const text = this.text;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === 10) starts.push(i + 1);
      else if (c === 13) {
        if (text.charCodeAt(i + 1) === 10) i++;
        starts.push(i + 1);
      }
    }
    this.starts = starts;
    return starts;
  }

  position(offset: number): JsonPosition {
    const starts = this.lineStarts();
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    const line = lo + 1;
    const last = this.last;
    let column: number;
    if (
      last &&
      last.line === line &&
      last.offset <= offset &&
      !isLowSurrogate(this.text, last.offset)
    ) {
      column = last.column + codePointsBetween(this.text, last.offset, offset);
    } else {
      column = codePointsBetween(this.text, starts[lo] ?? 0, offset) + 1;
    }
    this.last = { offset, line, column };
    return { offset, line, column };
  }

  /** The text of a 1-based line, without its line break. */
  lineText(line: number): string {
    const starts = this.lineStarts();
    const start = starts[line - 1] ?? this.text.length;
    const next = starts[line];
    let end = next === undefined ? this.text.length : next;
    while (end > start) {
      const c = this.text.charCodeAt(end - 1);
      if (c === 10 || c === 13) end--;
      else break;
    }
    return this.text.slice(start, end);
  }
}

function isLowSurrogate(text: string, offset: number): boolean {
  const c = text.charCodeAt(offset);
  return c >= 0xdc00 && c <= 0xdfff;
}

function codePointsBetween(text: string, from: number, to: number): number {
  let count = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    // A surrogate pair is one code point: count the high half only.
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff && i + 1 < to) i++;
    }
    count++;
  }
  return count;
}

/** The line and column of a UTF-16 offset. */
export function positionAt(text: string, offset: number): JsonPosition {
  return new LineIndex(text).position(offset);
}

/**
 * The line around an offset, cut to at most `width` code points either side,
 * split into the text before the offset, the character at it and the rest.
 */
export function excerptAt(
  text: string,
  offset: number,
  width = 60,
): { before: string; at: string; after: string; clippedStart: boolean; clippedEnd: boolean } {
  const index = new LineIndex(text);
  const pos = index.position(offset);
  const line = Array.from(index.lineText(pos.line));
  const col = pos.column - 1;
  const from = Math.max(0, col - width);
  const to = Math.min(line.length, col + 1 + width);
  return {
    before: line.slice(from, col).join(''),
    at: line[col] ?? '',
    after: line.slice(col + 1, to).join(''),
    clippedStart: from > 0,
    clippedEnd: to < line.length,
  };
}

/** Appends a key or index to a JSON path in the `$.a.b[0]` notation. */
export function childPath(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`;
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
    ? `${parent}.${key}`
    : `${parent}[${JSON.stringify(key)}]`;
}

type Frame = {
  kind: '{' | '[';
  openOffset: number;
  /** start: just opened; key: after a key; colon: after ':'; value: after a value; comma: after ','. */
  state: 'start' | 'key' | 'colon' | 'value' | 'comma';
  value: Record<string, unknown> | unknown[] | null;
  keys: Set<string> | null;
  pendingKey: string;
  commaOffset: number;
  count: number;
  parent: Frame | undefined;
  /** This container's key or index in its parent. */
  keyInParent: string | number;
};

/** Built only when a warning needs it: most documents never pay for paths. */
function framePath(frame: Frame | undefined): string {
  const parts: (string | number)[] = [];
  for (let f = frame; f?.parent; f = f.parent) parts.push(f.keyInParent);
  let path = '$';
  for (let k = parts.length - 1; k >= 0; k--) path = childPath(path, parts[k] ?? '');
  return path;
}

const NON_JSON_LITERALS = new Set(['NaN', 'Infinity', 'undefined']);
const WRONG_CASE_LITERALS = new Set([
  'True',
  'TRUE',
  'False',
  'FALSE',
  'Null',
  'NULL',
  'None',
  'nil',
]);
const SMART_QUOTES = new Set(['“', '”', '‘', '’', '«', '»']);

type FailureDetail = Omit<JsonSyntaxError, 'at' | 'opener' | 'stringStart'> & {
  offset: number;
  openerOffset?: number;
  openerChar?: '{' | '[';
  stringStartOffset?: number;
};

class Failure {
  readonly error: FailureDetail;

  constructor(error: FailureDetail) {
    this.error = error;
  }
}

function isWhitespace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

function isDigit(c: number): boolean {
  return c >= 48 && c <= 57;
}

/** Space beyond ASCII (no-break, ideographic, zero-width…), often pasted from web pages. */
export function isForeignSpace(c: number): boolean {
  return c > 127 && (c === 0x200b || c === 0x2060 || /\s/.test(String.fromCharCode(c)));
}

function isWordChar(c: number): boolean {
  return (
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    isDigit(c) ||
    c === 95 ||
    c === 36 ||
    (c > 127 && !isForeignSpace(c))
  );
}

function setKey(target: Record<string, unknown>, key: string, value: unknown): void {
  // A key named __proto__ must become an ordinary property, as JSON.parse makes it.
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
}

/** Parses JSON strictly, reporting the first syntax error with its position. */
export function parseJsonSource(text: string, options: JsonParseOptions = {}): JsonParseResult {
  const keepValue = options.keepValue ?? true;
  const maxWarnings = options.maxWarnings ?? 1000;
  const lines = new LineIndex(text);
  const warnings: JsonWarning[] = [];
  const warningCounts: Record<JsonWarningCode, number> = {
    duplicateKey: 0,
    unsafeInteger: 0,
    numberOverflow: 0,
    loneSurrogate: 0,
  };
  const warn = (code: JsonWarningCode, offset: number, value: string, path: string) => {
    warningCounts[code]++;
    if (warnings.length < maxWarnings) {
      warnings.push({ code, at: lines.position(offset), text: value, path });
    }
  };

  const stats: JsonStats = {
    root: 'null',
    values: 0,
    objects: 0,
    arrays: 0,
    strings: 0,
    numbers: 0,
    booleans: 0,
    nulls: 0,
    keys: 0,
    maxDepth: 0,
  };

  const n = text.length;
  let i = 0;
  const stack: Frame[] = [];
  let root: unknown = undefined;
  let rootDone = false;

  const skipWhitespace = () => {
    while (i < n && isWhitespace(text.charCodeAt(i))) i++;
  };

  const readWord = (from: number): string => {
    let j = from;
    while (j < n && isWordChar(text.charCodeAt(j))) j++;
    return text.slice(from, j);
  };

  /** The character (code point) at an offset, or '' past the end. */
  const charAt = (offset: number): string => {
    const cp = text.codePointAt(offset);
    return cp === undefined ? '' : String.fromCodePoint(cp);
  };

  const fail = (
    code: JsonSyntaxErrorCode,
    offset: number,
    expected: JsonExpectation,
    extra: {
      found?: string;
      numberReason?: BadNumberReason;
      stringStartOffset?: number;
      opener?: Frame;
    } = {},
  ): never => {
    throw new Failure({
      code,
      offset,
      expected,
      found: extra.found ?? charAt(offset),
      ...(extra.numberReason ? { numberReason: extra.numberReason } : {}),
      ...(extra.stringStartOffset !== undefined
        ? { stringStartOffset: extra.stringStartOffset }
        : {}),
      ...(extra.opener
        ? { openerOffset: extra.opener.openOffset, openerChar: extra.opener.kind }
        : {}),
    });
  };

  const top = (): Frame | undefined => stack[stack.length - 1];

  /** The path of the value being parsed now. */
  const currentPath = (): string => {
    const frame = top();
    if (!frame) return '$';
    return childPath(framePath(frame), frame.kind === '[' ? frame.count : frame.pendingKey);
  };

  const expectationHere = (): JsonExpectation => {
    const frame = top();
    if (!frame) return rootDone ? 'end' : 'value';
    if (frame.kind === '{') {
      if (frame.state === 'start' || frame.state === 'comma') return 'key';
      if (frame.state === 'key') return 'colon';
      if (frame.state === 'colon') return 'value';
      return 'commaOrCloseObject';
    }
    return frame.state === 'value' ? 'commaOrCloseArray' : 'value';
  };

  /** Explains a character that cannot start a value (or a key). */
  const diagnose = (expected: JsonExpectation): never => {
    if (i >= n) {
      const frame = top();
      if (!frame && !rootDone && text.trim() === '') fail('empty', i, expected, { found: '' });
      return fail('unexpectedEnd', i, expected, { found: '', ...(frame ? { opener: frame } : {}) });
    }
    const c = text.charCodeAt(i);
    const ch = charAt(i);
    if (c === 39) return fail('singleQuote', i, expected);
    if (SMART_QUOTES.has(ch)) return fail('smartQuote', i, expected);
    if (c === 47 && (text.charCodeAt(i + 1) === 47 || text.charCodeAt(i + 1) === 42)) {
      return fail('comment', i, expected, { found: text.slice(i, i + 2) });
    }
    if (c === 125 || c === 93) {
      const frame = top();
      if (frame && frame.kind !== (c === 125 ? '{' : '[')) {
        return fail('mismatchedBracket', i, expected, { opener: frame });
      }
      if (frame && expected === 'value') return fail('missingValue', i, expected);
      return fail('unexpectedChar', i, expected);
    }
    if (c === 44 && (expected === 'value' || expected === 'key')) {
      return fail('missingValue', i, expected);
    }
    if (c === 43 || c === 46) {
      return fail('badNumber', i, expected, {
        numberReason: c === 43 ? 'plusSign' : 'leadingDot',
        found: readNumberish(i),
      });
    }
    if (isWordChar(c) && !isDigit(c)) {
      const word = readWord(i);
      if (expected === 'key') return fail('unquotedKey', i, expected, { found: word });
      if (NON_JSON_LITERALS.has(word)) return fail('nonJsonLiteral', i, expected, { found: word });
      if (WRONG_CASE_LITERALS.has(word)) {
        return fail('wrongCaseLiteral', i, expected, { found: word });
      }
      return fail('unquotedString', i, expected, { found: word });
    }
    return fail('unexpectedChar', i, expected);
  };

  const readNumberish = (from: number): string => {
    let j = from;
    while (j < n && /[0-9A-Za-z.+\-]/.test(text[j] ?? '')) j++;
    return text.slice(from, Math.max(j, from + 1));
  };

  const parseNumber = (): number => {
    const start = i;
    let j = i;
    if (text.charCodeAt(j) === 45) {
      j++;
      if (text.startsWith('Infinity', j)) {
        fail('nonJsonLiteral', start, 'value', { found: text.slice(start, j + 8) });
      }
    }
    const intStart = j;
    if (text.charCodeAt(j) === 48) {
      j++;
      const next = text.charCodeAt(j);
      if (next === 120 || next === 88) {
        fail('badNumber', start, 'value', { numberReason: 'hex', found: readNumberish(start) });
      }
      if (isDigit(next)) {
        fail('badNumber', start, 'value', {
          numberReason: 'leadingZero',
          found: readNumberish(start),
        });
      }
    } else if (isDigit(text.charCodeAt(j))) {
      while (isDigit(text.charCodeAt(j))) j++;
    } else {
      const next = text.charCodeAt(j);
      fail('badNumber', start, 'value', {
        numberReason: next === 46 ? 'leadingDot' : 'missingDigits',
        found: readNumberish(start),
      });
    }
    let integer = true;
    if (text.charCodeAt(j) === 46) {
      integer = false;
      j++;
      if (!isDigit(text.charCodeAt(j))) {
        fail('badNumber', start, 'value', {
          numberReason: 'missingDigits',
          found: readNumberish(start),
        });
      }
      while (isDigit(text.charCodeAt(j))) j++;
    }
    const e = text.charCodeAt(j);
    if (e === 101 || e === 69) {
      integer = false;
      j++;
      const sign = text.charCodeAt(j);
      if (sign === 43 || sign === 45) j++;
      if (!isDigit(text.charCodeAt(j))) {
        fail('badNumber', start, 'value', {
          numberReason: 'missingDigits',
          found: readNumberish(start),
        });
      }
      while (isDigit(text.charCodeAt(j))) j++;
    }
    const after = text.charCodeAt(j);
    if (after === 46 || (j < n && isWordChar(after))) {
      fail('badNumber', start, 'value', { numberReason: 'malformed', found: readNumberish(start) });
    }
    const literal = text.slice(start, j);
    const value = Number(literal);
    if (!Number.isFinite(value)) warn('numberOverflow', start, literal, currentPath());
    else if (integer && j - intStart > 15 && BigInt(literal) !== BigInt(value)) {
      // Only when precision is really lost: 1e16 written out in full is exact.
      warn('unsafeInteger', start, literal, currentPath());
    }
    i = j;
    return value;
  };

  const parseString = (expected: JsonExpectation, path: () => string): string => {
    const start = i;
    i++;
    let out = '';
    let chunkStart = i;
    let sawUnicodeEscape = false;
    for (;;) {
      if (i >= n) {
        fail('unterminatedString', start, expected, { found: '"', stringStartOffset: start });
      }
      const c = text.charCodeAt(i);
      if (c === 34) {
        out += text.slice(chunkStart, i);
        i++;
        break;
      }
      if (c === 92) {
        out += text.slice(chunkStart, i);
        const esc = text.charCodeAt(i + 1);
        switch (esc) {
          case 34:
            out += '"';
            break;
          case 92:
            out += '\\';
            break;
          case 47:
            out += '/';
            break;
          case 98:
            out += '\b';
            break;
          case 102:
            out += '\f';
            break;
          case 110:
            out += '\n';
            break;
          case 114:
            out += '\r';
            break;
          case 116:
            out += '\t';
            break;
          case 117: {
            const hex = text.slice(i + 2, i + 6);
            if (!/^[0-9A-Fa-f]{4}$/.test(hex)) {
              fail('badUnicodeEscape', i, expected, {
                found: text.slice(i, Math.min(n, i + 6)),
                stringStartOffset: start,
              });
            }
            out += String.fromCharCode(parseInt(hex, 16));
            sawUnicodeEscape = true;
            i += 4;
            break;
          }
          default:
            if (i + 1 >= n) {
              fail('unterminatedString', start, expected, {
                found: '"',
                stringStartOffset: start,
              });
            }
            fail('badEscape', i, expected, {
              found: `\\${charAt(i + 1)}`,
              stringStartOffset: start,
            });
        }
        i += 2;
        chunkStart = i;
        continue;
      }
      if (c < 32) {
        fail(c === 10 || c === 13 ? 'newlineInString' : 'controlChar', i, expected, {
          stringStartOffset: start,
        });
      }
      i++;
    }
    if (sawUnicodeEscape && hasLoneSurrogate(out)) {
      warn('loneSurrogate', start, text.slice(start, i), path());
    }
    return out;
  };

  /** Records a finished value in its container, or as the root. */
  const place = (value: unknown) => {
    const frame = top();
    if (!frame) {
      root = value;
      rootDone = true;
      return;
    }
    if (frame.kind === '[') {
      if (keepValue) (frame.value as unknown[]).push(value);
    } else if (keepValue) {
      setKey(frame.value as Record<string, unknown>, frame.pendingKey, value);
    }
    frame.count++;
    frame.state = 'value';
  };

  const countScalar = (type: JsonValueType) => {
    stats.values++;
    if (type === 'string') stats.strings++;
    else if (type === 'number') stats.numbers++;
    else if (type === 'boolean') stats.booleans++;
    else stats.nulls++;
    if (stack.length === 0) stats.root = type;
  };

  /** Parses a value at `i` (a scalar, or the opening of a container). */
  const startValue = () => {
    const expected: JsonExpectation = 'value';
    if (i >= n) diagnose(expected);
    const c = text.charCodeAt(i);
    if (c === 123 || c === 91) {
      const parent = top();
      const kind = c === 123 ? '{' : '[';
      stats.values++;
      if (kind === '{') stats.objects++;
      else stats.arrays++;
      if (stack.length === 0) stats.root = kind === '{' ? 'object' : 'array';
      stack.push({
        kind,
        openOffset: i,
        state: 'start',
        value: keepValue ? (kind === '{' ? {} : []) : null,
        keys: kind === '{' ? new Set() : null,
        pendingKey: '',
        commaOffset: -1,
        count: 0,
        parent,
        keyInParent: parent ? (parent.kind === '[' ? parent.count : parent.pendingKey) : '',
      });
      if (stack.length > stats.maxDepth) stats.maxDepth = stack.length;
      i++;
      return;
    }
    if (c === 34) {
      const value = parseString(expected, currentPath);
      countScalar('string');
      place(value);
      return;
    }
    if (c === 45 || isDigit(c)) {
      const value = parseNumber();
      countScalar('number');
      place(value);
      return;
    }
    for (const [word, value] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const) {
      if (text.startsWith(word, i) && !isWordChar(text.charCodeAt(i + word.length))) {
        i += word.length;
        countScalar(value === null ? 'null' : 'boolean');
        place(value);
        return;
      }
    }
    diagnose(expected);
  };

  const close = (frame: Frame) => {
    stack.pop();
    i++;
    place(frame.value);
  };

  try {
    if (text.charCodeAt(0) === 0xfeff) fail('byteOrderMark', 0, 'value', { found: '﻿' });
    skipWhitespace();
    startValue();
    for (;;) {
      skipWhitespace();
      const frame = top();
      if (!frame) break;
      const expected = expectationHere();
      if (i >= n) diagnose(expected);
      const c = text.charCodeAt(i);
      if (frame.kind === '[') {
        if (frame.state === 'start' && c === 93) {
          close(frame);
        } else if (frame.state === 'value') {
          if (c === 44) {
            frame.commaOffset = i;
            frame.state = 'comma';
            i++;
          } else if (c === 93) close(frame);
          else afterValueProblem(frame, expected);
        } else if (frame.state === 'comma' && c === 93) {
          fail('trailingComma', frame.commaOffset, expected, { found: ',' });
        } else {
          startValue();
        }
        continue;
      }
      // Object.
      if (frame.state === 'start' || frame.state === 'comma') {
        if (c === 125) {
          if (frame.state === 'comma') {
            fail('trailingComma', frame.commaOffset, expected, { found: ',' });
          }
          close(frame);
        } else if (c === 34) {
          const keyOffset = i;
          const key = parseString(expected, () => framePath(frame));
          stats.keys++;
          if (frame.keys?.has(key)) warn('duplicateKey', keyOffset, key, framePath(frame));
          else frame.keys?.add(key);
          frame.pendingKey = key;
          frame.state = 'key';
        } else {
          diagnose(expected);
        }
      } else if (frame.state === 'key') {
        if (c === 58) {
          frame.state = 'colon';
          i++;
        } else {
          fail('missingColon', i, expected);
        }
      } else if (frame.state === 'colon') {
        startValue();
      } else if (c === 44) {
        frame.commaOffset = i;
        frame.state = 'comma';
        i++;
      } else if (c === 125) {
        close(frame);
      } else {
        afterValueProblem(frame, expected);
      }
    }
    skipWhitespace();
    if (i < n) {
      const c = text.charCodeAt(i);
      if (c === 47 && (text.charCodeAt(i + 1) === 47 || text.charCodeAt(i + 1) === 42)) {
        fail('comment', i, 'end', { found: text.slice(i, i + 2) });
      }
      fail('extraContent', i, 'end');
    }
  } catch (caught) {
    if (!(caught instanceof Failure)) throw caught;
    const { offset, openerOffset, openerChar, stringStartOffset, ...rest } = caught.error;
    const error: JsonSyntaxError = { ...rest, at: lines.position(offset) };
    if (openerOffset !== undefined && openerChar) {
      error.opener = { char: openerChar, at: lines.position(openerOffset) };
    }
    if (stringStartOffset !== undefined) error.stringStart = lines.position(stringStartOffset);
    return { ok: false, error, warnings, warningCounts };
  }

  return { ok: true, value: keepValue ? root : undefined, stats, warnings, warningCounts };

  /** After a value inside a container, something other than ',' or the closer followed. */
  function afterValueProblem(frame: Frame, expected: JsonExpectation): never {
    const c = text.charCodeAt(i);
    if (c === 125 || c === 93) return fail('mismatchedBracket', i, expected, { opener: frame });
    if (c === 47 && (text.charCodeAt(i + 1) === 47 || text.charCodeAt(i + 1) === 42)) {
      return fail('comment', i, expected, { found: text.slice(i, i + 2) });
    }
    if (c === 58 && frame.kind === '[') return fail('unexpectedChar', i, expected);
    if (
      c === 34 ||
      c === 39 ||
      c === 123 ||
      c === 91 ||
      c === 45 ||
      isWordChar(c) ||
      SMART_QUOTES.has(charAt(i))
    ) {
      return fail('missingComma', i, expected);
    }
    return fail('unexpectedChar', i, expected);
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let k = 0; k < value.length; k++) {
    const c = value.charCodeAt(k);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = value.charCodeAt(k + 1);
      if (next >= 0xdc00 && next <= 0xdfff) k++;
      else return true;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}
