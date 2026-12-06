import type { Options } from './options';
import { s } from './strings';

export type { Options };

export type Style = Options['style'];

export type EscapeResult = { output: string; note?: string; tone?: 'warn' | 'info' };

const REPLACEMENT = '�';
const MAX_CODE_POINT = 0x10ffff;

function escapeCharacterOf(style: Style): string {
  return style === 'htmlDec' || style === 'htmlHex' ? '&' : '\\';
}

function needsEscape(codePoint: number, style: Style, scope: Options['scope']): boolean {
  if (scope === 'all') return true;
  if (codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d) return false;
  if (codePoint < 0x20 || codePoint > 0x7e) return true;
  return String.fromCharCode(codePoint) === escapeCharacterOf(style);
}

function hex(value: number, uppercase: boolean, width = 1): string {
  const digits = value.toString(16).padStart(width, '0');
  return uppercase ? digits.toUpperCase() : digits;
}

const CSS_NEEDS_SPACE = /[0-9a-fA-F \t\n\r\f]/;

export function escapeText(text: string, options: Options): string {
  const { style, scope, uppercase } = options;
  const characters = Array.from(text);
  const parts: string[] = [];
  characters.forEach((character, index) => {
    const codePoint = character.codePointAt(0) ?? 0;
    if (!needsEscape(codePoint, style, scope)) {
      parts.push(character);
      return;
    }
    switch (style) {
      case 'js':
        for (let unit = 0; unit < character.length; unit += 1) {
          parts.push(`\\u${hex(character.charCodeAt(unit), uppercase, 4)}`);
        }
        return;
      case 'es6':
        parts.push(`\\u{${hex(codePoint, uppercase)}}`);
        return;
      case 'htmlDec':
        parts.push(`&#${codePoint};`);
        return;
      case 'htmlHex':
        parts.push(`&#x${hex(codePoint, uppercase)};`);
        return;
      case 'css': {
        // A CSS hex escape runs on until a non-hex character; a space ends it explicitly.
        const next = characters[index + 1];
        const nextIsLiteral =
          next !== undefined && !needsEscape(next.codePointAt(0) ?? 0, style, scope);
        const space = nextIsLiteral && CSS_NEEDS_SPACE.test(next) ? ' ' : '';
        parts.push(`\\${hex(codePoint, uppercase)}${space}`);
      }
    }
  });
  return parts.join('');
}

const JS_ESCAPE = /\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g;
const HTML_ESCAPE = /&#(?:[xX]([0-9a-fA-F]+)|([0-9]+));?/g;
const CSS_ESCAPE = /\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([^]))/g;

// HTML and CSS turn a zero into U+FFFD; JavaScript allows \u{0} as a real NUL.
function fromValue(
  digits: string,
  radix: number,
  counter: { invalid: number },
  allowZero = false,
): string {
  const significant = digits.replace(/^0+(?=.)/, '');
  const value = significant.length > 8 ? Infinity : Number.parseInt(significant, radix);
  if (
    (value === 0 && !allowZero) ||
    value > MAX_CODE_POINT ||
    (value >= 0xd800 && value <= 0xdfff)
  ) {
    counter.invalid += 1;
    return REPLACEMENT;
  }
  return String.fromCodePoint(value);
}

/** Replaces surrogate code units that are not part of a pair, and counts them. */
function repairSurrogates(text: string, counter: { invalid: number }): string {
  let output = '';
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(at + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        output += text.slice(at, at + 2);
        at += 1;
        continue;
      }
    }
    if (unit >= 0xd800 && unit <= 0xdfff) {
      counter.invalid += 1;
      output += REPLACEMENT;
      continue;
    }
    output += text[at] ?? '';
  }
  return output;
}

export function unescapeText(text: string, style: Style): EscapeResult {
  const counter = { invalid: 0 };
  let found = 0;
  let output: string;
  if (style === 'js' || style === 'es6') {
    output = text.replace(JS_ESCAPE, (_match, braced?: string, unit?: string) => {
      found += 1;
      if (braced !== undefined) return fromValue(braced, 16, counter, true);
      // A single UTF-16 unit: pairs of surrogates join up once they sit side by side.
      return String.fromCharCode(Number.parseInt(unit ?? '0', 16));
    });
    output = repairSurrogates(output, counter);
  } else if (style === 'css') {
    output = text.replace(
      CSS_ESCAPE,
      (_match, digits?: string, newline?: string, other?: string) => {
        found += 1;
        if (digits !== undefined) return fromValue(digits, 16, counter);
        if (newline !== undefined) return '';
        return other ?? '';
      },
    );
  } else {
    output = text.replace(HTML_ESCAPE, (_match, hexDigits?: string, decimal?: string) => {
      found += 1;
      return hexDigits !== undefined
        ? fromValue(hexDigits, 16, counter)
        : fromValue(decimal ?? '0', 10, counter);
    });
  }
  if (counter.invalid > 0) return { output, note: s.invalid(counter.invalid), tone: 'warn' };
  if (found === 0 && text.trim() !== '') return { output, note: s.nothingFound, tone: 'info' };
  return { output };
}

export function convertEscapes(input: string, options: Options): EscapeResult {
  return options.mode === 'encode'
    ? { output: escapeText(input, options) }
    : unescapeText(input, options.style);
}
