import { writeTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import type { Language, Options } from './options';
import { s } from './strings';

export type Result = { output: string; notice?: { tone: 'info'; text: string } };

/** A backslash escape: a letter (or none, for octal) and its digits. */
function esc(letter: string, digits: string): string {
  return '\\' + letter + digits;
}

function hex(value: number, width: number): string {
  return value.toString(16).padStart(width, '0');
}

function isControl(cp: number): boolean {
  return cp < 0x20 || cp === 0x7f;
}

/** UTF-16 code units of a code point, each as \uXXXX: how Java and JavaScript spell astral characters. */
function utf16Units(cp: number): string {
  if (cp <= 0xffff) return esc('u', hex(cp, 4));
  const offset = cp - 0x10000;
  const high = 0xd800 + (offset >> 10);
  const low = 0xdc00 + (offset & 0x3ff);
  return esc('u', hex(high, 4)) + esc('u', hex(low, 4));
}

// ---------------------------------------------------------------- escaping

const JS_NAMED: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '"': '\\"',
  "'": "\\'",
  '`': '\\`',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '\b': '\\b',
  '\f': '\\f',
  '\v': '\\v',
};

const JAVA_NAMED: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '"': '\\"',
  "'": "\\'",
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '\b': '\\b',
  '\f': '\\f',
};

const CSHARP_NAMED: Readonly<Record<string, string>> = {
  ...JAVA_NAMED,
  '\0': '\\0',
  '\x07': '\\a',
  '\v': '\\v',
};

const PYTHON_NAMED: Readonly<Record<string, string>> = {
  ...JAVA_NAMED,
  '\x07': '\\a',
  '\v': '\\v',
};

const MYSQL_NAMED: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  "'": "\\'",
  '"': '\\"',
  '\0': '\\0',
  '\n': '\\n',
  '\r': '\\r',
  '\x1a': '\\Z',
};

/** JavaScript's syntax characters plus "/", which may all be escaped under every flag. */
const REGEX_SPECIAL = new Set(Array.from('\\^$.*+?()[]{}|/'));

const REGEX_NAMED: Readonly<Record<string, string>> = {
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '\f': '\\f',
  '\v': '\\v',
};

/*
 * Each escaper finds the characters that may need work with one pattern and rewrites only
 * those, so long runs of plain text are copied in one step.
 */
