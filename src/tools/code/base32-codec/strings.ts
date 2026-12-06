import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/base32-codec', {
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  variant: 'Alphabet',
  standard: 'Standard',
  extendedHex: 'Extended hex',
  variantHelp: 'Standard is A–Z and 2–7, used for TOTP secrets. Extended hex is 0–9 and A–V.',
  padding: 'Pad with =',
  bytesAs: 'Bytes as',
  text: 'UTF-8 text',
  hex: 'Hex',
  bytesAsHelp: 'Hex lets you encode raw bytes, such as a key, or see decoded bytes exactly.',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to encode, or Base32 to decode',
  outputLabel: 'Result',
  sample: 'Hello, wörld! Base32 suits case-insensitive places.',
  standardName: 'standard',
  extendedHexName: 'extended hex',
  badCharacter: (character: string, variant: string) =>
    `“${character}” is not part of the ${variant} Base32 alphabet.`,
  otherVariant: (character: string, variant: string, other: string) =>
    `“${character}” is not part of the ${variant} Base32 alphabet, but it is in the ${other} one. Try switching the alphabet.`,
  misplacedPadding: 'Padding (=) may only appear at the end.',
  badLength: (length: number) =>
    plural(length, {
      one: 'A single Base32 character cannot make a whole byte, so part of the data is missing.',
      other: `${length} Base32 characters cannot make whole bytes, so part of the data is missing or extra.`,
    }),
  notHex: 'The input is not hex. Use pairs of digits 0–9 and a–f, optionally separated by spaces.',
  binaryNote: (bytes: number) =>
    `This decodes to ${bytes} bytes that are not UTF-8 text, so they are shown as hex.`,
});
