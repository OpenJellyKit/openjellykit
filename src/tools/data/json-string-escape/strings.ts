import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-string-escape', {
  direction: 'Direction',
  escape: 'Text to JSON string',
  unescape: 'JSON string to text',
  quotes: 'Wrap in double quotes',
  ascii: 'Escape non-ASCII characters',
  asciiHelp:
    'Writes é as \\u00e9 and emoji as two \\u escapes, for systems that accept only ASCII.',
  inputLabel: 'Input',
  inputPlaceholder:
    'Text to turn into a JSON string, or a JSON string (with or without its quotes) to turn back into text',
  outputLabel: 'Result',
  notAString: 'That is not a valid JSON string.',
  at: (line: number, column: number, reason: string) => `Line ${line}, column ${column}: ${reason}`,
  strayQuote: 'a double quote inside the string must be written as \\"',
  rawControl:
    'a line break, tab or other control character must be escaped, for example as \\n or \\t',
  badEscape: (sequence: string) =>
    `"${sequence}" is not an escape JSON knows; a backslash on its own is written \\\\`,
  badUnicode: 'a \\u escape needs exactly four hexadecimal digits',
  trailingBackslash: 'the string ends with a lone backslash',
  loneSurrogate:
    'The text contains half of an emoji or other character outside the Basic Multilingual Plane (a lone surrogate). It was kept as it is.',
  sample:
    'Ana wrote: \\"Shipped!\\" \\u2014 see C:\\\\builds\\\\v2\\nNext: caf\\u00e9 \\ud83c\\udf89',
});