const JS_FIND = /[\\"'`\x00-\x1f\x7f\u2028\u2029\ud800-\udfff]|\$\{/gu;
const JAVA_FIND = /[\\"'\x00-\x1f\x7f\ud800-\udfff]/gu;
const ASCII_JS_FIND = /[^\x20-\x7e]|[\\"'`]|\$\{/gu;
const ASCII_FIND = /[^\x20-\x7e]|[\\"']/gu;
const MYSQL_FIND = /[\\'"\x00\n\r\x1a]/g;
const REGEX_FIND = /[\\^$.*+?()[\]{}|/\x00-\x1f\x7f\u2028\u2029\ud800-\udfff]/gu;

function jsChar(char: string): string {
  // "${" would start a substitution inside a template literal.
  if (char === '${') return '\\${';
  const named = JS_NAMED[char];
  if (named) return named;
  const cp = char.codePointAt(0) ?? 0;
  // \x00 rather than \0, which a following digit would turn into an octal escape.
  if (isControl(cp) || (cp > 0x7e && cp <= 0xff)) return esc('x', hex(cp, 2));
  // Line and paragraph separators end a string in older engines and in JSON-in-script.
  if (cp <= 0xffff) return esc('u', hex(cp, 4));
  return esc('u', '{' + hex(cp, 1) + '}');
}

function escapeJs(text: string, asciiOnly: boolean): string {
  return text.replace(asciiOnly ? ASCII_JS_FIND : JS_FIND, jsChar);
}

function javaChar(char: string): string {
  const named = JAVA_NAMED[char];
  if (named) return named;
  const cp = char.codePointAt(0) ?? 0;
  // Octal, not \u: Java turns \u000a into a real line break before it reads the string.
  if (isControl(cp)) return esc('', cp.toString(8).padStart(3, '0'));
  return utf16Units(cp);
}

function escapeJava(text: string, asciiOnly: boolean): string {
  return text.replace(asciiOnly ? ASCII_FIND : JAVA_FIND, javaChar);
}

function csharpChar(char: string): string {
  const named = CSHARP_NAMED[char];
  if (named) return named;
  const cp = char.codePointAt(0) ?? 0;
  // \u with four digits, not \x, whose length varies and swallows a following hex digit.
  return cp <= 0xffff ? esc('u', hex(cp, 4)) : esc('U', hex(cp, 8));
}

function escapeCsharp(text: string, asciiOnly: boolean): string {
  return text.replace(asciiOnly ? ASCII_FIND : JAVA_FIND, csharpChar);
}

function pythonChar(char: string): string {
  const named = PYTHON_NAMED[char];
  if (named) return named;
  const cp = char.codePointAt(0) ?? 0;
  if (cp <= 0xff) return esc('x', hex(cp, 2));
  if (cp <= 0xffff) return esc('u', hex(cp, 4));
  return esc('U', hex(cp, 8));
}

function escapePython(text: string, asciiOnly: boolean): string {
  return text.replace(asciiOnly ? ASCII_FIND : JAVA_FIND, pythonChar);
}

function escapeMysql(text: string): string {
  return text.replace(MYSQL_FIND, (char) => MYSQL_NAMED[char] ?? char);
}

/** Characters that never need quoting in a POSIX shell word, as Python's shlex.quote decides. */
const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

function escapeShell(text: string, always: boolean): string {
  if (text === '') return "''";
  if (!always && SHELL_SAFE.test(text)) return text;
  return `'${text.replaceAll("'", `'"'"'`)}'`;
}

function regexChar(char: string): string {
  if (REGEX_SPECIAL.has(char)) return '\\' + char;
  const named = REGEX_NAMED[char];
  if (named) return named;
  const cp = char.codePointAt(0) ?? 0;
  return isControl(cp) ? esc('x', hex(cp, 2)) : esc('u', hex(cp, 4));
}

function escapeRegex(text: string): string {
  return text.replace(REGEX_FIND, regexChar);
}

export function escapeString(text: string, options: Options): string {
  const { language, wrap, asciiOnly } = options;
  switch (language) {
    case 'javascript':
      return wrap ? `"${escapeJs(text, asciiOnly)}"` : escapeJs(text, asciiOnly);
    case 'java':
      return wrap ? `"${escapeJava(text, asciiOnly)}"` : escapeJava(text, asciiOnly);
    case 'csharp':
      return wrap ? `"${escapeCsharp(text, asciiOnly)}"` : escapeCsharp(text, asciiOnly);
    case 'python':
      return wrap ? `"${escapePython(text, asciiOnly)}"` : escapePython(text, asciiOnly);
    case 'sql': {
      const body = text.replaceAll("'", "''");
      return wrap ? `'${body}'` : body;
    }
    case 'mysql':
      return wrap ? `'${escapeMysql(text)}'` : escapeMysql(text);
    case 'csv':
      // A lone empty field is written as "" so it survives; without quotes asked for, it stays empty.
      if (text === '' && !wrap) return '';
      return writeTable([[text]], { delimiter: options.delimiter, quoteAll: wrap });
    case 'shell':
      return escapeShell(text, wrap);
    case 'regex':
      return escapeRegex(text);
  }
}

// ---------------------------------------------------------------- unescaping

const HEX = /^[0-9a-fA-F]+$/;

/** Reads `count` hex digits at `at`, or returns undefined if they are not all there. */
function readHex(text: string, at: number, count: number): number | undefined {
  const digits = text.slice(at, at + count);
  return digits.length === count && HEX.test(digits) ? parseInt(digits, 16) : undefined;
}

/** Where the run of text without a backslash that starts at `from` ends. */
function plainRunEnd(text: string, from: number): number {
  const next = text.indexOf('\\', from);
  return next === -1 ? text.length : next;
}

function fromCodePoint(cp: number): string {
  return String.fromCodePoint(cp);
}

type Unquoted = { body: string; offset: number };

/** Removes one pair of matching outer quotes when the text has them. */
function stripQuotes(text: string, quotes: string): Unquoted {
  const first = text.charAt(0);
  if (text.length >= 2 && quotes.includes(first) && text.endsWith(first)) {
    return { body: text.slice(1, -1), offset: 1 };
  }
  return { body: text, offset: 0 };
}

function bad(text: string, start: number, end: number, offset: number): ToolError {
  return new ToolError(s.badEscape(text.slice(start, end), start + 1 + offset));
}

const SIMPLE: Readonly<Record<string, string>> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  v: '\v',
  a: '\x07',
};

function unescapeJs(text: string, offset: number): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char !== '\\') {
      const end = plainRunEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
    const next = text.charAt(i + 1);
    const start = i;
    i += 1;
    if (next !== 'a' && SIMPLE[next] !== undefined) out += SIMPLE[next];
    else if (next === '0' && !/[0-9]/.test(text.charAt(i + 1))) out += '\0';
    else if (/[0-9]/.test(next)) {
      throw new ToolError(s.legacyOctal(text.slice(start, i + 1), start + 1 + offset));
    } else if (next === 'x') {
      const value = readHex(text, i + 1, 2);
      if (value === undefined) throw bad(text, start, i + 3, offset);
      out += fromCodePoint(value);
      i += 2;
    } else if (next === 'u') {
      if (text.charAt(i + 1) === '{') {
        const close = text.indexOf('}', i + 2);
        const digits = close === -1 ? '' : text.slice(i + 2, close);
        const value = HEX.test(digits) ? parseInt(digits, 16) : NaN;
        if (!(value <= 0x10ffff)) throw bad(text, start, close === -1 ? i + 2 : close + 1, offset);
        out += fromCodePoint(value);
        i = close;
      } else {
        const value = readHex(text, i + 1, 4);
        if (value === undefined) throw bad(text, start, i + 5, offset);
        out += String.fromCharCode(value);
        i += 4;
      }
    } else if (next === '\r' && text.charAt(i + 1) === '\n') i += 1;
    else if (next === '\n' || next === '\r' || next === '\u2028' || next === '\u2029') {
      // A backslash before a line break continues the string on the next line.
    } else {
      const cp = text.codePointAt(i) ?? 0;
      out += fromCodePoint(cp);
      if (cp > 0xffff) i += 1;
    }
  }
  return out;
}

/** Java reads \uXXXX before anything else, even where it spells a quote or a backslash. */
function javaUnicodePass(text: string, offset: number): string {
  if (!text.includes('\\u')) return text;
  let out = '';
  let run = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === '\\' && run % 2 === 0 && text.charAt(i + 1) === 'u') {
      let j = i + 1;
      while (text.charAt(j) === 'u') j += 1;
      const value = readHex(text, j, 4);
      if (value === undefined) throw bad(text, i, j + 4, offset);
      out += String.fromCharCode(value);
      i = j + 3;
      run = 0;
      continue;
    }
    run = char === '\\' ? run + 1 : 0;
    out += char;
  }
  return out;
}

