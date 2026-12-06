import { locate } from '@/engines/json-tree';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

const NON_ASCII = /[\u007f-￿]/g;
const HEX4 = /^[0-9a-fA-F]{4}$/;
export function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0xd800 || code > 0xdfff) continue;
    const next = text.charCodeAt(i + 1);
    if (code > 0xdbff || !(next >= 0xdc00 && next <= 0xdfff)) return true;
    i++;
  }
  return false;
}

/** Writes any text as a JSON string literal. */
export function escapeJsonString(text: string, quotes: boolean, ascii: boolean): string {
  let literal = JSON.stringify(text);
  if (ascii) {
    literal = literal.replace(
      NON_ASCII,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
  }
  return quotes ? literal : literal.slice(1, -1);
}

/**
 * Reads a JSON string literal back into text. The surrounding double quotes
 * are optional; without them, line breaks at either end are ignored.
 */
export function unescapeJsonString(input: string): string {
  const trimmed = input.trim();
  let body: string;
  let offset: number;
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    body = trimmed.slice(1, -1);
    offset = input.indexOf('"') + 1;
  } else {
    body = input.replace(/^[\r\n]+/, '');
    offset = input.length - body.length;
    body = body.replace(/[\r\n]+$/, '');
  }
  const fail = (index: number, reason: string): never => {
    const { line, column } = locate(input, offset + index);
    throw new ToolError(s.notAString, { detail: s.at(line, column, reason) });
  };
  for (let i = 0; i < body.length; i++) {
    const code = body.charCodeAt(i);
    if (code === 34) fail(i, s.strayQuote);
    if (code < 32) fail(i, s.rawControl);
    if (code !== 92) continue;
    const next = body[i + 1];
    if (next === undefined) fail(i, s.trailingBackslash);
    if (next === 'u') {
      if (!HEX4.test(body.slice(i + 2, i + 6))) fail(i, s.badUnicode);
      i += 5;
    } else if (next !== undefined && '"\\/bfnrt'.includes(next)) {
      i += 1;
    } else {
      fail(i, s.badEscape(`\\${String.fromCodePoint(body.codePointAt(i + 1) ?? 0)}`));
    }
  }
  return JSON.parse(`"${body}"`) as string;
}

export type EscapeResult = { output: string; notice?: { tone: 'warn'; text: string } };

export function convert(input: string, options: Options): EscapeResult {
  if (options.direction === 'escape') {
    return { output: escapeJsonString(input, options.quotes, options.ascii) };
  }
  const output = unescapeJsonString(input);
  return hasLoneSurrogate(output)
    ? { output, notice: { tone: 'warn', text: s.loneSurrogate } }
    : { output };
}
