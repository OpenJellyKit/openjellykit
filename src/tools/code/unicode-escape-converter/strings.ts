import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/unicode-escape-converter', {
  direction: 'Direction',
  encode: 'Escape',
  decode: 'Unescape',
  style: 'Escape style',
  js: 'JavaScript, JSON, Java (\\uXXXX)',
  es6: 'Modern JavaScript (\\u{…})',
  htmlDec: 'HTML decimal (&#…;)',
  htmlHex: 'HTML hex (&#x…;)',
  css: 'CSS (\\…)',
  scope: 'Escape',
  nonAscii: 'Non-ASCII only',
  all: 'Every character',
  scopeHelp:
    'Non-ASCII only keeps plain letters, digits, spaces, tabs and new lines as they are. The escape character itself is always escaped.',
  uppercase: 'Upper-case hex digits',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to escape, or escaped text to turn back',
  outputLabel: 'Result',
  sample: 'Grüße aus Köln — “quotes”, 日本語 and 🎉',
  invalid: (count: number) =>
    plural(count, {
      one: 'One escape does not name a valid character and was replaced with �.',
      other: `${count} escapes do not name valid characters and were replaced with �.`,
    }),
  nothingFound: 'No escapes of this style were found, so the text is unchanged.',
});