function unescapeJava(raw: string, offset: number): string {
  const text = javaUnicodePass(raw, offset);
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char !== '\\') {
      const end = plainRunEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
    const next = text.charAt(i + 1);
    const start = i;
    i += 1;
    if ('ntbfr'.includes(next)) out += SIMPLE[next] ?? '';
    else if (next === 's') out += ' ';
    else if (next === '"' || next === "'" || next === '\\') out += next;
    else if (/[0-7]/.test(next)) {
      // Up to three digits when the first is 0 to 3 (at most \377), otherwise up to two.
      const most = next <= '3' ? 3 : 2;
      let digits = next;
      while (digits.length < most && /[0-7]/.test(text.charAt(i + 1))) {
        i += 1;
        digits += text.charAt(i);
      }
      out += String.fromCharCode(parseInt(digits, 8));
    } else throw bad(text, start, i + 1, offset);
  }
  return out;
}

function unescapeCsharp(text: string, offset: number): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char !== '\\') {
      const end = plainRunEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
    const next = text.charAt(i + 1);
    const start = i;
    i += 1;
    if (SIMPLE[next] !== undefined) out += SIMPLE[next];
    else if (next === '0') out += '\0';
    else if (next === 'e') out += '\x1b';
    else if (next === '"' || next === "'" || next === '\\') out += next;
    else if (next === 'x') {
      let digits = '';
      while (digits.length < 4 && /[0-9a-fA-F]/.test(text.charAt(i + 1))) {
        i += 1;
        digits += text.charAt(i);
      }
      if (digits === '') throw bad(text, start, i + 2, offset);
      out += String.fromCharCode(parseInt(digits, 16));
    } else if (next === 'u') {
      const value = readHex(text, i + 1, 4);
      if (value === undefined) throw bad(text, start, i + 5, offset);
      out += String.fromCharCode(value);
      i += 4;
    } else if (next === 'U') {
      const value = readHex(text, i + 1, 8);
      if (value === undefined || value > 0x10ffff) throw bad(text, start, i + 9, offset);
      out += fromCodePoint(value);
      i += 8;
    } else throw bad(text, start, i + 1, offset);
  }
  return out;
}

