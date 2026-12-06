import { code } from '@/lib/strings';
import type { Options } from './options';

/** JavaScript's syntax characters plus "/", the only ones it lets you escape under the u flag. */
const JS_SPECIAL = new Set(Array.from('\\^$.*+?()[]{}|/'));

/** Every engine but JavaScript reads a backslash before any ASCII punctuation as that character. */
const ASCII_PUNCTUATION = new Set(Array.from('!"#$%&\'()*+,-./:;<=>?@[\\]^`{|}~'));

const NAMED_CONTROLS: ReadonlyMap<string, string> = new Map([
  ['\n', '\\n'],
  ['\r', '\\r'],
  ['\t', '\\t'],
  ['\f', '\\f'],
]);

function hexEscape(char: string): string {
  return '\\x' + code`${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(2, '0')}`;
}

/** Escapes one string so the chosen engine matches it literally. */
export function escapeLiteral(text: string, flavor: Options['flavor']): string {
  const special = flavor === 'js' ? JS_SPECIAL : ASCII_PUNCTUATION;
  let out = '';
  for (const char of text) {
    if (special.has(char)) out += `\\${char}`;
    else if (NAMED_CONTROLS.has(char)) out += NAMED_CONTROLS.get(char);
    else if (char < ' ' || char === '\x7f') out += hexEscape(char);
    // Line separators would end a JavaScript regex literal or string.
    else if (flavor === 'js' && (char === '\u2028' || char === '\u2029')) {
      out += '\\u' + (char.codePointAt(0) ?? 0).toString(16);
    } else out += char;
  }
  return out;
}

/** One alternative per distinct non-empty line, longest first so a longer line wins over its prefix. */
export function alternatives(text: string, flavor: Options['flavor']): string {
  const lines = [...new Set(text.split(/\r?\n/))].filter((line) => line !== '');
  if (lines.length === 0) return '';
  const sorted = lines
    .map((line, order) => ({ line, order, length: Array.from(line).length }))
    .sort((a, b) => b.length - a.length || a.order - b.order)
    .map(({ line }) => escapeLiteral(line, flavor));
  return `(?:${sorted.join('|')})`;
}

export function escapeRegex(text: string, options: Options): string {
  const pattern = options.perLine
    ? alternatives(text, options.flavor)
    : escapeLiteral(text, options.flavor);
  if (options.flavor !== 'js' || options.form === 'pattern') return pattern;
  if (options.form === 'literal') return pattern === '' ? code`/(?:)/` : `/${pattern}/`;
  return JSON.stringify(pattern);
}
