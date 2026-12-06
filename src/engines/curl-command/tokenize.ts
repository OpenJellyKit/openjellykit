import { ToolError } from '@/lib/errors';
import { MAX_WORDS } from './model';
import { s } from './strings';

const SPACE = new Set([' ', '\t', '\n', '\r']);
const OPERATORS = new Set(['|', ';', '&', '<', '>']);
const DOUBLE_QUOTE_ESCAPES = new Set(['"', '\\', '$', '`']);

const SIMPLE_ANSI: Record<string, number> = {
  a: 0x07,
  b: 0x08,
  e: 0x1b,
  E: 0x1b,
  f: 0x0c,
  n: 0x0a,
  r: 0x0d,
  t: 0x09,
  v: 0x0b,
  '\\': 0x5c,
  "'": 0x27,
  '"': 0x22,
  '?': 0x3f,
};

const encoder = new TextEncoder();

function readDigits(text: string, from: number, max: number, pattern: RegExp): string {
  let digits = '';
  while (digits.length < max && pattern.test(text[from + digits.length] ?? '')) {
    digits += text[from + digits.length];
  }
  return digits;
}

/**
 * Bash's $'…' quoting. \x and octal escapes are bytes (so \xc3\xa9 is "é"),
 * \u and \U are code points; the bytes are read back as UTF-8.
 */
function readAnsiC(text: string, start: number): { value: string; end: number } {
  const bytes: number[] = [];
  let index = start;
  while (index < text.length) {
    const char = text[index] as string;
    if (char === "'") {
      return { value: new TextDecoder().decode(new Uint8Array(bytes)), end: index + 1 };
    }
    if (char !== '\\') {
      const codePoint = text.codePointAt(index) as number;
      const width = codePoint > 0xffff ? 2 : 1;
      bytes.push(...encoder.encode(text.slice(index, index + width)));
      index += width;
      continue;
    }
    const next = text[index + 1] ?? '';
    const simple = SIMPLE_ANSI[next];
    if (simple !== undefined) {
      bytes.push(simple);
      index += 2;
    } else if (next === 'x') {
      const hex = readDigits(text, index + 2, 2, /[0-9a-fA-F]/);
      if (hex) bytes.push(parseInt(hex, 16));
      else bytes.push(0x5c, 0x78);
      index += 2 + hex.length;
    } else if (next === 'u' || next === 'U') {
      const hex = readDigits(text, index + 2, next === 'u' ? 4 : 8, /[0-9a-fA-F]/);
      const codePoint = hex ? parseInt(hex, 16) : NaN;
      if (codePoint <= 0x10ffff) bytes.push(...encoder.encode(String.fromCodePoint(codePoint)));
      else bytes.push(0x5c, next.charCodeAt(0));
      index += 2 + hex.length;
    } else if (/[0-7]/.test(next)) {
      const octal = readDigits(text, index + 1, 3, /[0-7]/);
      bytes.push(parseInt(octal, 8) & 0xff);
      index += 1 + octal.length;
    } else if (next === 'c' && index + 2 < text.length) {
      bytes.push((text.charCodeAt(index + 2) & 0x1f) as number);
      index += 3;
    } else {
      bytes.push(0x5c);
      index += 1;
    }
  }
  throw new ToolError(s.unclosedSingle);
}

/**
 * Splits a POSIX shell command line into words the way bash would, without
 * expanding anything: $VAR stays as written. Stops at the first unquoted
 * operator (| ; & < >), because what follows is another command.
 */
export function splitCommand(text: string): { words: string[]; truncated: boolean } {
  const words: string[] = [];
  let current = '';
  let inWord = false;
  let index = 0;

  const push = () => {
    if (!inWord) return;
    if (words.length >= MAX_WORDS) throw new ToolError(s.tooLong);
    words.push(current);
    current = '';
    inWord = false;
  };

  while (index < text.length) {
    const char = text[index] as string;
    if (SPACE.has(char)) {
      push();
      index += 1;
    } else if (char === '\\') {
      const next = text[index + 1];
      if (next === '\n') index += 2;
      else if (next === '\r' && text[index + 2] === '\n') index += 3;
      else if (next === undefined) index += 1;
      else {
        const width = (text.codePointAt(index + 1) as number) > 0xffff ? 2 : 1;
        current += text.slice(index + 1, index + 1 + width);
        inWord = true;
        index += 1 + width;
      }
    } else if (char === "'") {
      const end = text.indexOf("'", index + 1);
      if (end === -1) throw new ToolError(s.unclosedSingle);
      current += text.slice(index + 1, end);
      inWord = true;
      index = end + 1;
    } else if (char === '$' && text[index + 1] === "'") {
      const { value, end } = readAnsiC(text, index + 2);
      current += value;
      inWord = true;
      index = end;
    } else if (char === '"') {
      let cursor = index + 1;
      for (;;) {
        if (cursor >= text.length) throw new ToolError(s.unclosedDouble);
        const inner = text[cursor] as string;
        if (inner === '"') break;
        const next = text[cursor + 1] ?? '';
        if (inner === '\\' && next === '\n') cursor += 2;
        else if (inner === '\\' && DOUBLE_QUOTE_ESCAPES.has(next)) {
          current += next;
          cursor += 2;
        } else {
          current += inner;
          cursor += 1;
        }
      }
      inWord = true;
      index = cursor + 1;
    } else if (char === '#' && !inWord) {
      const end = text.indexOf('\n', index);
      index = end === -1 ? text.length : end;
    } else if (OPERATORS.has(char)) {
      const redirect = char === '<' || char === '>';
      // The 2 of 2>/dev/null is part of the redirect, not an argument.
      if (redirect && inWord && /^\d+$/.test(current)) {
        current = '';
        inWord = false;
      }
      push();
      return { words, truncated: !redirect && text.slice(index + 1).trim() !== '' };
    } else {
      current += char;
      inWord = true;
      index += 1;
    }
  }
  push();
  return { words, truncated: false };
}