function unescapePython(text: string, offset: number): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char !== '\\') {
      const end = plainRunEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
    const next = text.charAt(i + 1);
    const start = i;
    i += 1;
    if (SIMPLE[next] !== undefined) out += SIMPLE[next];
    else if (next === '"' || next === "'" || next === '\\') out += next;
    else if (next === '\n') {
      // Line continuation: the backslash and the line break vanish.
    } else if (next === '\r') {
      if (text.charAt(i + 1) === '\n') i += 1;
    } else if (/[0-7]/.test(next)) {
      let digits = next;
      while (digits.length < 3 && /[0-7]/.test(text.charAt(i + 1))) {
        i += 1;
        digits += text.charAt(i);
      }
      out += fromCodePoint(parseInt(digits, 8));
    } else if (next === 'x' || next === 'u' || next === 'U') {
      const width = next === 'x' ? 2 : next === 'u' ? 4 : 8;
      const value = readHex(text, i + 1, width);
      if (value === undefined || value > 0x10ffff) throw bad(text, start, i + 1 + width, offset);
      out += next === 'u' ? String.fromCharCode(value) : fromCodePoint(value);
      i += width;
    } else if (next === 'N') {
      throw new ToolError(s.namedEscape(start + 1 + offset));
    } else {
      // Python keeps an unknown escape as written, backslash included.
      out += '\\';
      i -= 1;
    }
  }
  return out;
}

const MYSQL_ESCAPES: Readonly<Record<string, string>> = {
  '0': '\0',
  b: '\b',
  n: '\n',
  r: '\r',
  t: '\t',
  Z: '\x1a',
  // MySQL keeps these two escaped, so LIKE patterns can still use them as literals.
  '%': '\\%',
  _: '\\_',
};

function unescapeSqlQuotes(text: string, offset: number, mysql: boolean, quote: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (mysql && char === '\\') {
      if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
      i += 1;
      const next = text.charAt(i);
      out += MYSQL_ESCAPES[next] ?? next;
    } else if (char === quote) {
      if (text.charAt(i + 1) !== quote) throw new ToolError(s.loneQuote(i + 1 + offset));
      out += quote;
      i += 1;
    } else out += char;
  }
  return out;
}

function unescapeCsv(text: string): string {
  if (!text.startsWith('"')) return text;
  if (text.length < 2 || !text.endsWith('"')) throw new ToolError(s.unclosedQuote('"'));
  const body = text.slice(1, -1);
  const quotes = /""|"/g;
  for (let match = quotes.exec(body); match; match = quotes.exec(body)) {
    if (match[0] === '"') throw new ToolError(s.loneQuote(match.index + 2));
  }
  return body.replaceAll('""', '"');
}

/** Splits a POSIX shell command line into words, removing quotes and backslashes only. */
export function shellWords(text: string): string[] {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === ' ' || char === '\t' || char === '\n') {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
      continue;
    }
    if (char === '\\' && text.charAt(i + 1) === '\n') {
      // An escaped line break joins two lines and adds nothing.
      i += 1;
      continue;
    }
    inWord = true;
    if (char === "'") {
      const close = text.indexOf("'", i + 1);
      if (close === -1) throw new ToolError(s.unclosedQuote("'"));
      word += text.slice(i + 1, close);
      i = close;
    } else if (char === '"') {
      let closed = false;
      for (i += 1; i < text.length; i += 1) {
        const inner = text.charAt(i);
        if (inner === '"') {
          closed = true;
          break;
        }
        if (inner === '\\' && '$`"\\\n'.includes(text.charAt(i + 1)) && i + 1 < text.length) {
          i += 1;
          if (text.charAt(i) !== '\n') word += text.charAt(i);
        } else word += inner;
      }
      if (!closed) throw new ToolError(s.unclosedQuote('"'));
    } else if (char === '\\') {
      if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
      i += 1;
      word += text.charAt(i);
    } else word += char;
  }
  if (inWord) words.push(word);
  return words;
}

