import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/base58-base85-codec', {
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  encoding: 'Encoding',
  base58: 'Base58 (Bitcoin)',
  base62: 'Base62',
  ascii85: 'Ascii85',
  z85: 'Z85 (ZeroMQ)',
  base58Name: 'Base58',
  base62Name: 'Base62',
  ascii85Name: 'Ascii85',
  z85Name: 'Z85',
  encodingHelp:
    'Base58 and Base62 suit short identifiers and keys. Ascii85 and Z85 pack four bytes into five characters.',
  base62Order: 'Base62 alphabet',
  upperFirst: '0–9, A–Z, a–z',
  lowerFirst: '0–9, a–z, A–Z',
  base62OrderHelp:
    'Libraries disagree on whether capitals or small letters come first. Pick the one your system uses.',
  delimiters: 'Wrap in <~ ~>',
  delimitersHelp: 'Adobe’s form of Ascii85, as found in PostScript and PDF files.',
  bytesAs: 'Bytes as',
  text: 'UTF-8 text',
  hex: 'Hex',
  bytesAsHelp:
    'Hex lets you encode raw bytes, such as a key or a hash, or see decoded bytes exactly.',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to encode, or encoded text to decode',
  outputLabel: 'Result',
  sample: 'Grüße from the codec: 4 bytes in, 5 characters out ✓',
  notHex: 'The input is not hex. Use pairs of digits 0–9 and a–f, optionally separated by spaces.',
  badCharacterAt: (character: string, encoding: string, position: number) =>
    `“${character}” at position ${position} is not in the ${encoding} alphabet.`,
  tooLong: (encoding: string, limit: string) =>
    `${encoding} treats the whole input as one number, so this tool takes up to ${limit} for it. Use Ascii85 or Z85 for larger data.`,
  z85Length: (bytes: number) =>
    plural(bytes, {
      one: 'Z85 encodes whole blocks of 4 bytes, and this input is 1 byte. Add bytes to make a multiple of 4.',
      other: `Z85 encodes whole blocks of 4 bytes, and this input is ${bytes} bytes. Add bytes to make a multiple of 4.`,
    }),
  z85DecodeLength: (characters: number) =>
    plural(characters, {
      one: 'Z85 text comes in blocks of 5 characters, and this is 1 character, so part of it is missing.',
      other: `Z85 text comes in blocks of 5 characters, and this is ${characters} characters, so part of it is missing.`,
    }),
  overflow: (group: string, encoding: string) =>
    `The group “${group}” is larger than four bytes can hold, so this is not valid ${encoding}.`,
  zInsideGroup: 'In Ascii85, “z” stands for four zero bytes and may not appear inside a group.',
  danglingCharacter:
    'The text ends with a single character after the last full group, which cannot hold a byte. Part of it is missing.',
  binaryNote: (bytes: number) =>
    `This decodes to ${bytes} bytes that are not UTF-8 text, so they are shown as hex.`,
});
