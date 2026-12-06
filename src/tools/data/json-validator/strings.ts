import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-validator', {
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste JSON here, or drop a .json file',
  resultTitle: 'Result',
  emptyHint: 'Paste or drop JSON to check it. Problems are shown with their line and column.',
  dropFile: 'Drop a JSON file',
  checking: 'Checking…',
  sample: `{
  "service": "orders-api",
  "version": "2.4.1",
  "port": 8080,
  "database": {
    "host": "db.internal",
    "pool": { "min": 2, "max": 20 }
  },
  "features": ["audit-log", "rate-limit", "webhooks",],
  "retry": { "attempts": 3, "backoffMs": 250 }
}`,

  valid: 'Valid JSON.',
  validWithWarnings: (count: number) =>
    `Valid JSON, with ${pluralize(count, 'warning')} worth a look.`,
  invalid: (line: number, column: number) =>
    `Not valid JSON. The first problem is at line ${line}, column ${column}.`,

  problem: 'Problem',
  where: 'Where',
  hint: 'How to fix it',
  opened: 'Opened at',
  stringStarted: 'String starts at',
  lineColumn: (line: number, column: number) => `Line ${line}, column ${column}`,
  excerptTitle: (line: number) => `Line ${line}`,
  endOfInput: '⟨end of input⟩',
  ellipsis: '…',
  onlyFirstError:
    'Only the first syntax error is reported: anything after it cannot be read reliably until it is fixed.',

  rootType: 'Top level',
  values: 'Values',
  keys: 'Keys',
  depth: 'Deepest nesting',
  size: 'Size',
  lines: 'Lines',
  breakdown: 'Breakdown',
  objects: 'Objects',
  arrays: 'Arrays',
  strings: 'Strings',
  numbers: 'Numbers',
  booleans: 'True or false',
  nulls: 'Null',
  typeObject: 'Object',
  typeArray: 'Array',
  typeString: 'String',
  typeNumber: 'Number',
  typeBoolean: 'True or false',
  typeNull: 'Null',
  levels: (count: number) => pluralize(count, 'level'),

  warningsTitle: 'Warnings',
  colLine: 'Line',
  colColumn: 'Column',
  colPath: 'Path',
  colWarning: 'Warning',
  warningsCapped: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} warnings.`,
  warnDuplicateKey: (key: string) =>
    `Key “${key}” appears more than once in this object. Most parsers keep only the last value; some keep the first or reject the document.`,
  warnUnsafeInteger: (text: string) =>
    `${text} is too large to be stored exactly as a JavaScript number; it would be read as a nearby value. Send it as a string if every digit matters.`,
  warnNumberOverflow: (text: string) =>
    `${text} is beyond the range of a double-precision number and would be read as infinity.`,
  warnLoneSurrogate: (text: string) =>
    `${text} contains half of a surrogate pair. It cannot be encoded as UTF-8 and some systems will reject or alter it.`,
  warningsBeforeError: (count: number) =>
    count === 1
      ? 'One warning was found before the error. Check again once it is fixed.'
      : `${count} warnings were found before the error. Check again once it is fixed.`,

  // What went wrong, one per error code.
  pEmpty: 'There is nothing to check: the input is blank.',
  pByteOrderMark: 'The text starts with an invisible byte order mark (U+FEFF).',
  pUnexpectedEnd: 'The JSON ends too early.',
  pUnexpectedChar: (found: string) => `Unexpected character “${found}”.`,
  pTrailingComma: 'There is a comma after the last item.',
  pMissingComma: (found: string) => `A comma is missing before “${found}”.`,
  pMissingColon: (found: string) => `Expected a colon after the key, found “${found}”.`,
  pMissingValue: (found: string) => `A value is missing before “${found}”.`,
  pMissingKey: (found: string) => `A key is missing before “${found}”.`,
  pMismatchedBracket: (found: string, opener: string) =>
    `“${found}” closes a bracket that was opened with “${opener}”.`,
  pSingleQuote: 'Single quotes are used where JSON requires double quotes.',
  pSmartQuote: (found: string) =>
    `Curly quote “${found}” used where a straight double quote (") is needed.`,
  pUnquotedKey: (found: string) => `The key ${found} is not in double quotes.`,
  pUnquotedString: (found: string) =>
    `${found} is not a JSON value. Text must be in double quotes.`,
  pComment: 'JSON does not allow comments.',
  pNonJsonLiteral: (found: string) => `${found} is not allowed in JSON.`,
  pWrongCaseLiteral: (found: string) => `${found} is not a JSON value.`,
  pBadNumber: (found: string) => `${found} is not a valid JSON number.`,
  pControlChar: 'A string contains a raw control character, such as a tab.',
  pNewlineInString: 'A string runs onto the next line.',
  pBadEscape: (found: string) => `${found} is not a valid escape sequence.`,
  pBadUnicodeEscape: (found: string) => `${found} is not a valid \\u escape.`,
  pUnterminatedString: 'A string is never closed.',
  pExtraContent: (found: string) =>
    `There is more text after the end of the JSON, starting with “${found}”.`,

  // How to fix it.
  hEmpty: 'Paste a JSON document, such as {"name": "value"}.',
  hByteOrderMark:
    'Save the file as UTF-8 without a BOM, or delete the first character. JSON must not start with one.',
  hUnexpectedEnd:
    'Close every bracket that is still open, and check that the text was not cut off.',
  hUnexpectedEndWithOpener: (opener: string, closer: string, line: number, column: number) =>
    `The “${opener}” at line ${line}, column ${column} is never closed. Add “${closer}” where it should end.`,
  hUnexpectedChar: 'Remove the character, or check the text just before it.',
  hTrailingComma: 'Delete the comma. JSON allows a comma only between two items.',
  hMissingComma: 'Put a comma between the two items.',
  hMissingColon: 'Every key must be followed by a colon and then its value: "key": value.',
  hMissingValue: 'Add the value, or remove the extra comma.',
  hMissingKey: 'Add a quoted key, or remove the extra comma.',
  hMismatchedBracket: (opener: string, closer: string, line: number, column: number) =>
    `The “${opener}” at line ${line}, column ${column} must be closed with “${closer}” first.`,
  hSingleQuote: 'Replace the single quotes around keys and strings with double quotes (").',
  hSmartQuote:
    'Text copied from a word processor often has curly quotes. Replace them with straight double quotes (").',
  hUnquotedKey: 'Put the key in double quotes, for example "name": value.',
  hUnquotedString:
    'Wrap text in double quotes. The only bare words JSON allows are true, false and null.',
  hComment:
    'Delete the comment. If the file is meant for a tool that reads JSONC or JSON5, that tool may accept it.',
  hNonJsonLiteral: 'Use null, or a string such as "NaN", depending on what the reader expects.',
  hWrongCaseLiteral: 'Write true, false and null in lower case.',
  hLeadingZero:
    'Remove the leading zero, or put the value in quotes if it is a code such as a postcode.',
  hMissingDigits:
    'Add digits where they are missing: a decimal point and an exponent each need at least one.',
  hPlusSign: 'Remove the plus sign. JSON numbers may only start with a minus sign.',
  hLeadingDot: 'Add a zero before the decimal point: 0.5, not .5.',
  hHex: 'Write the number in decimal, or put it in quotes as a string.',
  hMalformed: 'Check the number for a stray character or a second decimal point.',
  hControlChar: 'Write the character as an escape: \\t for a tab, \\n for a line break.',
  hNewlineInString:
    'Close the string with " on the same line, or write the line break as \\n inside it.',
  hBadEscape:
    'The only escapes are \\" \\\\ \\/ \\b \\f \\n \\r \\t and \\u followed by four hex digits. Write a literal backslash as \\\\.',
  hBadUnicodeEscape: 'A \\u escape needs exactly four hexadecimal digits, such as \\u00e9.',
  hUnterminatedString: 'Add the closing double quote.',
  hExtraContent:
    'A JSON document holds exactly one value. Wrap several values in an array, or remove what follows. One value per line is JSON Lines, a different format.',
});