const REGEX_NOT_LITERAL = new Set(Array.from('dDwWsSbBkpPc123456789'));

function unescapeRegex(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char !== '\\') {
      const end = plainRunEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (i + 1 >= text.length) throw new ToolError(s.loneBackslash);
    const next = text.charAt(i + 1);
    const start = i;
    i += 1;
    if (next !== 'a' && next !== 'b' && SIMPLE[next] !== undefined) out += SIMPLE[next];
    else if (next === '0' && !/[0-9]/.test(text.charAt(i + 1))) out += '\0';
    else if (REGEX_NOT_LITERAL.has(next) || next === '0') {
      throw new ToolError(s.notLiteral(text.slice(start, i + 1), start + 1));
    } else if (next === 'x') {
      const value = readHex(text, i + 1, 2);
      if (value === undefined) throw bad(text, start, i + 3, 0);
      out += fromCodePoint(value);
      i += 2;
    } else if (next === 'u') {
      if (text.charAt(i + 1) === '{') {
        const close = text.indexOf('}', i + 2);
        const digits = close === -1 ? '' : text.slice(i + 2, close);
        const value = HEX.test(digits) ? parseInt(digits, 16) : NaN;
        if (!(value <= 0x10ffff)) throw bad(text, start, close === -1 ? i + 2 : close + 1, 0);
        out += fromCodePoint(value);
        i = close;
      } else {
        const value = readHex(text, i + 1, 4);
        if (value === undefined) throw bad(text, start, i + 5, 0);
        out += String.fromCharCode(value);
        i += 4;
      }
    } else if (/[A-Za-z]/.test(next)) throw bad(text, start, i + 1, 0);
    else {
      const cp = text.codePointAt(i) ?? 0;
      out += fromCodePoint(cp);
      if (cp > 0xffff) i += 1;
    }
  }
  return out;
}

/** Outer quotes each language's literals use, removed before reading the escapes. */
const QUOTES: Readonly<Partial<Record<Language, string>>> = {
  javascript: '"\'`',
  java: '"',
  csharp: '"',
  python: '"\'',
  sql: "'",
  mysql: '\'"',
};

export function unescapeString(text: string, language: Language): Result {
  if (language === 'shell') {
    const words = shellWords(text);
    if (words.length <= 1) return { output: words[0] ?? '' };
    return { output: words.join('\n'), notice: { tone: 'info', text: s.words(words.length) } };
  }
  if (language === 'csv') return { output: unescapeCsv(text) };
  if (language === 'regex') return { output: unescapeRegex(text) };
  if (language === 'csharp' && text.startsWith('@"') && text.endsWith('"') && text.length >= 3) {
    // A verbatim string: no escapes, a quote is written twice.
    const body = text.slice(2, -1);
    for (let i = 0; i < body.length; i += 1) {
      if (body.charAt(i) !== '"') continue;
      if (body.charAt(i + 1) !== '"') throw new ToolError(s.loneQuote(i + 3));
      i += 1;
    }
    return { output: body.replaceAll('""', '"') };
  }
  const { body, offset } = stripQuotes(text, QUOTES[language] ?? '');
  switch (language) {
    case 'javascript':
      return { output: unescapeJs(body, offset) };
    case 'java':
      return { output: unescapeJava(body, offset) };
    case 'csharp':
      return { output: unescapeCsharp(body, offset) };
    case 'python':
      return { output: unescapePython(body, offset) };
    case 'sql':
      try {
        return { output: unescapeSqlQuotes(body, offset, false, "'") };
      } catch (error) {
        // Escaped text that starts and ends with a quote, such as ''a'', is not a quoted literal.
        if (offset === 0 || !(error instanceof ToolError)) throw error;
        try {
          return { output: unescapeSqlQuotes(text, 0, false, "'") };
        } catch {
          throw error;
        }
      }
    case 'mysql':
      return {
        output: unescapeSqlQuotes(body, offset, true, offset ? text.charAt(0) : "'"),
      };
  }
}

export function transform(text: string, options: Options): Result {
  if (options.direction === 'escape') return { output: escapeString(text, options) };
  return unescapeString(text, options.language);
}
