import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/string-escaper', {
  direction: 'Direction',
  escape: 'Escape',
  unescape: 'Unescape',
  language: 'For',
  javascript: 'JavaScript / TypeScript string',
  java: 'Java string',
  csharp: 'C# string',
  python: 'Python string',
  sql: 'SQL string (standard)',
  mysql: 'MySQL string',
  csv: 'CSV field',
  shell: 'Shell argument (POSIX)',
  regex: 'Regular expression (JavaScript)',
  wrap: 'Add quotes',
  wrapHelp: 'Surround the result with the quotes the language uses, ready to paste as a literal.',
  asciiOnly: 'Escape non-ASCII characters',
  asciiOnlyHelp: 'Write accents, emoji and other non-ASCII characters as escape codes.',
  delimiter: 'Delimiter',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste the text to escape, or an escaped string to read back…',
  outputLabel: 'Result',
  sample: 'She said "it\'s done" — C:\\temp\\new\tcolumn 2\nsecond line ✓',
  loneBackslash: 'The text ends with a backslash that starts no escape.',
  badEscape: (sequence: string, position: number) =>
    `“${sequence}” at character ${position} is not a valid escape sequence in this language.`,
  legacyOctal: (sequence: string, position: number) =>
    `“${sequence}” at character ${position} is an old octal escape, which modern JavaScript rejects in strict code.`,
  namedEscape: (position: number) =>
    `The \\N{…} escape at character ${position} names a Unicode character; this tool cannot look names up. Replace it with the character itself.`,
  notLiteral: (sequence: string, position: number) =>
    `“${sequence}” at character ${position} matches a class of characters or a position, so it has no single literal value.`,
  loneQuote: (position: number) =>
    `The quote at character ${position} is not doubled. Inside a quoted value every quote must be written twice.`,
  unclosedQuote: (quote: string) => `A ${quote} quote is opened and never closed.`,
  words: (count: number) =>
    `${pluralize(count, 'shell word')}, one per line. Quotes and backslashes were removed; nothing was expanded.`,
});
