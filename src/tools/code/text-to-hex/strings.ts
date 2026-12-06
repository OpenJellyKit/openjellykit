import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/text-to-hex', {
  direction: 'Direction',
  encode: 'Text to numbers',
  decode: 'Numbers to text',
  format: 'Number format',
  hex: 'Hex',
  binary: 'Binary',
  octal: 'Octal',
  decimal: 'Decimal',
  units: 'One number per',
  bytes: 'UTF-8 byte',
  codepoints: 'Character',
  unitsHelp:
    'Bytes follow UTF-8, so é is two numbers. Characters give one Unicode code point each.',
  separator: 'Separator',
  space: 'Space',
  comma: 'Comma',
  newline: 'New line',
  none: 'None',
  prefix: 'Add prefix',
  prefixHelp: 'Writes 0x, 0b or 0o before each number.',
  uppercase: 'Upper-case letters',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to convert, or numbers to turn back into text',
  outputLabel: 'Result',
  sample: 'Hello, wörld! 👋',
  ambiguous:
    'Without a separator these numbers run together and cannot be read back. Choose a separator to keep them apart.',
  invalidSequences: (count: number, offset: number) =>
    plural(count, {
      one: `One byte sequence is not valid UTF-8 and is shown as �. It starts at byte ${offset}.`,
      other: `${count} byte sequences are not valid UTF-8 and are shown as �. The first starts at byte ${offset}.`,
    }),
});
