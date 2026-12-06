import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('code/ip-address-converter', {
  address: 'IPv4 address',
  addressHelp:
    'Dotted (192.168.0.1), integer (3232235521), hex (0xC0A80001), binary, or IPv4-mapped IPv6 (::ffff:192.168.0.1).',
  addressPlaceholder: '192.168.0.1',
  formTitle: 'Address',
  resultTitle: 'Every form',
  forms: 'Forms',
  dotted: 'Dotted decimal',
  integer: 'Integer',
  hex: 'Hexadecimal',
  binary: 'Binary',
  mapped: 'IPv4-mapped IPv6',
  mappedHex: 'IPv4-mapped IPv6 (hex)',
  mappedFull: 'IPv4-mapped IPv6 (expanded)',
  reverse: 'Reverse DNS name',
  addressType: 'Address type',
  readAs: (form: string) => `Read as ${form}`,
  summary: (dotted: string, type: string) => `${dotted} · ${type}`,
  formDotted: 'dotted decimal',
  formInteger: 'an integer',
  formHex: 'hexadecimal',
  formBinary: 'binary',
  formMapped: 'IPv4-mapped IPv6',
  empty: 'Enter an IPv4 address in any of its forms.',
  unknown: (text: string) =>
    `“${text}” is not a form this tool recognises. Try 192.168.0.1, 3232235521, 0xC0A80001, 32 binary digits or ::ffff:192.168.0.1.`,
  integerTooLarge: (text: string) =>
    `${text} is larger than 4,294,967,295, the highest IPv4 address as an integer.`,
  hexTooLong: 'A hexadecimal IPv4 address has at most eight digits.',
  binaryLength: (digits: number) =>
    `A binary IPv4 address has 32 digits, or four groups of eight. This has ${digits}.`,
  notMapped: (text: string) =>
    `${text} is an IPv6 address but not an IPv4-mapped one. Only addresses in ::ffff:0:0/96 hold an IPv4 address.`,
});
