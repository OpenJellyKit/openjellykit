import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/json-formatter', {
  indent: 'Indent',
  n2Spaces: '2 spaces',
  n4Spaces: '4 spaces',
  tabs: 'Tabs',
  minify: 'Minify',
  sortKeys: 'Sort keys',
  pasteJsonHereOr: 'Paste JSON here, or drop a .json file',
  result: 'Result',
  aLineBreak: 'a line break',
  isNotAValidEscape: (value: string) => `"\\${value}" is not a valid escape sequence`,
  aStringCannotContain: 'a string cannot contain a raw control character',
  thisStringIsNeverClosed: 'this string is never closed',
  thisIsNotAValid: 'this is not a valid number',
  numbersCannotHaveLeadingZeros: 'numbers cannot have leading zeros',
  theDocumentEndsBefore: 'the document ends before it is complete',
  expectedAPropertyName: (text: string) =>
    `expected a property name in double quotes, found ${text}`,
  expectedAfterThePropertyName: (text: string) =>
    `expected ":" after the property name, found ${text}`,
  expectedOrAfterTheValue: (text: string) => `expected "," or "}" after the value, found ${text}`,
  expectedOrAfterTheItem: (text: string) => `expected "," or "]" after the item, found ${text}`,
  stringsMustUseDouble: 'strings must use double quotes, not single quotes',
  commentsAreNotAllowedIn: 'comments are not allowed in JSON',
  unexpectedTextValuesNeedDouble: (word: string) =>
    `unexpected "${word}"; text values need double quotes`,
  unexpected: (char: string) => `unexpected ${char}`,
  theInputIsEmpty: 'the input is empty',
  unexpectedAfterTheEnd: (text: string) => `unexpected ${text} after the end of the document`,
  lineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  theParserCouldNot: 'The parser could not read this document',
  anArrayOf: (count: number) => `an array of ${pluralize(count, 'item')}`,
  anObjectWith: (count: number) => `an object with ${pluralize(count, 'key')}`,
  aNumber: 'a number',
  // The JSON types that remain: a string, a number, a boolean.
  aValueOfType: (type: string) => `a ${type}`,
  thatIsNotValidJson: 'That is not valid JSON.',
  validJson: (value: string) => `Valid JSON: ${value}.`,
  nestedTooDeeply: 'This document is nested too deeply to format.',
  nestedTooDeeplyDetail:
    'It is valid JSON, but it has more levels of nesting than this browser can process.',
  atLineColumn: (line: number, column: number) => `line ${line}, column ${column}`,
  duplicateKey: (key: string, at: string) =>
    `Duplicate key ${key} at ${at}: its earlier value was dropped.`,
  duplicateKeys: (key: string, at: string, more: number) =>
    `Duplicate key ${key} at ${at}, and ${more} more duplicate ${more === 1 ? 'key' : 'keys'} after it: only the last value of each was kept.`,
  inexactNumber: (at: string) =>
    `1 number could not be kept exactly as written and was rewritten or rounded, at ${at}.`,
  inexactNumbers: (count: number, at: string) =>
    `${count} numbers could not be kept exactly as written and were rewritten or rounded, the first at ${at}.`,
});
