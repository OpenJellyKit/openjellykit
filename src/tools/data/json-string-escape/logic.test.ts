import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convert, escapeJsonString, hasLoneSurrogate, unescapeJsonString } from './logic';
import { s } from './strings';

function errorOf(input: string): ToolError {
  try {
    unescapeJsonString(input);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('escapeJsonString', () => {
  it('escapes quotes, backslashes and control characters', () => {
    expect(escapeJsonString('She said "hi"\n\tC:\\x\u0001', true, false)).toBe(
      '"She said \\"hi\\"\\n\\tC:\\\\x\\u0001"',
    );
  });

  it('leaves Unicode alone unless asked for ASCII', () => {
    expect(escapeJsonString('café 🎉 日本', true, false)).toBe('"café 🎉 日本"');
    expect(escapeJsonString('café 🎉 日本', true, true)).toBe(
      '"caf\\u00e9 \\ud83c\\udf89 \\u65e5\\u672c"',
    );
  });

  it('can leave out the quotes', () => {
    expect(escapeJsonString('a"b', false, false)).toBe('a\\"b');
    expect(escapeJsonString('', false, false)).toBe('');
    expect(escapeJsonString('', true, false)).toBe('""');
  });

  it('escapes lone surrogates so the result is valid UTF-8 JSON', () => {
    expect(escapeJsonString('\ud800x', true, false)).toBe('"\\ud800x"');
  });
});

describe('unescapeJsonString', () => {
  it('reads a literal with or without quotes', () => {
    expect(unescapeJsonString('"a\\nb"')).toBe('a\nb');
    expect(unescapeJsonString('  "a\\nb"  \n')).toBe('a\nb');
    expect(unescapeJsonString('a\\nb\n')).toBe('a\nb');
    expect(unescapeJsonString('""')).toBe('');
    expect(unescapeJsonString('caf\\u00e9 \\ud83c\\udf89 \\/ \\b\\f\\r')).toBe('café 🎉 / \b\f\r');
  });

  it('decodes the sample', () => {
    expect(unescapeJsonString(s.sample)).toBe(
      'Ana wrote: "Shipped!" — see C:\\builds\\v2\nNext: café 🎉',
    );
  });

  it('round-trips any text, including large and hostile text', () => {
    const texts = [
      '',
      ' leading and trailing ',
      '"quoted"',
      '\\',
      '\u0000\u001f\u007f\u2028\u2029',
      '😀👍🏽 עברית العربية',
      'x'.repeat(1_000_000) + '\n"',
    ];
    for (const text of texts) {
      for (const quotes of [true, false]) {
        for (const ascii of [true, false]) {
          expect(unescapeJsonString(escapeJsonString(text, quotes, ascii))).toBe(text);
        }
      }
    }
  });

  it.each([
    ['say "hi"', 'Line 1, column 5: a double quote inside the string must be written as \\"'],
    [
      '"a\tb"',
      'Line 1, column 3: a line break, tab or other control character must be escaped, for example as \\n or \\t',
    ],
    [
      'ab\ncd',
      'Line 1, column 3: a line break, tab or other control character must be escaped, for example as \\n or \\t',
    ],
    [
      'C:\\Users',
      'Line 1, column 3: "\\U" is not an escape JSON knows; a backslash on its own is written \\\\',
    ],
    [
      'é\\x',
      'Line 1, column 2: "\\x" is not an escape JSON knows; a backslash on its own is written \\\\',
    ],
    ['\\u12g4', 'Line 1, column 1: a \\u escape needs exactly four hexadecimal digits'],
    ['"abc\\"', 'Line 1, column 5: the string ends with a lone backslash'],
    ['  "x"y"', 'Line 1, column 5: a double quote inside the string must be written as \\"'],
  ])('rejects %j', (input, detail) => {
    const error = errorOf(input);
    expect(error.message).toBe('That is not a valid JSON string.');
    expect(error.detail).toBe(detail);
  });
});

describe('convert', () => {
  it('follows the direction and warns about lone surrogates', () => {
    expect(convert('a"b', { direction: 'escape', quotes: true, ascii: false })).toEqual({
      output: '"a\\"b"',
    });
    expect(convert('"\\ud800"', { direction: 'unescape', quotes: true, ascii: false })).toEqual({
      output: '\ud800',
      notice: { tone: 'warn', text: s.loneSurrogate },
    });
  });

  it('detects lone surrogates', () => {
    expect(hasLoneSurrogate('😀')).toBe(false);
    expect(hasLoneSurrogate('\udc00')).toBe(true);
    expect(hasLoneSurrogate('a\ud83d')).toBe(true);
  });
});
