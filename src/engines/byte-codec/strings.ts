import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/byte-codec', {
  badToken: (token: string, radix: string) => `“${token}” is not a ${radix} number.`,
  byteTooLarge: (token: string) => `“${token}” is larger than one byte (255).`,
  codePointTooLarge: (token: string) =>
    `“${token}” is beyond the last Unicode code point (10FFFF).`,
  surrogate: (token: string) =>
    `“${token}” is a surrogate, which is half of a UTF-16 pair and not a character on its own.`,
  oddHex: (token: string) => `“${token}” has an odd number of hex digits, so a byte is incomplete.`,
  ragged: (token: string, width: number) =>
    `“${token}” cannot be split into whole bytes of ${width} digits. Separate the numbers with spaces.`,
  hex: 'hexadecimal',
  binary: 'binary',
  octal: 'octal',
  decimal: 'decimal',
});
